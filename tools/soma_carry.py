"""Two-ended load transfer between two independently balanced SOMA actors."""
import xml.etree.ElementTree as ET
import numpy as np
import mujoco as mj
from soma_deck import deck
from soma_pair import Pair
from soma_reach import smooth, vec

SPAN = .15
YAW = 13
ANGLE = np.radians(YAW)
OFFSET = SPAN*np.array([-np.sin(ANGLE), np.cos(ANGLE), 0.])
PICK = np.array([.395, -1.185, 1.016])
TRAVEL = .96
SECOND = .80


def travel(t, start, duration, distance):
    """Integrate the side-step speed with a 0.6 s acceleration ramp."""
    def ramp(x):
        if x <= 0:
            return 0.
        return x*x/1.2 if x < .6 else x-.3
    return distance*(ramp(t-start)-ramp(t-start-duration))/duration


def build_station(path, mass, case):
    boxes, _ = deck(path)
    center = PICK+OFFSET/2
    for tag, y in (("start", center[1]), ("finish", center[1]+TRAVEL+SECOND)):
        boxes += [(tag, [center[0], y, .97], [.10, .145, .02]),
                  ("leg"+tag, [center[0], y, .475], [.026, .026, .475])]

    def build(xml, world):
        for name, pos, size in boxes:
            ET.SubElement(world, "geom", name=name, type="box", size=vec(size), pos=vec(pos))
        body = ET.SubElement(world, "body", name="cargo", pos=vec(center), euler=f"0 0 {YAW}")
        ET.SubElement(body, "freejoint", name="cargo")
        for name, y, z, half, fraction in [
                ("gripA", -SPAN/2, 0, [.026]*3, .4),
                ("gripB", SPAN/2, 0, [.026]*3, .4),
                ("beam", 0, -.009 if case else -.014,
                 [.038 if case else .012, SPAN/2-.026, .016 if case else .009], .2)]:
            ET.SubElement(body, "geom", name=name, type="box", pos=vec([0,y,z]), size=vec(half),
                          mass=str(mass*fraction), priority="2", condim="6", solmix="10")
            for tag in ("start", "finish"):
                ET.SubElement(xml.find("contact"), "pair", geom1=name, geom2=tag, condim="6",
                              friction=".85 .85 .003 .002 .002", solref=".004 1")
    return build


def posture(actor):
    d = actor.t.data
    axis = d.body("Neck1").xpos-d.qpos[:3]
    lean = np.arctan2(np.linalg.norm(axis[:2]), axis[2])
    head = d.body("Head").xmat.reshape(3,3)
    tilt = np.arccos(np.clip(head[2,2], -1., 1.))
    # Head offset from the line of the trunk separates craning from leaning.
    neck = d.body("Head").xpos-d.body("Neck1").xpos
    axis = axis/np.linalg.norm(axis)
    offset = np.linalg.norm(neck-axis*(neck@axis))
    return np.array([d.qpos[2], np.degrees(lean), np.degrees(tilt), offset])


class Loads:
    """Signed vertical force on the cargo, averaged over one policy interval."""
    def __init__(self, m, ids):
        self.ids = set(ids)
        self.hands = {}
        self.stands = {m.geom("start").id: 2, m.geom("finish").id: 3}
        for i in range(m.ngeom):
            name = m.geom(i).name
            if name.startswith(("Right:", "peer/Right:", "RightHand", "peer/RightHand")):
                self.hands[i] = (int(name.startswith("peer/")), 1 if "thumb" in name else 2)
        self.wrench = np.zeros(6)
        self.force = np.zeros(4)
        self.grasp = [0, 0]

    def clear(self):
        self.force.fill(0)
        self.grasp[:] = [0, 0]

    def sense(self, m, d):
        for j, c in enumerate(d.contact):
            a,b = c.geom
            if a not in self.ids and b not in self.ids:
                continue
            other, sign = (a, 1) if b in self.ids else (b, -1)
            mj.mj_contactForce(m, d, j, self.wrench)
            if other in self.hands:
                i, mask = self.hands[other]
                if self.wrench[0] > .01:
                    self.grasp[i] |= mask
            elif other in self.stands:
                i = self.stands[other]
            else:
                continue
            self.force[i] += sign*(c.frame[2::3]@self.wrench[:3])


class Carry:
    def __init__(self, path, mass=.04, case=False, correction=True):
        self.configure(path, mass, build_station(path, mass, case), ("gripA", "gripB", "beam"))
        self.case = case
        self.correction = correction

    def configure(self, path, mass, fixtures, names, bilateral=False):
        self.pair = Pair(fixtures, bilateral)
        m = self.model = self.pair.model
        for a in self.pair.people:
            a.reach.orient(180*a.index+YAW)
        self.ids = [m.geom(n).id for n in names]
        m.geom_friction[self.ids] = [1.35, .012, .014]
        m.geom_solref[self.ids,0] = .004
        self.mass = mass
        self.weight = mass*abs(m.opt.gravity[2])
        self.loads = Loads(m, self.ids)
        self.source = bool(path)
        self.case = False
        self.correction = True
        self.starts = [(0, -.9), (.79+OFFSET[0], -.9+TRAVEL-.57+OFFSET[1])]
        self.targets = [PICK, PICK+OFFSET+[0,TRAVEL,0]]

    def reset(self, hold=False):
        p = self.pair
        p.reset(self.starts)
        self.data = d = p.data
        self.frame = 0
        self.hold, self.drop = hold, False
        self.result = None
        self.wait = self.stable = self.shared = 0
        self.transferred = self.released = self.placed = False
        self.dropped = 0
        self.status = "Preparing"
        self.loads.clear()
        self.offset = []
        for a in p.people:
            r = a.reach
            grip = self.targets[a.index]
            self.offset.append(grip-r.grip_center())
            a.neutral[16:23] = np.radians([-4,0,2,0,-5,0,9])
            if self.correction:
                a.neutral[18] = -.10
            r.seed = r.ik(a.t, self.offset[-1]+[0,0,.1], r.rest, 40)
            r.seed = r.ik(a.t, self.offset[-1]+[-a.sign*.075,0,.115], r.seed, 30)
            if not a.index:
                d.qpos[a.q][r.qa] = r.seed
                d.ctrl[a.u][r.arm] = r.seed
                a.t.steering.idle[23:33] = r.seed
        mj.mj_forward(p.model,d)
        for a in p.people:
            a.sense(d)
        self.stance = np.array([posture(a) for a in p.people])

    def inputs(self, a, t):
        if not a.index:
            reach = smooth(t, .7, 2.)-smooth(t,12.5,13.8)
            grip = smooth(t, 2.8, 3.55)-smooth(t, 11.,11.7)
            y = travel(t,4.7,3.5,TRAVEL)
            v = (4.7 <= t < 8.2)*.55
            xyz = self.offset[0]+[-.075*(1-reach), y,
                                 .115*(1-smooth(t,1.3,2.8)+smooth(t,11.8,12.7))+.11*smooth(t,3.6,4.6)]
        else:
            reach = smooth(t, 7.5, 9.1)-smooth(t,19.,20.)
            grip = smooth(t, 10.,10.8)-smooth(t,17.4,18.1)
            v = -.53*(12.5 <= t < 15.5)
            y = travel(t,12.5,3.,SECOND)
            z = .109+.10*(1-smooth(t,8.8,10.))+.012*smooth(t,10.8,11.3)
            z += -.11*smooth(t,16.,17.3)+.115*smooth(t,18.2,19.)
            retreat = .28*smooth(t,18.85,20.35)
            xyz = self.offset[1]+[.075*(1-reach)+retreat, y, z]
        return v, xyz, reach, grip

    def blend(self, a, t):
        return smooth(t,6.,7.6)-smooth(t,19.65,21.) if a.index else 1-smooth(t,12.6,14.1)

    def forward(self, a, t):
        return -.4 if a.index and 18.8 <= t < 19.8 else 0.

    def arm_inputs(self, a, r, t):
        return self.inputs(a,t)

    def support(self, a, t, u):
        pass

    def step(self):
        if self.result:
            return
        p, d, m = self.pair, self.data, self.model
        t = self.frame/p.hz-1
        self.loads.clear()
        for a in p.people:
            v = self.inputs(a,t)[0]
            tracker = a.t
            idle = tracker.steering.idle
            idle[16:23] = a.neutral[16:23]
            weight = self.blend(a,t)
            for r in a.arms:
                arm = slice(7+r.arm.start, 7+r.arm.stop)
                idle[arm] = weight*r.seed+(1-weight)*a.neutral[arm]
            tracker.command_motors([self.forward(a,t),v,0.])
            u = d.ctrl[a.u]
            u[:52] = tracker.data.ctrl[:52]
            if self.correction:
                # Relax the resting shoulder girdle. Move excess pitch from
                # the lower neck to the head joint to retain downward gaze.
                u[16:33] += .45*(1-weight)*(idle[23:40]-u[16:33])
                pitch = np.clip(8*(self.stance[a.index,3]-.054), 0., .24)
                u[11] -= pitch
                u[15] += pitch
            u[52:] = tracker.hands.last
            for r in a.arms:
                _, _, reach, grip = self.arm_inputs(a,r,t)
                if self.drop:
                    grip = 0.
                u[r.fingers] += reach*(r.open-u[r.fingers])+grip*(r.closed-r.open)
            self.support(a,t,u)
            np.clip(u, a.lo, a.hi, out=u)
            for r in a.arms:
                r.base = u[r.arm].copy()
        for j in range(4):
            for a in p.people:
                tracker = a.t
                weight = self.blend(a,t)
                if weight == 0:
                    continue
                tracker.data.qpos[:] = d.qpos[a.q]
                for r in a.arms:
                    goal = self.arm_inputs(a,r,t+j/(4*p.hz))[1]
                    q = r.ik(tracker, goal, r.seed, 3)
                    motor = np.clip(q+d.qfrc_bias[a.v][r.va]/r.kp, *r.bounds.T)
                    if r.valid(q) and r.valid(motor):
                        r.seed = q
                    else:
                        motor = r.seed
                    d.ctrl[a.u][r.arm] = weight*motor+(1-weight)*r.base
            for _ in range(p.steps//4):
                mj.mj_step(m,d)
                self.loads.sense(m,d)
        self.loads.force /= p.steps
        mj.mj_forward(m,d)
        for a in p.people:
            a.sense(d)
        self.advance(t)

    def upright(self):
        self.stance = np.array([posture(a) for a in self.pair.people])
        return (np.min(self.stance[:,0]) > .87 and np.max(self.stance[:,1]) < 16
                and np.max(self.stance[:,2]) < 30 and np.max(self.stance[:,3]) < .105)

    def advance(self, t):
        d = self.data
        first, second, start, end = self.loads.force/self.weight
        both = self.loads.grasp == [3,3] and second > .25 and first > -.4
        self.shared = self.shared+1 if both else 0
        paused = False
        if not self.upright():
            self.result = "Posture limit"
        elif self.dropped or d.body("cargo").xpos[2] < .93:
            self.status = "Falling"
            self.dropped += 1
            self.drop = True
            self.result = "Dropped" if self.dropped >= self.pair.hz else None
        elif t < 3.6:
            self.status = "Picking up" if t >= 0 else "Preparing"
        elif t < 4.7:
            self.status = "Lifting"
            if t < 3.7 and self.loads.grasp[0] != 3:
                paused = True
        elif t < 8.6:
            self.status = "First carry"
            if start > .5 or (d.body("cargo").xpos[2] < 1.04 and t < 4.8):
                self.result = "Missed pickup"
        elif t < 11.:
            paused = self.hold and self.frame == round(9.6*self.pair.hz)
            self.status = "Waiting" if paused else "Offering"
        elif t < 12.5:
            if self.shared >= 3:
                self.released = True
            paused = not self.released
            self.status = "Transferring" if self.released else "Checking grip"
        elif t < 16.:
            if self.released and self.loads.grasp == [0,3] and second > .6:
                self.transferred = True
            paused = not self.transferred
            self.status = "Second carry" if self.transferred else "Checking release"
        elif t < 17.4:
            self.status = "Lowering"
        else:
            self.status = "Setting down" if t < 18.8 else "Stepping back"
            if end > .2:
                self.placed = True
            paused = not self.placed
            still = np.linalg.norm(d.joint("cargo").qvel) < .04
            self.stable = self.stable+1 if end > .85 and still and not any(self.loads.grasp) else 0
            if t >= 21.6:
                self.result = "Delivered" if self.stable >= 15 and self.transferred else "Missed placement"
        self.wait = self.wait+1 if paused else 0
        if self.wait > 2*self.pair.hz and self.status != "Waiting":
            self.result = "Grip not secure"
        if not paused:
            self.frame += 1

    def describe(self):
        boxes = []
        for i in range(self.model.ngeom):
            g = self.model.geom(i)
            if (not g.bodyid[0] or i in self.ids) and g.type[0] == mj.mjtGeom.mjGEOM_BOX:
                boxes.append(dict(name=g.name, half=g.size.tolist(), pose=np.r_[g.pos,g.quat].tolist(),
                                  moving=i in self.ids))
        return dict(**self.pair.people[0].t.describe(), boxes=boxes, imported=self.source,
                    carry=True, mass=self.mass, case=self.case)

    def sample(self):
        d = self.data
        obj = d.body("cargo")
        return dict(people=[a.sample() for a in self.pair.people], time=d.time, status=self.result or self.status,
                    done=bool(self.result), force=self.loads.force.tolist(), posture=self.stance.tolist(),
                    prop=np.r_[obj.xpos,obj.xquat].tolist(), hold=self.hold, drop=self.drop,
                    canHold=self.frame <= round(9.6*self.pair.hz), shared=self.released,
                    transferred=self.transferred)
