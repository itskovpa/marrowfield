"""Paired physical trials. Run with the SOMA environment from the repo root."""
import json
from pathlib import Path
import subprocess
from unittest.mock import patch

import mujoco as mj
import numpy as np
import torch

from protomotions import Tracker
from soma_table import Tabletop, admissible
from grasp_xl import surface


def checked_steps(t):
    """Observe every 960 Hz step without correcting a solved position."""
    step = mj.mj_step
    lo, hi = t.model.jnt_range[t.joints].T
    wrist_lo = np.radians([0, -45, -30])
    wrist_hi = np.radians([125, 50, 20])
    low = np.full(3, np.inf)
    high = -low
    table = t.model.geom("table").id
    thumb = {t.model.geom(f"Right:thumb-{i}").id for i in (0, 1, 3)}

    def observe(m, d, nstep):
        assert np.all((d.ctrl >= lo) & (d.ctrl <= hi)), "motor command outside stops"
        assert not t.driven or admissible(d.ctrl[t.scene.arm])
        assert not m.opt.disableflags & (mj.mjtDisableBit.mjDSBL_LIMIT | mj.mjtDisableBit.mjDSBL_CONSTRAINT)
        for _ in range(nstep):
            step(m, d)
            q = d.qpos[t.qidx]
            assert np.all((q >= lo) & (q <= hi)), (d.time, np.argmax(np.maximum(lo-q, q-hi)))
            # The SOMA wrist axes are ordered differently from the authored
            # hand. Decompose the actual relative orientation, not a motor label.
            if t.driven:
                for a, b in d.contact.geom:
                    assert not (a == table and b in thumb or b == table and a in thumb), ("thumb hit table", d.time)
                    assert {a,b} != {t.scene.neck,t.scene.shoulder}, ("neck collision", d.time)
                forearm = d.body("RightForeArm")
                palm = d.body("RightPalm")
                r = forearm.xmat.reshape(3, 3).T @ palm.xmat.reshape(3, 3)
                angles = [np.arctan2(-r[2,0], r[0,0]), np.arcsin(r[1,0]), np.arctan2(r[1,2], r[1,1])]
                np.minimum(low, angles, out=low)
                np.maximum(high, angles, out=high)
                assert np.all(low >= wrist_lo) and np.all(high <= wrist_hi), (d.time, np.degrees(low), np.degrees(high))
                assert forearm.xpos[2] < d.body("RightArm").xpos[2]-.10, "elbow lifted into shoulder"
    return patch.object(mj, "mj_step", observe)


def run(t, mode):
    s, m = t.scene, t.model
    s.friction = 0 if mode == "slick" else 1.1
    s.enabled = mode != "prior"
    t.reset("manual")
    d = t.data
    assert m.neq == 0 and m.joint("prop").type[0] == mj.mjtJoint.mjJNT_FREE
    assert m.body("prop").mass[0] == s.mass and m.body("prop").mocapid[0] < 0
    history = []
    samples = []
    effort = []
    mcp = []
    knuckle = m.joint("Right:thumbMcp").id
    for i in range(8*t.hz):
        s.drop = mode == "drop" and i >= 118
        t.step()
        assert np.isfinite(d.qpos).all() and d.qpos[2] > .85
        assert not d.xfrc_applied.any() and not d.qfrc_applied.any()
        assert np.max(abs(t.effort[75:])) <= .320001
        history.append(s.sample(t))
        mcp.append(np.degrees(d.qpos[m.jnt_qposadr[knuckle]]))
        if mode == "full" and i % 12 == 0:
            samples.append(dict(**t.sample(), palm=history[-1]["palm"], wrist=history[-1]["wrist"],
                                sites={n.lower(): d.body(n).xpos.tolist() for n in t.hands.links}))
        effort.append(np.sum(abs(t.effort[75:])))
    end = history[-1]
    palm = np.array([f["palm"][:3] for f in history])
    acceleration = np.linalg.norm(np.diff(palm, n=2, axis=0), axis=1)*t.hz**2
    correction = max(f["correction"] for f in history)
    print(f"{s.shape:9s} {mode:7s} held peak {end['peak']*1000:4.1f} mm, "
          f"final error {end['distance']*1000:5.1f} mm, correction {correction:.3f} rad, "
          f"mean summed absolute digit torque {np.mean(effort[117:146]):.3f} Nm", flush=True)
    assert end["done"] and end["supported"] and not any(end["contacts"])
    assert (correction == 0 if mode == "prior" else .005 < correction <= .09)
    if mode in ("full", "prior"):
        assert end["placed"] and end["distance"] < .025 and not end["missed"]
        assert min(mcp[117:146]) > 0, ("thumb bent backwards", min(mcp[117:146]))
        assert abs(mcp[-1]-mcp[0]) < 1
        assert acceleration.max() < 2.5, ("palm jerked", acceleration.max())
        print(f"  held MCP {np.mean(mcp[117:146]):.1f} deg, sampled palm peak {acceleration.max():.2f} m/s^2")
        assert all(f["gap"] > .04 and not f["supported"] and
                   f["contacts"][-1] and any(f["contacts"][:-1]) for f in history[117:146])
    else:
        assert not end["carried"] and not end["placed"]
        if mode == "drop":
            assert history[117]["gap"] > .04 and history[145]["supported"]
        else:
            assert end["peak"] < .02 and end["missed"]
    if samples:
        subprocess.run(["node", str(Path(__file__).with_name("grasp-fit.mjs"))],
                       input=json.dumps(dict(**t.describe(), frames=samples)), text=True, check=True)
    return np.array([f["prop"][:3] for f in history])


if __name__ == "__main__":
    torch.set_num_threads(2)
    # Each hinge separately allows these angles. Together they would bend
    # the hand sideways beyond the allowed range.
    assert not admissible(np.radians([75, 0, 0]))
    default = Tracker()
    for shape in ("cube", "cylinder", "ball"):
        s = Tabletop(shape)
        t = Tracker(s)
        probe = surface(np.array([[0., 0., 0.], [1., 0., 0.]]), shape, s.size)
        np.testing.assert_allclose(np.linalg.norm(probe, axis=1), s.size[0])
        with checked_steps(t):
            full = run(t, "full")
            prior = run(t, "prior")
            assert np.max(abs(full-prior)) > .001
            run(t, "slick")
            run(t, "drop")
            t.reset("manual")
            t.step(drive=False)
            assert not t.effort.any()
        for attr in ("jnt_type", "jnt_axis", "jnt_range", "jnt_limited"):
            np.testing.assert_array_equal(getattr(t.model, attr)[t.joints],
                                          getattr(default.model, attr)[default.joints])
