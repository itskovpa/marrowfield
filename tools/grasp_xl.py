"""CPU adapter for GraspXL full_5600_r, floating MANO to a mounted right hand."""
import mujoco as mj
import numpy as np
import torch

if __package__:
    from .protomotions import ROOT, read_weights
else:
    from protomotions import ROOT, read_weights


DIGEST = "363758f8d1d00de25362ae6f81deeceb8ebab26fcc19bde72b9fae89126d0421"
# SOMA right hand to MANO wrist. Fingers extend along -X and flex toward -Y.
MANO = np.array([[0., 1., 0.], [-1., 0., 0.], [0., 0., 1.]])


def surface(points, shape, size):
    """Closest boundary point per landmark in object coordinates, including interiors."""
    if shape == "cube":
        r = size[0]
        q = points.clip(-r, r)
        inside = np.flatnonzero(np.max(abs(points), axis=1) < r)
        axes = abs(points[inside]).argmax(axis=1)
        q[inside, axes] = np.copysign(r, points[inside, axes])
        return q
    v = points if shape == "ball" else points[:, :2]
    length = np.linalg.norm(v, axis=1)
    radial = v * (size[0] / np.maximum(length, 1e-12))[:, None]
    radial[length == 0, 0] = size[0]
    if shape == "ball":
        return radial
    z = points[:, 2]
    side = (length >= size[0]) | (size[0]-length < size[1]-abs(z))
    return np.column_stack((np.where(side[:, None], radial, v),
                            np.where(side, z.clip(-size[1], size[1]), np.copysign(size[1], z))))


class GraspXL:
    def __init__(self):
        actor = read_weights(ROOT / "out/grasp-xl.pt", DIGEST)["actor_architecture_state_dict"]
        self.layers = [(actor[f"architecture.{i}.weight"], actor[f"architecture.{i}.bias"])
                       for i in (0, 2, 4)]

    @torch.inference_mode()
    def __call__(self, observation):
        x = torch.from_numpy(observation)
        for i, (w, b) in enumerate(self.layers):
            x = torch.nn.functional.linear(x, w, b)
            if i < 2:
                x = torch.nn.functional.leaky_relu(x)
        return x[6:].numpy() * .015  # radians, exclude all six floating wrist actions


class HandState:
    def __init__(self, t):
        m = t.model
        self.wrist, self.prop = m.body("RightHand").id, m.body("prop").id
        self.object_geom = m.geom("prop").id
        names = ["RightHand"]
        for digit in ("index", "middle", "little", "ring", "thumb"):
            links = (0, 1, 3) if digit == "thumb" else (1, 2, 3)
            names.extend(f"Right:{digit}-{i}" for i in links)
        self.body = [m.body(name).id for name in names]
        self.slot = {m.geom(name).id: i for i, name in enumerate(names)}
        self.slot.update({m.geom("Right:"+digit+"-0").id: 0 for digit in ("ring", "little")})
        self.tips = [m.geom(name).id for name in names[3::3]]
        self.points = np.empty((21, 3))
        self.contacts = np.zeros(16)
        self.impulses = np.zeros(16)
        self.force = np.empty(6)
        self.observation = np.zeros(304, dtype=np.float32)
        # Project the actual hinge directions into the 15 XYZ rotation triples
        # at bind. Cup axes have no MANO counterpart and keep the grasp prior.
        self.project = np.zeros((45, 23))
        for i, joint in enumerate(t.joints[75:]):
            body = m.jnt_bodyid[joint]
            if body in self.body:
                j = 3*(self.body.index(body)-1)
                self.project[j:j+3, i] = MANO @ m.jnt_axis[joint]
        self.qidx = t.qidx[75:]
        self.last = t.data.ctrl[75:].copy()

    def touch(self, m, d):
        self.contacts.fill(0)
        self.impulses.fill(0)
        self.supported = False
        for i, c in enumerate(d.contact):
            a, b = c.geom
            if self.object_geom != a and self.object_geom != b:
                continue
            other = b if a == self.object_geom else a
            mj.mj_contactForce(m, d, i, self.force)
            if self.force[0] <= 0:
                continue
            if other in self.slot:
                j = self.slot[other]
                self.contacts[j] = 1
                self.impulses[j] += self.force[0]*m.opt.timestep
            elif other == m.geom("table").id:
                self.supported = True

    def observe(self, t, scene):
        m, d = t.model, t.data
        obs = self.observation
        wrist = MANO @ d.xmat[self.wrist].reshape(3, 3).T
        obj = d.xmat[self.prop].reshape(3, 3)
        center = d.xpos[self.prop]
        obs[:3] = wrist @ (center-d.xpos[self.wrist]) - MANO @ scene.offset
        # Small-angle orientation error relative to the planned palm.
        rel = wrist @ scene.palm @ MANO.T
        obs[3:6] = .5*(rel.T-rel)[[2, 0, 1], [1, 2, 0]]
        q = d.qpos[self.qidx]
        obs[6:51] = self.project @ q
        obs[51:57] = 0  # no floating wrist drive
        obs[57:102] = self.project @ (self.last-q)
        velocity = np.empty(6)
        for body, start in ((self.wrist, 102), (self.prop, 140)):
            mj.mj_objectVelocity(m, d, mj.mjtObj.mjOBJ_XBODY, body, velocity, 0)
            obs[start:start+3] = wrist @ velocity[3:]
            obs[start+3:start+6] = wrist @ velocity[:3]
        obs[108:124] = self.contacts
        obs[124:140] = self.impulses
        obs[140:146] -= obs[102:108]
        # All surfaces are graspable. Non-graspable slots stay zero.
        self.points[0] = d.xpos[self.wrist]
        chains = self.points[1:].reshape(5, 4, 3)
        chains[:, :3] = d.xpos[self.body[1:]].reshape(5, 3, 3)
        chains[:, 3] = 2*d.geom_xpos[self.tips]-chains[:, 2]
        local = (self.points-center) @ obj
        delta = surface(local, scene.shape, scene.size)-local
        obs[178:241] = (delta @ obj.T @ wrist.T).ravel()
        return obs
