"""Exercise the coupled hand and body solver, then verify the visible hands."""
from pathlib import Path
import json
import subprocess

import mujoco as mj
import numpy as np
import torch

from protomotions import Tracker


def check_pinch(t):
    t.reset("manual")
    d, m = t.data, t.model
    frames = []
    previous = d.ctrl[52:].copy()
    peak = 0.
    # Approach from a fist, restore the fist, then repeat from open hands.
    for i in range(185):
        curl = 1. if i < 105 else 0.
        pinch = 25 <= i < 68 or 130 <= i < 158
        t.step(hands=[[curl]*5]*2, pinch=[pinch]*2, command=(.72, 0, 0))
        peak = max(peak, np.max(abs(d.ctrl[52:]-previous)))
        previous[:] = d.ctrl[52:]
        pads = np.array(t.hands.feedback(m, d))
        held = 56 <= i < 68 or 150 <= i < 158
        if held:
            assert np.all(abs(pads[:,0]) < .0002) and np.all(pads[:,1] > .1), (i, pads)
        if i in (20, 100, 180):
            assert np.all(pads[:,0] > .01) and not pads[:,1].any()
        assert d.qpos[2] > .75
        frames.append(dict(**t.sample(), closed=i in (20, 100), pinch=held,
                           sites={n.lower(): d.body(n).xpos.tolist() for n in t.hands.links}))
    assert d.qpos[0] > 3 and np.degrees(peak) < 10, np.degrees(peak)
    subprocess.run(["node", str(Path(__file__).with_name("soma-hand-fit.mjs"))],
                   input=json.dumps(dict(**t.describe(), frames=frames)), text=True, check=True)

    # Break just one pinch with a real outward force at unchanged motor targets.
    t.reset("manual")
    d = t.data
    a, b = t.hands.pads[0]
    for i in range(60):
        force = d.xfrc_applied[m.geom_bodyid[a], :3]
        force[:] = 0
        if 32 <= i < 43:
            away = d.geom_xpos[a]-d.geom_xpos[b]
            force[:] = 3*away/np.linalg.norm(away)
        t.step(pinch=[True, True])
        if i == 30:
            fixed = d.ctrl[52:].copy()
        if i >= 30:
            np.testing.assert_array_equal(fixed, d.ctrl[52:])
            left, right = t.hands.feedback(m, d)
            assert right[1] > .1
            if i in (30, 59):
                assert left[1] > .1
            if i == 40:
                assert left[1] == 0 and left[0] > .004
                print(f"3 N separated left pads by {1000*left[0]:.2f} mm, right retained {right[1]:.2f} N")
    t.step(drive=False)
    assert not t.effort.any()


def check(t):
    m = t.model
    meta = t.describe()
    axes = meta["axes"]
    assert len(set(axes[52:])) == 46
    for side in ("Left", "Right"):
        assert sum(name.startswith(side+":") for name in axes) == 23
    t.reset("manual")
    d = t.data
    assert not d.ncon
    frames = []
    for i in range(90):
        goal = 1. if 15 <= i < 55 else 0.
        t.step(hands=[[goal]*5]*2)
        frame = t.sample()
        frame["sites"] = {name.lower(): d.body(name).xpos.tolist() for name in t.hands.links}
        frames.append(frame)
    subprocess.run(["node", str(Path(__file__).with_name("soma-hand-fit.mjs"))],
                   input=json.dumps(dict(**meta, frames=frames)), text=True, check=True)
    for side, prefix in enumerate(("Left:", "Right:")):
        for digit, name in enumerate(("thumb", "index", "middle", "ring", "little")):
            target = np.zeros((2, 5))
            target[side, digit] = 1
            for _ in range(25):
                t.step(hands=target, command=(1, 0, 0))
            q = d.qpos[t.qidx]
            assert q[axes.index(prefix+name+"Mcp")] > (.45 if digit == 0 else 1.15), name
            other = "Left:" if side else "Right:"
            assert abs(q[axes.index(other+name+"Mcp")]) < .12
            assert d.qpos[2] > .75
    assert d.qpos[0] > 6.
    # Equal command, additional external fingertip force in one trial only.
    def loaded(force):
        t.reset("manual")
        d = t.data
        tip = d.body("Left:index-3")
        for i in range(25):
            if i >= 20:
                d.xfrc_applied[tip.id,:3] = d.body("LeftHand").xmat.reshape(3,3)[:,0]*force
            t.step()
        return d.qpos[t.qidx].copy(), d.ctrl.copy(), d.body("LeftHand").xpos.copy()
    free, targets, wrist = loaded(0)
    pushed, same, moved = loaded(3)
    assert np.array_equal(targets[52:],same[52:])
    delta = abs(pushed-free)
    assert delta[axes.index("Left:indexMcp")] > .04
    assert delta[axes.index("Right:indexMcp")] < .01
    assert np.linalg.norm(wrist-moved) > 1e-4
    # A fall must produce real contact load on a digit, with zero motor torque.
    peak = 0.
    wrench = np.empty(6)
    for _ in range(90):
        t.step(drive=False)
        assert not np.any(t.effort)
        for i, c in enumerate(t.data.contact):
            names = [m.geom(int(g)).name for g in c.geom]
            if "floor" in names and any(":" in n for n in names):
                mj.mj_contactForce(m,t.data,i,wrench)
                peak = max(peak,wrench[0])
    assert peak > .1, peak
    print("Ten isolated digit commands while walking, 3 N fingertip load and release passed.",
          "Peak sampled digit-floor load", round(peak,2), "N")


if __name__ == "__main__":
    torch.set_num_threads(2)
    tracker = Tracker()
    check(tracker)
    check_pinch(tracker)
