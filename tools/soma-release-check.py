"""Verify passive SOMA motion at every physics step, including impacts."""
from unittest.mock import patch

import mujoco as mj
import numpy as np
import torch

from protomotions import Tracker


def check_release(t):
    m = t.model
    axes = m.jnt_axis.copy()
    limits = m.jnt_range.copy()
    lo, hi = limits[1:].T
    assert m.nv == 6 + 98 and m.njnt == 99
    assert np.all(m.jnt_limited[1:]) and np.all(lo < hi)
    assert np.allclose(t.describe()["limits"], limits[t.joints])
    step = mj.mj_step
    peak = np.full(m.nu, -np.inf)
    travel = np.zeros(m.nu)
    count = 0

    def observe(model, d, nstep):
        nonlocal count
        assert model is m
        for _ in range(nstep):
            velocity = d.qvel.copy() if not t.driven else None
            step(m, d)
            q = d.qpos[7:]
            np.maximum(peak, np.maximum(lo - q, q - hi), out=peak)
            if not t.driven:
                count += 1
                assert not np.any(d.qfrc_actuator)
                assert d.qfrc_passive @ velocity <= 1e-6

    with patch.object(mj, "mj_step", observe):
        for clip, tick, direction in [
                ("manual", 0, (0, 0, 0)), ("manual", 45, (1, 0, 0)),
                ("manual", 53, (1, 0, 1)), ("manual", 66, (0, -1, 0)),
                (0, 45, (0, 0, 0)), (1, 30, (0, 0, 0)), (3, 20, (0, 0, 0))]:
            t.reset(clip)
            d = t.data
            assert t.driven and not np.any(m.dof_damping)
            for _ in range(tick):
                t.step(command=direction)
            before, target = d.qpos[7:].copy(), d.ctrl.copy()
            duration = 90 if t.steering else min(90, t.end - t.frame)
            for i in range(duration):
                push = 150 if direction[2] and i < 3 else 0
                t.step((push, 0, 0), drive=False, command=(1, 1, 1))
                assert not t.driven and not np.any(d.qfrc_actuator)
                np.maximum(travel, abs(d.qpos[7:] - before), out=travel)
            assert np.array_equal(target, d.ctrl)
            assert d.qpos[2] < .4, (clip, tick, d.qpos[2])
            assert np.array_equal(m.jnt_axis, axes) and np.array_equal(m.jnt_range, limits)
            assert np.all(m.jnt_limited[1:])
            assert not m.opt.disableflags & (mj.mjtDisableBit.mjDSBL_LIMIT | mj.mjtDisableBit.mjDSBL_CONSTRAINT)
            print(clip, tick, "released pelvis height", round(float(d.qpos[2]), 3), "m")
    assert np.all(travel > np.deg2rad(1)), travel
    j = int(np.argmax(peak))
    print(count, "unpowered substeps, closest stop", m.joint(j+1).name,
          round(float(-np.rad2deg(peak[j])), 4), "degrees inside range")
    assert np.all(peak <= 0), (m.joint(j+1).name, np.rad2deg(peak[j]))
    t.reset("manual")
    t.step()
    assert t.driven and np.any(t.effort)


if __name__ == "__main__":
    torch.set_num_threads(2)
    check_release(Tracker())
