"""Practice real local prop meshes, monitor every joint and exercise failure paths."""
import argparse
import json
from pathlib import Path
import random

import mujoco as mj
import numpy as np
import torch

from soma_duties import Duties, ITEMS, LOCAL_PROPS
from soma_exchange import LOCAL
from soma_reach import admissible


def exercise(trial, fault=None):
    trial.reset()
    m, d = trial.model, trial.data
    assert m.neq == 0 and m.joint("cargo").type[0] == mj.mjtJoint.mjJNT_FREE
    assert m.joint("reset").type[0] == mj.mjtJoint.mjJNT_SLIDE
    assert m.body("cargo").mass[0] == trial.mass
    joints = m.actuator_trnid[:,0]
    assert len(joints) == 196 and m.jnt_limited[joints].all()
    q = m.jnt_qposadr[joints]
    lo, hi = m.jnt_range[joints].T
    loads = trial.loads
    sense = loads.sense
    if fault == "slick":
        m.geom_friction[trial.ids] = 0.
    if fault == "late-slip":
        hand = trial.pair.people[0].reach
        hand.closed = hand.open+1.08*(type(hand).closed-hand.open)

    def observe(model, data):
        x = data.qpos[q]
        assert np.all((x >= lo) & (x <= hi)), ("joint", data.time)
        assert np.all((data.ctrl >= lo) & (data.ctrl <= hi)), ("motor", data.time)
        for a in trial.pair.people:
            assert admissible(data.qpos[a.q][a.reach.qa]), ("wrist", data.time, a.index)
            assert admissible(data.ctrl[a.u][a.reach.arm]), ("target", data.time, a.index)
        assert not data.xfrc_applied.any() and not data.qfrc_applied.any()
        sense(model, data)
        if loads.power:
            assert loads.ticks*m.opt.timestep >= 3.-1e-8 and data.time >= 3.

    loads.sense = observe
    poses, transit = [], []
    interrupted = False
    while not trial.result:
        assert d.time < 25
        if fault == "open" and d.time > 7:
            trial.drop = True
        if fault == "interrupt" and loads.ticks > loads.required/3:
            trial.hold = True
        trial.step()
        if trial.hold and not loads.ticks:
            interrupted = True
        poses.append(trial.stance)
        if trial.status == "Carrying":
            obj = d.body("cargo")
            zmin = (trial.vertices @ obj.xmat[6:9]).min()+obj.xpos[2]
            transit.append([obj.xpos[1], trial.pair.people[0].t.data.qpos[1],
                            zmin-.99, loads.force[0]/trial.weight, loads.grasp[0] == 3])
    loads.sense = sense
    poses = np.array(poses)
    result = dict(item=trial.item, kg=trial.mass, metres=trial.distance, fault=fault,
                  result=trial.result, power=loads.power, stocked=trial.stocked,
                  lean=float(poses[:,:,1].max()), pelvis=float(poses[:,:,0].min()),
                  head=float(poses[:,:,2].max()), neck=float(poses[:,:,3].max()))
    if fault == "interrupt":
        assert interrupted and not loads.power and not loads.ticks
        assert trial.stocked and trial.result == "Power offline"
    if fault == "late-slip":
        assert trial.lifted and not trial.stocked and trial.result == "Dropped"
    if fault in ("open", "slick"):
        assert not trial.stocked and trial.result in ("Dropped", "Grip not secure", "Missed pickup")
        if fault == "open":
            assert d.body("cargo").xpos[2] < .15
    if trial.stocked:
        x = np.asarray(transit)
        assert np.all(x[-1,:2]-x[0,:2] > trial.distance-.16)
        assert x[:,2].min() > .06 and abs(x[:,3].mean()-1) < .05
        assert x[:,4].mean() > .90
        assert loads.force[3] > .9*trial.weight and not any(loads.grasp)
        result.update(clearance=float(x[:,2].min()), opposition=float(x[:,4].mean()),
                      error=float(np.linalg.norm(d.body("cargo").xpos[:2]-trial.destination[:2])))
    if trial.result == "Station ready":
        assert trial.stocked and loads.power
        assert result["lean"] < 10 and result["pelvis"] > .90
        assert result["head"] < 24 and result["neck"] < .082
    return result


def practice(args):
    rng = random.Random(args.seed)
    # Keep samples fixed when running one item alone or sharding a batch.
    for name in ("cap","vial","beaker","bottle"):
        _, default, _ = ITEMS[name]
        heavy = {"cap":.05, "vial":.075, "bottle":.095, "beaker":.1}[name]
        trials = [(default,.96,None), (heavy,1.20 if name == "vial" else 1.44,None)]
        if args.random:
            trials = [(round(rng.uniform(default,heavy),3), round(rng.uniform(.82,1.52),2), None)
                      for _ in range(args.random)]
        elif name == "bottle":
            trials.extend((default,.96,fault) for fault in ("interrupt","open","slick"))
        elif name == "cap":
            trials.append((heavy,1.44,"late-slip"))
        if name not in args.items:
            continue
        for mass, distance, fault in trials:
            trial = Duties(args.ship, name, mass, args.props, distance)
            result = exercise(trial, fault)
            print(json.dumps(result,allow_nan=False), flush=True)
            if not args.random and not fault:
                assert result["result"] == "Station ready", result
            yield result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--props", type=Path, default=LOCAL_PROPS)
    parser.add_argument("--ship", type=Path, default=LOCAL if LOCAL.exists() else None)
    parser.add_argument("--items", choices=ITEMS, nargs="+", default=list(ITEMS))
    parser.add_argument("--random", type=int, default=0, help="sample this many fresh loads and routes per item")
    parser.add_argument("--seed", type=int, default=17)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    torch.set_num_threads(1)
    results = list(practice(args))
    if args.report:
        args.report.write_text(json.dumps(dict(seed=args.seed, trials=results), indent=2, allow_nan=False))
