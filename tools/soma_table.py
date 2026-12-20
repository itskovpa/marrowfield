"""Right-hand tabletop manipulation with a free prop. SOMA coordinates, SI."""
import xml.etree.ElementTree as ET
import mujoco as mj
import numpy as np

if __package__:
    from .grasp_xl import GraspXL, HandState
    from .protomotions import Tracker
    from .soma_reach import Reach, admissible, anatomical_wrist, smooth, vec
else:
    from grasp_xl import GraspXL, HandState
    from protomotions import Tracker
    from soma_reach import Reach, admissible, anatomical_wrist, smooth, vec


class Tabletop(Reach):
    top = .99
    origin = np.array([.395, -.285])

    def __init__(self, shape="cube", mass=.045, friction=1.1):
        self.shape, self.mass, self.friction = shape, mass, friction
        self.size = {"cube":[.026]*3, "ball":[.028], "cylinder":[.026, .031]}[shape]
        self.start = np.r_[self.origin, self.top+self.size[-1]]
        self.yaw = 13
        self.orient(self.yaw)
        # Leave room for the opposed thumb pad above the tabletop.
        self.offset = np.array([.046, -.098, .009]) + self.palm.T @ [0, 0, -.024]
        self.pick = self.start-self.palm@self.offset
        self.policy = GraspXL()
        self.enabled = True
        self.table = [.41, -.19, self.top-.022, .135, .26, .022]

    def build(self, xml):
        world = xml.find("worldbody")
        ET.SubElement(world,"geom", name="table", type="box", pos=vec(self.table[:3]), size=vec(self.table[3:]))
        self.mount(world)
        prop = ET.SubElement(world, "body", name="prop", pos=vec(self.start), euler=f"0 0 {self.yaw}")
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
        self.setup(t)
        self.state = HandState(t)
        self.drop = False
        self.missed = False
        self.peak = 0.
        self.carried = False
        self.stable = 0
        self.delta = np.zeros(23)
        self.limits = m.jnt_range[t.joints]
        # Select the lower elbow solution. Only reset sets initial joint angles.
        high = self.ik(t, self.pick+[0, 0, .095], self.rest, 40)
        self.target = self.ik(t, self.path(0), high, 30)
        if not admissible(self.target):
            raise ValueError("Invalid tabletop starting posture")
        d.qpos[self.qa] = self.target
        d.ctrl[self.arm] = self.target
        t.steering.idle[23:33] = self.target
        self.look = t.steering.idle[16:23].copy()
        self.focus = np.radians([-8, 0, -6, -3, -9, 0, 20])-self.look
        self.turn = np.radians([3, 0, 0, 1, 4, 0, 0])
        mj.mj_forward(m, d)
        self.relaxed = d.ctrl[self.fingers].copy()
        self.open = np.array([1.05, .455, .56, -.07, -.12, 0, .22, .35, .15, 0, .22, .35, .15,
                              .035, 0, .22, .35, .15, .06, 0, .22, .35, .15])
        # Excess finger torque forces the thumb MCP backwards against its stop.
        self.closed = np.array([.96, .435, .56, .21, .28, 0, .435, .65, .325, 0, .435, .65, .325,
                                .045, 0, .47, .645, .335, .09, 0, .535, .675, .35])

        # Settle the free body for one simulated second before the trial.
        # Keep the resulting velocities, contact state and motor feedback.
        d.time = -1.
        for _ in range(t.hz):
            t.step()
        d.time = 0.

    def path(self, now):
        """Overlapping palm targets in metres. Only contact moves the prop."""
        rise = smooth(now, 3.1, 4.12)
        if self.missed:
            back = smooth(now, 4.12, 5.55)
            return self.pick+[-.075*back, 0, .085*rise+.03*back]
        reach = smooth(now, .25, 1.8)
        descend = smooth(now, .95, 2.4)
        lift = rise-smooth(now, 4.72, 5.65)
        carry = smooth(now, 3.65, 5.15)
        clear = smooth(now, 6.18, 7.3)
        withdraw = smooth(now, 6.62, 7.95)
        return self.pick+[-.075*(1-reach+withdraw), .105*(carry-withdraw),
                          .115*(1-descend+clear)+.085*lift]

    def advance(self, t):
        m, d = t.model, t.data
        now = d.time
        reach = smooth(now, .45, 1.95)-smooth(now, 6.72, 7.9)
        grip = smooth(now, 2.32, 3.06)-smooth(now, 5.65, 6.25)
        # At lift-off, check for opposed contact before committing to travel.
        # A failed grasp must not bring an empty fist down on a loose prop.
        if now < 3.65 <= now+1/t.hz:
            self.state.touch(m, d)
            digits = self.state.contacts[1:].reshape(5, 3)
            self.missed = not (digits[-1].any() and digits[:-1].any())
        if self.missed:
            reach = 1-smooth(now, 4.12, 5.55)
            grip = 1-smooth(now, 3.65, 4.12)
        if self.drop:
            grip = 0
        if self.enabled and grip > 0:
            self.state.touch(m, d)
            action = self.policy(self.state.observe(t, self))
            self.delta = np.clip(self.state.project.T @ action, -.09, .09)*grip
        else:
            self.delta.fill(0)
        d.ctrl[self.fingers] = (self.relaxed+(self.open-self.relaxed)*reach
                                +(self.closed-self.open)*grip+self.delta)
        np.clip(d.ctrl, *self.limits.T, out=d.ctrl)
        self.state.last[:] = d.ctrl[self.fingers]
        # Re-solve on scratch kinematics at 240 Hz as the free torso moves.
        # Compensate gravity through motor commands, retaining effort limits.
        for _ in range(8):
            proposal = self.ik(t, self.path(d.time), self.target, 3)
            motor = np.clip(proposal+d.qfrc_bias[self.va]/self.kp, *self.bounds.T)
            # If the combined request is unreachable, keep the last valid
            # posture. Never write the solution into the live joint state.
            if admissible(proposal) and admissible(motor):
                self.target = proposal
                d.ctrl[self.arm] = motor
            else:
                d.ctrl[self.arm] = self.target
            mj.mj_step(m, d, nstep=t.substeps//8)
        t.steering.idle[23:33] = self.target
        # Shift the standing policy's gaze reference ahead of the transfer.
        focus = smooth(d.time, 0, 1.15)-smooth(d.time, 6.5, 7.95)
        follow = smooth(d.time, 3.25, 4.85)
        if self.missed:
            focus = 1-smooth(d.time, 4.12, 5.55)
        t.steering.idle[16:23] = self.look+focus*(self.focus+follow*self.turn)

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
        return dict(palm=np.r_[d.xpos[self.hand], d.xquat[self.hand]].tolist(),
                    wrist=np.degrees(anatomical_wrist(d.qpos[self.qa])).tolist(),
                    prop=np.r_[pos, prop.xquat].tolist(), gap=float(gap), peak=float(self.peak),
                    contacts=touches.tolist(), supported=h.supported, distance=float(distance),
                    correction=float(np.max(abs(self.delta))), carried=self.carried,
                    missed=self.missed, placed=self.carried and self.stable >= t.hz//2, done=d.time >= 8-1e-6)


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
