"""Local CPU inference for the pinned ProtoMotions Anatomical SOMA tracker."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET

import mujoco as mj
import numpy as np
import torch
if __package__:
    from .soma_runner import Runner, DEFAULT
    from .soma_steering import Steering
    from .soma_hands import Hands
else:
    from soma_runner import Runner, DEFAULT
    from soma_steering import Steering
    from soma_hands import Hands

ROOT = Path(__file__).resolve().parents[1]
UPSTREAM = ROOT / "out/ProtoMotions"
BUNDLE = UPSTREAM / "data/pretrained_models/motion_tracker/anatomic_soma_bones_fsq"
MOTIONS = UPSTREAM / "data/motion_for_trackers/anatomic_soma_bones_seed_mini.pt"
CLIPS = ("Walk", "Jog", "Backpedal", "Jump", "Side jump", "Fall", "Crouch", "Dance", "Turn", "Warm up")


def read_weights(path, digest):
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != digest:
            raise ValueError(f"Wrong asset or Git LFS pointer at {path}")
        f.seek(0)
        return torch.load(f, map_location="cpu", weights_only=True)


def network(weights, name):
    prefix = "_actor.mu." + name + "."
    norm = prefix + "norm.running_obs_norm."
    mean = weights[norm + "mean"].float()
    inv = torch.rsqrt(weights[norm + "var"].float() + 1e-5)
    layers = [(weights[prefix + f"mlp.{i}.weight"], weights[prefix + f"mlp.{i}.bias"])
              for i in range(0, 11, 2)]

    def evaluate(x):
        x = ((x - mean) * inv).clamp(-5, 5)
        for i, (w, b) in enumerate(layers):
            x = torch.nn.functional.linear(x, w, b)
            if i < len(layers) - 1:
                x.relu_()
        return x
    return evaluate


def tan_normal(rot):
    return rot[..., (0, 2)].swapaxes(-2, -1)


def observations(chest, state, future):
    # All 53 bodies, including hinge carriers. Remove chest heading only.
    pos, rot, vel, spin = state
    p, r, v, w = future
    yaw = np.arctan2(rot[chest, 1, 0], rot[chest, 0, 0])
    c, s = np.cos(yaw), np.sin(yaw)
    heading = np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]])
    relative = (pos - pos[chest]) @ heading.T
    current = np.concatenate([a.ravel() for a in (
        pos[chest, 2:3], relative[:chest], relative[chest + 1:],
        tan_normal(heading @ rot), vel @ heading.T, spin @ heading.T)])
    targets = np.concatenate([a.reshape(len(p), -1) for a in (
        (p - pos[chest]) @ heading.T, (p - pos) @ heading.T,
        tan_normal(heading @ r), tan_normal(rot.swapaxes(-2, -1) @ r),
        (v - vel) @ heading.T, (w - spin) @ heading.T)], axis=1)
    return torch.from_numpy(current).float(), torch.from_numpy(targets.ravel()).float()


def make_model(robot, scene=None):
    xml = ET.parse(UPSTREAM / "protomotions/data/assets/mjcf/anatomic_soma.xml")
    ET.SubElement(xml.find("worldbody"), "geom", name="floor", type="plane", size="0 0 .05")
    tracked = [body.get("name") for body in xml.iter("body")]
    hands = Hands(xml)
    if scene is not None:
        scene.build(xml)
    model = mj.MjModel.from_xml_string(ET.tostring(xml.getroot(), encoding="unicode"))
    fps = robot["simulation_params"]["mujoco"]["fps"]
    model.opt.timestep = 1 / fps
    model.opt.integrator = mj.mjtIntegrator.mjINT_IMPLICITFAST
    model.geom_friction[:, 0] = 1
    # Keep the same unilateral stops under power and during free fall. Start
    # braking just inside the range so the compliant solve has room to act.
    if (model.jnt_type[0] != mj.mjtJoint.mjJNT_FREE or
            not np.all(model.jnt_type[1:99] == mj.mjtJoint.mjJNT_HINGE) or
            not np.all(model.jnt_limited[1:99]) or
            model.opt.disableflags & (mj.mjtDisableBit.mjDSBL_LIMIT | mj.mjtDisableBit.mjDSBL_CONSTRAINT)):
        raise ValueError("Expected a free pelvis and limited SOMA hinge axes")
    model.jnt_solref[1:99] = [2 * model.opt.timestep, 1.]
    model.jnt_margin[1:99] = np.deg2rad(1.)
    # Empirical unloaded damping, in N m s/rad. The powered PD controller
    # already supplies velocity feedback. Never use a passive position servo.
    passive = .10 * model.dof_damping
    model.jnt_stiffness[:] = 0
    model.dof_damping[:] = 0
    gains = robot["control"]["override_control_info"]
    for i in range(52):
        j = model.actuator_trnid[i, 0]
        if model.joint(j).name != model.actuator(i).name:
            raise ValueError("Unexpected motor order")
        info, = [v for k, v in gains.items() if re.fullmatch(k, model.joint(j).name)]
        model.dof_armature[model.jnt_dofadr[j]] = info["armature"]
        model.actuator_gear[i, 0] = 1
        model.actuator_gainprm[i, 0] = info["stiffness"]
        model.actuator_biastype[i] = mj.mjtBias.mjBIAS_AFFINE
        model.actuator_biasprm[i, 1:3] = [-info["stiffness"], -info["damping"]]
        model.actuator_ctrllimited[i] = False
        model.actuator_forcelimited[i] = True
        model.actuator_forcerange[i] = [-info["effort_limit"], info["effort_limit"]]
    finger_joints = model.actuator_trnid[52:, 0]
    passive[model.jnt_dofadr[finger_joints]] = .012
    # Leave travel at short palm hinges. The longer phalanges need extra
    # stopping distance in a fall onto the fingertips.
    model.jnt_margin[finger_joints] = np.deg2rad([
        1 if name.endswith("Cup") else 2 if name.endswith("thumbBase") else 3.5 for name in hands.names])
    mj.mj_setConst(model, mj.MjData(model))
    return model, passive, hands, np.array([model.body(n).id for n in tracked])


class Tracker:
    def __init__(self, scene=None):
        self.runner = None
        cfg = json.loads((BUNDLE / "resolved_configs.json").read_text())["configs"]
        robot, env = cfg["robot"], cfg["env"]
        self.model, self.passive, self.hands, self.tracked = make_model(robot, scene)
        self.scene = scene
        self.hands.bind_pads(self.model)
        m = self.model
        self.joints = m.actuator_trnid[:, 0]
        self.qidx = m.jnt_qposadr[self.joints]
        self.vidx = m.jnt_dofadr[self.joints]
        self.contacts = m.opt.cone, m.opt.impratio, m.geom_solref[:, 0].copy()
        self.cup = np.array([m.actuator(i).trnid[0] for i in range(52,m.nu)
                             if m.actuator(i).name.endswith("Cup")])
        self.cup_margin = m.jnt_margin[self.cup].copy()
        self.little = np.array([m.actuator(i).trnid[0] for i in range(52,m.nu)
                                if m.actuator(i).name.endswith(":littleSpread")])
        self.little_margin = m.jnt_margin[self.little].copy()
        if (m.nu != 98 or len(self.tracked) != 53 or
                [m.actuator(i).name for i in range(52, m.nu)] != self.hands.names):
            raise ValueError("Unexpected SOMA body or hand layout")
        self.hz = robot["control_hz"]
        self.substeps = round(1 / (self.model.opt.timestep * self.hz))
        self.anchor = m.body(robot["anchor_body_name"]).id
        self.chest = self.tracked.tolist().index(self.anchor)
        if self.hz != 30 or self.substeps != 32:
            raise ValueError("Unexpected policy or integration rate")
        self.future = np.array(env["control_components"]["mimic"]["future_steps"])
        params = env["action_config"]["params"]
        self.offset = np.array(params["pd_action_offset"]["$tensor"])
        self.scale = np.array(params["action_scale"]["$tensor"])
        weights = read_weights(BUNDLE / "inference_last.ckpt",
                               "c13e56e85494f8c93fe9eed5b07cadef7281c2eb1188231755f858e1d0f340f0")["model"]
        self.encode = network(weights, "encoder")
        self.decode = network(weights, "decoder")
        pack = read_weights(MOTIONS, "8694871c8dc85f707ef2deda31583811f01ab765d10f9f6dbdcb039105b445ac")
        self.pack = {k: v.numpy() for k, v in pack.items() if isinstance(v, torch.Tensor)}
        quat = self.pack["grs"]
        rot = np.empty((*quat.shape[:2], 3, 3))
        for q, matrix in zip(np.roll(quat, 1, axis=-1).reshape(-1, 4), rot.reshape(-1, 9)):
            mj.mju_quat2Mat(matrix, q.astype(float))
        self.ref = self.pack["gts"], rot, self.pack["gvs"], self.pack["gavs"]
        self.vel = np.empty((len(self.tracked), 6))
        self.semantic = [int(i) for i in self.tracked if not m.body(int(i)).name.endswith("_link")]

    def set_drive(self, enabled):
        m = self.model
        if enabled:
            m.opt.disableflags &= ~int(mj.mjtDisableBit.mjDSBL_ACTUATION)
            m.dof_damping[:] = 0
        else:
            m.opt.disableflags |= mj.mjtDisableBit.mjDSBL_ACTUATION
            m.dof_damping[:] = self.passive
        self.driven = enabled

    def reset(self, clip):
        if self.runner is not None:
            self.runner.active = False
        self.set_drive(True)
        field = clip == "field"
        manual = field or clip == "manual"
        self.steering = None
        m = self.model
        m.opt.cone, m.opt.impratio, m.geom_solref[:, 0] = self.contacts
        m.jnt_margin[self.cup] = self.cup_margin
        m.jnt_margin[self.little] = self.little_margin
        if manual:
            # Use a firmer, less compliant friction constraint for side steps.
            m.opt.cone = mj.mjtCone.mjCONE_ELLIPTIC
            m.opt.impratio = 100 if field else 10
            m.geom_solref[:, 0] = .005 if field else .009
            if field:
                # Leave room to brake at a hand/thigh impact during a sprint.
                m.jnt_margin[self.cup] = np.deg2rad(2.5)
                if self.runner is not None:
                    # Outer fingers can brush the thigh in a fast change of direction.
                    m.jnt_margin[self.little] = np.deg2rad(4.5)
            # Only use the initial relaxed upper body as a bind pose.
            clip = 1
        if not np.isclose(self.pack["motion_dt"][clip], 1 / self.hz):
            raise ValueError("Unexpected sample rate")
        self.frame = i = int(self.pack["length_starts"][clip])
        self.end = i + int(self.pack["motion_num_frames"][clip]) - 1
        self.data = d = mj.MjData(self.model)
        p, r, v, w = self.ref
        d.qpos[:7] = np.r_[p[i, 0], np.roll(self.pack["grs"][i, 0], 1)]
        d.qvel[:6] = np.r_[v[i, 0], r[i, 0].T @ w[i, 0]]
        d.qpos[self.qidx[:52]] = self.pack["dps"][i]
        d.qvel[self.vidx[:52]] = self.pack["dvs"][i]
        d.qpos[self.qidx[52:]] = self.hands.reset()
        self.effort = np.zeros(self.model.nu)
        d.ctrl[:] = d.qpos[self.qidx]
        mj.mj_forward(self.model, d)
        if np.max(abs(p[i] - d.xpos[self.tracked])) > 1e-4:
            raise ValueError("Body order or bind pose mismatch")
        if manual:
            self.steering = Steering(self)
            if field:
                self.steering.field()
            d.qpos[:] = self.steering.scratch.qpos
            d.qvel[:] = 0
            d.ctrl[:] = d.qpos[self.qidx]
            mj.mj_forward(self.model, d)
        if self.scene is not None:
            self.scene.reset(self)

    @torch.inference_mode()
    def command_motors(self, command, chase=True):
        d, m = self.data, self.model
        for i, row in enumerate(self.vel):
            mj.mj_objectVelocity(m, d, mj.mjtObj.mjOBJ_XBODY, self.tracked[i], row, 0)
        state = d.xpos[self.tracked], d.xmat[self.tracked].reshape(-1, 3, 3), self.vel[:, 3:], self.vel[:, :3]
        if self.steering:
            s = self.steering
            if self.runner is not None and s.acceleration:
                # Restore the base settings on every tick, including when a
                # turn or a stop point hands control back to the tracker.
                base = s.acceleration, s.start_phase
                try:
                    self.runner.prepare(s,d,command,chase)
                    future = s.preview(command,chase,corner=True)
                finally:
                    s.acceleration, s.start_phase = base
            else:
                future = s.preview(command, chase)
        else:
            indices = np.minimum(self.frame + self.future, self.end)
            future = (x[indices] for x in self.ref)
        current, targets = observations(self.chest, state, future)
        # FSQ with nine levels, forty scalar codes and deterministic mean actions.
        codes = torch.round(torch.tanh(self.encode(targets)) * (4.5 * .9999))
        actions = self.decode(torch.cat((current, codes)))
        d.ctrl[:52] = self.offset + self.scale * actions.numpy()
        if self.steering and self.steering.acceleration:
            # Head-local forward projected onto world up. Use the existing
            # pitch motor and its effort limit to counter nod during braking.
            d.ctrl[15] += .55*d.body("Head").xmat[6]
            if self.runner is not None:
                self.runner.apply(self.steering,d.ctrl)

    def step(self, force=(0, 0, 0), drive=True, command=(0, 0, 0), hands=None, pinch=None,
             *, chase=True, observe=None):
        if not self.steering and self.frame >= self.end:
            raise StopIteration
        d, m = self.data, self.model
        if drive != self.driven:
            self.set_drive(drive)
        if drive:
            d.ctrl[52:] = self.hands.targets(hands, self.hz, pinch)
            if self.steering and self.scene is None:
                self.steering.clear_hands(self.hands.request)
            self.command_motors(command, chase)
        d.xfrc_applied[self.anchor, :3] = force
        if self.scene is not None and drive:
            self.scene.advance(self)
        elif observe is not None:
            for _ in range(self.substeps):
                mj.mj_step(m, d)
                observe(m, d)
        else:
            mj.mj_step(m, d, nstep=self.substeps)
        self.effort = d.qfrc_actuator[self.vidx]
        mj.mj_forward(m, d)
        if not drive and (np.any(self.effort) or np.any(d.qfrc_actuator)):
            raise RuntimeError("Motor torque after release")
        self.frame += 1

    def error(self):
        target = self.steering.current if self.steering else self.ref[0][self.frame]
        return np.linalg.norm(self.data.xpos[self.tracked] - target, axis=1).mean()


    def sample(self):
        d = self.data
        # Send only semantic bodies. Joint feedback stays in SOMA axis order.
        pose = np.column_stack((d.xpos, d.xquat))[self.semantic]
        return dict(pose=pose.round(6).tolist(), error=round(float(self.error()), 6), driven=self.driven,
                    angle=d.qpos[self.qidx].round(5).tolist(), target=d.ctrl.round(5).tolist(),
                    torque=self.effort.round(3).tolist(), time=round(d.time, 6),
                    speed=round(float(np.linalg.norm(d.qvel[:2])), 3),
                    heading=float(self.steering.location[2]) if self.steering else None)

    def describe(self):
        m = self.model
        neutral = mj.MjData(m)
        mj.mj_kinematics(m, neutral)
        if not np.allclose(neutral.xquat[self.semantic], [1, 0, 0, 0]):
            raise ValueError("Unexpected SOMA bind orientation")
        return dict(hz=self.hz, bodies=[m.body(i).name for i in self.semantic],
                    rest=neutral.xpos[self.semantic].tolist(),
                    limits=m.jnt_range[self.joints].tolist(),
                    axes=[m.actuator(i).name for i in range(m.nu)], names=CLIPS)


def export(tracker):
    output = dict(**tracker.describe(), trials=[])
    for i, name in enumerate((*CLIPS, "Walk + push", "Walk + release")):
        tracker.reset(i if i < len(CLIPS) else 0)
        frames = [tracker.sample()]
        while tracker.frame < tracker.end:
            tick = len(frames) - 1
            push = i == len(CLIPS) and 45 <= tick < 48
            release = i == len(CLIPS) + 1 and tick >= 45
            tracker.step(force=(150 if push else 0, 0, 0), drive=not release)
            frames.append(tracker.sample())
        errors = [frame["error"] for frame in frames[1:]]
        print(f"{name:16} {len(frames):4} frames, mean {np.mean(errors):.4f} m, peak {max(errors):.4f} m")
        output["trials"].append(dict(name=name, frames=frames))
    (ROOT / "out/soma.json").write_text(json.dumps(output, allow_nan=False, separators=(",", ":")))


def stream(tracker, weights=DEFAULT):
    # One request per policy tick. No sockets or external scene access.
    print(json.dumps(tracker.describe()), flush=True)
    for line in sys.stdin:
        message = json.loads(line)
        if "reset" in message:
            tracker.runner = Runner.load(weights) if message.get("trained") and message["reset"] == "field" else None
            tracker.reset(message["reset"])
        else:
            force = np.array(message.get("force", [0, 0, 0]), dtype=float)
            if "stopAt" in message and tracker.steering:
                tracker.steering.stop_at(message["stopAt"])
            if force.shape != (3,) or not np.isfinite(force).all():
                raise ValueError("Expected finite world force in N")
            tracker.step(force, message.get("drive", True), message.get("command", (0, 0, 0)),
                         message.get("hands"), message.get("pinch"), chase=message.get("chase", False))
        pads = tracker.hands.feedback(tracker.model, tracker.data)
        print(json.dumps(dict(**tracker.sample(), pads=pads,
                         trained=bool(tracker.driven and tracker.runner and tracker.runner.active),
                         done=not tracker.steering and tracker.frame == tracker.end),
                         allow_nan=False, separators=(",", ":")), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stream", action="store_true")
    parser.add_argument("--weights",type=Path,default=DEFAULT)
    args = parser.parse_args()
    torch.set_num_threads(2)
    if args.stream:
        stream(Tracker(),args.weights)
    else:
        export(Tracker())
