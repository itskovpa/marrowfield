"""Bounded search and regression checks for the optional SOMA travel profile."""
import argparse
import json
from pathlib import Path
import numpy as np
import torch

from protomotions import Tracker
from soma_trials import measure, passes, CASES, HOLDOUT, MIXED_SEEDS, stress, approach
from soma_runner import Runner, DEFAULT


def practice(t):
    # Keep evaluation starts out of selection. A failed trial disqualifies
    # the whole candidate, even if it won the straight sprint.
    scores = []
    for profile in [(1.45,.65,2.7,3.2,bend) for bend in (0.,.45,.65,.85)]:
        score = 0.
        for case in CASES:
            r = measure(t,*case,profile=profile)
            if not passes(r):
                print("Rejected", profile, end=" ")
                show(r)
                break
            score += r.get("ten",0.) + r["slip"] + r["error"] + r["tilt"]/30
        else:
            scores.append((score,profile))
    assert scores, "No viable travel profile"
    score, winner = min(scores)
    print("Selected",winner,"score",score)
    for case in HOLDOUT:
        r = measure(t,*case,profile=winner)
        show(r)
        assert passes(r), r


def show(result):
    print(result["name"], *(f"{k}={v:.4f}" for k,v in result.items() if k != "name"), flush=True)


def compare(results, speeds):
    """Conservative speed-only opponent, moving immediately at full speed."""
    behind = []
    for r in results:
        if "ten" not in r:
            continue
        speed = speeds[0 if r["name"] == "patrol" else 1]
        for key, distance in (("two",2), ("ten",10)):
            delta = r[key]-distance/speed
            print(f"{r['name']} {distance} m vs {speed:g} m/s: {delta:+.3f} s")
            if delta > 0:
                behind.append(f"{r['name']} {distance} m")
    if behind:
        raise SystemExit("Behind constant-speed opponent on " + ", ".join(behind))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    policy = parser.add_mutually_exclusive_group()
    policy.add_argument("--trained",dest="weights",action="store_const",const=DEFAULT)
    policy.add_argument("--weights",type=Path)
    parser.add_argument("--record",type=Path)
    parser.add_argument("--practice",action="store_true")
    parser.add_argument("--stress",action="store_true")
    parser.add_argument("--opponent",type=float,nargs=2,metavar=("PATROL","CHASE"),
                        help="Require equal or faster crossings at 2 and 10 m against supplied m/s")
    args = parser.parse_args()
    if args.opponent and not all(np.isfinite(v) and v > 0 for v in args.opponent):
        parser.error("Opponent speeds must be positive and finite")
    torch.set_num_threads(1)
    t = Tracker()
    record = [] if args.record else None
    if args.practice:
        practice(t)
    if args.weights:
        t.runner = Runner.load(args.weights)
    results = []
    for case in CASES+HOLDOUT:
        result = measure(t,*case,record=record)
        results.append(result)
        show(result)
        assert passes(result), result
    t.reset("manual")
    assert t.model.opt.impratio == 10 and np.array_equal(t.model.jnt_margin[t.cup],t.cup_margin)
    assert np.array_equal(t.model.jnt_margin[t.little],t.little_margin)
    baseline = measure(t,"precision",9,360,profile=None)
    show(baseline)
    assert 9.5 < baseline["ten"] < 10.5
    for distance in (2,4,10,20):
        approach(t,distance)
    if args.stress:
        stress(t,MIXED_SEEDS if args.weights else range(956,968))
    if args.record:
        args.record.write_text(json.dumps(dict(**t.describe(),trials=record),allow_nan=False))
    if args.opponent:
        compare(results,args.opponent)
