"""Two independent SOMA controllers sharing one MuJoCo world (+Z up, SI)."""
from copy import copy, deepcopy
import xml.etree.ElementTree as ET
import numpy as np
import mujoco as mj
from protomotions import Tracker, Hands, UPSTREAM
from soma_reach import Reach, LeftReach, admissible


class Mount:
    def __init__(self, bilateral=False):
        self.bilateral = bilateral

    def build(self, xml):
        Reach.mount(xml.find("worldbody"))
        if self.bilateral:
            Reach.mount(xml.find("worldbody"), "Left")

    def reset(self, t):
        pass


def assemble(template, fixtures):
    """Replicate the calibrated actor, including exclusions, drives and stops."""
    xml = ET.parse(UPSTREAM / "protomotions/data/assets/mjcf/anatomic_soma.xml")
    world = xml.find("worldbody")
    Hands(xml)
    template.scene.build(xml)
    for section in ("worldbody", "actuator", "contact"):
        root = xml.find(section)
        for node in list(root):
            clone = deepcopy(node)
            for item in clone.iter():
                for key in ("name", "joint", "geom1", "geom2", "body1", "body2"):
                    if key in item.attrib:
                        item.set(key, "peer/"+item.get(key))
            root.append(clone)
    fixtures(xml, world)
    model = mj.MjModel.from_xml_string(ET.tostring(xml.getroot(), encoding="unicode"))
    src = template.model
    for key in ("timestep", "integrator", "cone", "impratio"):
        setattr(model.opt, key, getattr(src.opt, key))
    for key in ("jnt_stiffness", "jnt_solref", "jnt_margin", "dof_damping", "dof_armature",
                "actuator_gainprm", "actuator_biasprm", "actuator_biastype", "actuator_gear",
                "actuator_ctrllimited", "actuator_forcelimited", "actuator_forcerange"):
        values = getattr(src, key)
        getattr(model, key)[:2*len(values)] = np.concatenate((values, values))
    model.geom_solref[:,0] = .009
    model.geom_friction[:,0] = 1.
    for i, prefix in enumerate(("", "peer/")):
        for j in range(src.nu):
            a = model.actuator(i*src.nu+j)
            if a.name != prefix+src.actuator(j).name or a.trnid[0] != i*src.njnt+src.actuator(j).trnid[0]:
                raise ValueError("Unexpected actuator layout")
    mj.mj_setConst(model, mj.MjData(model))
    return model


class Player:
    def __init__(self, base, index):
        self.index, self.sign = index, 1-2*index
        self.prefix = "peer/" if index else ""
        t = self.t = copy(base)
        t.hands, t.vel = copy(base.hands), base.vel.copy()
        self.reach = Reach()
        self.reach.setup(t)
        self.arms = [self.reach]
        if base.scene.bilateral:
            self.left = LeftReach()
            self.left.setup(t)
            self.arms.append(self.left)
        self.reach.orient(180*index+8)
        m = t.model
        self.q = slice(index*m.nq, (index+1)*m.nq)
        self.v = slice(index*m.nv, (index+1)*m.nv)
        self.u = slice(index*m.nu, (index+1)*m.nu)
        self.lo, self.hi = m.jnt_range[t.joints].T

    def spawn(self, d, x, y, yaw=None):
        t = self.t
        t.reset("manual")
        t.steering.location[:] = [x, y, self.index*np.pi if yaw is None else yaw]
        t.steering.pose(t.steering.location, np.zeros(3), 0.)
        d.qpos[self.q] = t.steering.scratch.qpos
        d.ctrl[self.u] = t.data.ctrl
        self.neutral = t.steering.idle.copy()
        self.seed = None

    def sense(self, d):
        # The controller's copy is only a kinematic observation. Only the
        # shared world integrates velocities and resolves contacts.
        t = self.t
        t.data.qpos[:] = d.qpos[self.q]
        t.data.qvel[:] = d.qvel[self.v]
        mj.mj_kinematics(t.model, t.data)
        mj.mj_comPos(t.model, t.data)
        mj.mj_comVel(t.model, t.data)

    def drive(self, d, command, target=None, effort=0.):
        t, r = self.t, self.reach
        idle = t.steering.idle
        idle[16:33] = self.neutral[16:33]
        if target is not None:
            if self.seed is None:
                candidate = r.ik(t, target, r.rest, 36)
                self.seed = candidate if admissible(candidate) else r.rest
            q = r.ik(t, target, self.seed, 6)
            if admissible(q):
                self.seed = q
            idle[23:33] = self.neutral[23:33]*(1-effort)+effort*self.seed
            idle[16:23] = self.neutral[16:23]*(1-effort)+effort*np.radians([-8, 0, -6, -3, -9, 0, 20])
        else:
            self.seed = None
        t.command_motors(command)
        u = d.ctrl[self.u]
        u[:52] = t.data.ctrl[:52]
        u[52:] = t.hands.targets([[.24]*5, [.24+.76*effort]*5], t.hz)
        if target is not None:
            desired = self.seed+d.qfrc_bias[self.v][r.va]/r.kp
            u[r.arm] += effort*((desired if admissible(desired) else self.seed)-u[r.arm])
        np.clip(u, self.lo, self.hi, out=u)

    def sample(self):
        t = self.t
        pose = np.column_stack((t.data.xpos,t.data.xquat))
        sample = dict(pose=pose[t.semantic].round(6).tolist(), angle=t.data.qpos[t.qidx].round(6).tolist(),
                      palm=pose[self.reach.hand].round(6).tolist())
        if self.t.scene.bilateral:
            sample["leftPalm"] = pose[self.left.hand].round(6).tolist()
        return sample


class Pair:
    def __init__(self, fixtures, bilateral=False):
        template = Tracker(Mount(bilateral))
        template.reset("manual")
        self.people = [Player(template, i) for i in range(2)]
        self.model = assemble(template, fixtures)
        self.hz, self.steps = template.hz, template.substeps

    def reset(self, starts):
        self.data = d = mj.MjData(self.model)
        for actor, start in zip(self.people, starts, strict=True):
            actor.spawn(d, *start)
        mj.mj_forward(self.model, d)
        for actor in self.people:
            actor.sense(d)

    def step(self, commands, observe=None):
        d, m = self.data, self.model
        for actor, command in zip(self.people, commands, strict=True):
            actor.drive(d, **command)
        if observe is None:
            mj.mj_step(m, d, nstep=self.steps)
        else:
            for _ in range(self.steps):
                mj.mj_step(m, d)
                observe(m, d)
        mj.mj_forward(m, d)
        for actor in self.people:
            actor.sense(d)
