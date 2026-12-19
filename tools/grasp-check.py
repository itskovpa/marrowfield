"""Paired physical trials. Run with the SOMA environment from the repo root."""
import mujoco as mj
import numpy as np
import torch

from protomotions import Tracker
from soma_table import Tabletop
from grasp_xl import surface


def run(t, mode):
    s, m = t.scene, t.model
    s.friction = 0 if mode == "slick" else 1.1
    s.enabled = mode != "prior"
    t.reset("manual")
    d = t.data
    assert m.neq == 0 and m.joint("prop").type[0] == mj.mjtJoint.mjJNT_FREE
    assert m.body("prop").mass[0] == s.mass and m.body("prop").mocapid[0] < 0
    history = []
    effort = []
    for i in range(8*t.hz):
        s.drop = mode == "drop" and i >= 118
        t.step()
        assert np.isfinite(d.qpos).all() and d.qpos[2] > .85
        assert not d.xfrc_applied.any() and not d.qfrc_applied.any()
        assert np.max(abs(t.effort[75:])) <= .320001
        history.append(s.sample(t))
        effort.append(np.sum(abs(t.effort[75:])))
    end = history[-1]
    correction = max(f["correction"] for f in history)
    print(f"{s.shape:9s} {mode:7s} held peak {end['peak']*1000:4.1f} mm, "
          f"final error {end['distance']*1000:5.1f} mm, correction {correction:.3f} rad, "
          f"mean summed absolute digit torque {np.mean(effort[117:146]):.3f} Nm", flush=True)
    assert end["done"] and end["supported"] and not any(end["contacts"])
    assert (correction == 0 if mode == "prior" else .005 < correction <= .09)
    if mode in ("full", "prior"):
        assert end["placed"] and end["distance"] < .025
        assert all(f["gap"] > .04 and not f["supported"] and
                   f["contacts"][-1] and any(f["contacts"][:-1]) for f in history[117:146])
    else:
        assert not end["carried"] and not end["placed"]
        if mode == "drop":
            assert history[117]["gap"] > .04 and history[145]["supported"]
        else:
            assert end["peak"] < .02
    return np.array([f["prop"][:3] for f in history])


if __name__ == "__main__":
    torch.set_num_threads(2)
    for shape in ("cube", "cylinder", "ball"):
        s = Tabletop(shape)
        t = Tracker(s)
        probe = surface(np.array([[0., 0., 0.], [1., 0., 0.]]), shape, s.size)
        np.testing.assert_allclose(np.linalg.norm(probe, axis=1), s.size[0])
        full = run(t, "full")
        prior = run(t, "prior")
        assert np.max(abs(full-prior)) > .001
        run(t, "slick")
        run(t, "drop")
        t.reset("manual")
        t.step(drive=False)
        assert not t.effort.any()
