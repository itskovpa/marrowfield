"""Right-hand tabletop manipulation with a free prop. SOMA coordinates, SI."""
import xml.etree.ElementTree as ET
import mujoco as mj
import numpy as np

if __package__:
    from .grasp_xl import GraspXL, HandState
    from .protomotions import Tracker
else:
    from grasp_xl import GraspXL, HandState
    from protomotions import Tracker


def vec(x):
    return " ".join(map(str, x))


def smooth(t, start, end):
    u = min(1., max(0.,(t-start)/(end-start)))
    return u*u*(3-2*u)


class Tabletop:
    top = .93
    origin = np.array([.395, -.285])
    arm = slice(16, 26)
    fingers = slice(75, 98)

    def __init__(self, shape="cube", mass=.045, friction=1.1):
        self.shape, self.mass, self.friction = shape, mass, friction
        self.size = {"cube":[.026]*3, "ball":[.028], "cylinder":[.026, .031]}[shape]
        self.start = np.r_[self.origin, self.top+self.size[-1]]
        a, b = np.radians([-80, 45])
        self.palm = np.array([[np.cos(b), -np.sin(b), 0.], [np.sin(b), np.cos(b), 0.], [0, 0, 1.]]) @ np.array(
            [[0., -1., 0.], [np.cos(a), 0., -np.sin(a)], [np.sin(a), 0., np.cos(a)]])
        self.offset = np.array([.046, -.095, .009]) + self.palm.T @ [0, 0, -.008]
        self.pick = self.start-self.palm@self.offset
        self.policy = GraspXL()
        self.enabled = True
        self.table = [.41, -.19, self.top-.022, .135, .26, .022]

    def build(self, xml):
        world = xml.find("worldbody")
        ET.SubElement(world,"geom", name="table", type="box", pos=vec(self.table[:3]), size=vec(self.table[3:]))
        prop = ET.SubElement(world,"body", name="prop", pos=vec(self.start), euler="0 0 45")
        ET.SubElement(prop,"freejoint", name="prop")
        ET.SubElement(prop,"geom", name="prop", type={"cube":"box","ball":"sphere","cylinder":"cylinder"}[self.shape],
                      size=vec(self.size), mass=str(self.mass), condim="4", priority="2", solref=".004 1", solmix="10")
        # Table surface with rolling resistance. Grip friction is independent.
        contact = xml.find("contact")
        if contact is None:
            contact = ET.SubElement(xml, "contact")
        ET.SubElement(contact, "pair", geom1="prop", geom2="table", condim="6",
                      friction=".85 .85 .003 .002 .002", solref=".004 1")

    def reset(self, t):
        m, d = t.model, t.data
        m.geom("prop").friction[:] = [self.friction, .003*self.friction, 0]
        m.geom("prop").solref[0] = .004
        self.hand = m.body("RightHand").id
        self.scratch = mj.MjData(m)
        self.jac = np.zeros((6, m.nv))
        self.qa = t.qidx[self.arm]
        self.va = t.vidx[self.arm]
        self.bounds = m.jnt_range[t.joints[self.arm]]
        self.state = HandState(t)
        self.drop = False
        self.peak = 0.
        self.carried = False
        self.stable = 0
        self.delta = np.zeros(23)
        self.limits = m.jnt_range[t.joints[self.fingers]]
        # Select the lower elbow solution. Only reset sets initial joint angles.
        seed = np.array([.15, -.55, -.28, .92, -.28, 1.45, 1.07, 1.29, .73, -.01])
        self.high = self.ik(t, self.pick+[0, 0, .095], seed, 40)
        self.idle = self.ik(t, self.pick+[-.075, 0, .115], self.high, 30)
        d.qpos[self.qa] = self.idle
        d.ctrl[self.arm] = self.idle
        t.steering.idle[23:33] = self.idle
        mj.mj_forward(m, d)
        self.target = self.idle.copy()
        self.kp = np.array([380, 380, 380, 440, 440, 440, 320, 100, 100, 100])
        m.actuator_gainprm[self.arm, 0] = self.kp
        m.actuator_biasprm[self.arm, 1] = -self.kp
        m.actuator_biasprm[self.arm, 2] = -np.array([10, 14, 12, 16, 20, 20, 12, 2, 2, 2])
        self.open = np.array([1.13, .47, .56, -.07, -.12, 0, .22, .35, .15, 0, .22, .35, .15,
                              .035, 0, .22, .35, .15, .06, 0, .22, .35, .15])
        self.closed = np.array([1.14, .33, .41, .72, .44, 0, .65, .95, .5, 0, .65, .95, .5,
                                .055, 0, .72, .94, .52, .12, 0, .85, 1., .55])

    def ik(self, t, goal, seed, iterations):
        s, m = self.scratch, t.model
        s.qpos[:] = t.data.qpos
        q = seed.copy()
        for _ in range(iterations):
            s.qpos[self.qa] = q
            mj.mj_kinematics(m, s)
            mj.mj_comPos(m, s)
            r = s.xmat[self.hand].reshape(3, 3)
            err = np.r_[goal-s.xpos[self.hand], .5*np.cross(r.T, self.palm.T).sum(axis=0)]
            mj.mj_jacBody(m, s, self.jac[:3], self.jac[3:], self.hand)
            jac = self.jac[:, self.va]
            jac[3:] *= .17
            err[3:] *= .17
            dq = jac.T @ np.linalg.solve(jac@jac.T+.0003*np.eye(6), err)
            q = np.clip(q+np.clip(dq, -.19, .19), self.bounds[:, 0]+.035, self.bounds[:, 1]-.035)
        return q

    def advance(self, t):
        m, d = t.model, t.data
        now = d.time
        reach = smooth(now, .25, 1.55)
        descend = smooth(now, 1.65, 2.4)
        lift = smooth(now, 3.15, 3.9)-smooth(now, 4.95, 5.65)
        carry = smooth(now, 4, 4.85)
        grip = smooth(now, 2.45, 3.05)-smooth(now, 5.7, 6.2)
        goal = self.pick+[0, .105*carry, .095*(1-descend)+.085*lift+.09*smooth(now, 6.25, 7)]
        if self.drop:
            grip = 0
        if self.enabled and grip > 0:
            self.state.touch(m, d)
            action = self.policy(self.state.observe(t, self))
            self.delta = np.clip(self.state.project.T @ action, -.09, .09)*grip
        else:
            self.delta.fill(0)
        fingers = self.open+(self.closed-self.open)*grip+self.delta
        fingers = np.clip(fingers, *self.limits.T)
        d.ctrl[self.fingers] += (fingers-d.ctrl[self.fingers])*reach
        self.state.last[:] = d.ctrl[self.fingers]
        # Re-solve on scratch kinematics at 240 Hz as the free torso moves.
        # Compensate gravity through motor commands, retaining effort limits.
        for _ in range(8):
            seed = self.high if reach < 1 else self.target
            q = self.ik(t, goal, seed, 3)
            self.target = self.idle+reach*(q-self.idle)
            d.ctrl[self.arm] = self.target+d.qfrc_bias[self.va]/self.kp
            mj.mj_step(m, d, nstep=t.substeps//8)
        t.steering.idle[23:33] = self.target

    def sample(self, t):
        """Call once per policy tick. Require an airborne carry and settled release."""
        m, d = t.model, t.data
        h = self.state
        h.touch(m, d)
        prop = d.body("prop")
        pos = prop.xpos
        vertical = abs(prop.xmat[6:9])
        radius = self.size[0]
        if self.shape == "cube":
            radius *= vertical.sum()
        elif self.shape == "cylinder":
            radius = radius*np.linalg.norm(vertical[:2]) + self.size[1]*vertical[2]
        gap = max(0., pos[2]-radius-self.top)
        distance = np.linalg.norm(pos[:2]-self.origin-[0., .105])
        touches = h.contacts[1:].reshape(5, 3).any(axis=1)
        if not h.supported and touches[-1] and any(touches[:-1]):
            self.peak = max(self.peak, gap)
            if distance < .03 and gap > .04:
                self.carried = True
        released = h.supported and not h.contacts.any()
        velocity = d.joint("prop").qvel
        still = np.linalg.norm(velocity[:3]) < .01 and np.linalg.norm(velocity[3:]) < .1
        self.stable = self.stable+1 if released and still and distance < .025 else 0
        return dict(prop=np.r_[pos, prop.xquat].tolist(), gap=float(gap), peak=float(self.peak),
                    contacts=touches.tolist(), supported=h.supported, distance=float(distance),
                    correction=float(np.max(abs(self.delta))), carried=self.carried,
                    placed=self.carried and self.stable >= t.hz//2, done=d.time >= 8-1e-6)


def stream():
    import sys
    import json
    import torch

    torch.set_num_threads(2)
    scene = Tabletop()
    tracker = Tracker(scene)
    print(json.dumps(dict(**tracker.describe(), table=scene.table, origin=scene.origin.tolist())), flush=True)
    for line in sys.stdin:
        request = json.loads(line)
        if "reset" in request:
            if request["reset"] != scene.shape:
                scene = Tabletop(request["reset"])
                tracker = Tracker(scene)
            scene.enabled = request["learned"]
            scene.friction = 0 if request["slick"] else 1.1
            tracker.reset("manual")
        else:
            scene.drop |= request["drop"]
            tracker.step()
        frame = tracker.sample()
        frame.update(scene.sample(tracker), shape=scene.shape, size=scene.size, drop=scene.drop)
        print(json.dumps(frame, allow_nan=False, separators=(",", ":")), flush=True)


if __name__ == "__main__":
    stream()
