"""Bounded search and regression checks for the optional SOMA travel profile."""
import argparse
import json
from pathlib import Path
import numpy as np
import torch

from protomotions import Tracker
from soma_metrics import contact_speed


def measure(t, name, lead, duration, direction=0, interrupt=False, profile=(), record=None):
    t.reset("manual" if profile is None else "field")
    d, s = t.data, t.steering
    if profile:
        s.field(*profile)
    chase = name != "patrol"
    frames = [t.sample()] if record is not None else None
    lo, hi = t.model.jnt_range[t.joints].T
    extrema = np.array([np.inf, 0.])
    def observe(model, data):
        assert not data.xfrc_applied.any() and not data.qfrc_applied.any()
        if move:
            slip[:] += contact_speed(model,data)
        q = data.qpos[t.qidx]
        extrema[0] = min(extrema[0], data.qpos[2])
        extrema[1] = max(extrema[1], (q-hi).max(), (lo-q).max())

    path, slip = [], np.zeros(2)
    for i in range(-lead,duration+85):
        move = 0 <= i < duration and not (interrupt and 45 <= i < 81)
        turn = direction if 57 <= i < 100 else 0
        t.step(command=(int(move),0,turn), chase=chase, observe=observe)
        if frames is not None:
            frames.append(t.sample())
        if i >= 0:
            tilt = np.degrees(np.arccos(np.clip(d.body("Head").xmat[8],-1.,1.)))
            path.append([*d.qpos[:2],tilt,np.linalg.norm(d.qpos[:2]-s.location[:2])])
            if extrema[0] < .7:
                break
    if record is not None:
        record.append(dict(name=name,frames=frames))
    x = np.array(path)

    def crossing(distance):
        reached = np.flatnonzero(x[:duration,0]>=distance)
        return (int(reached[0])+1)/t.hz if reached.size else float('inf')

    end = min(duration,len(x))-1
    result = dict(name=name, hip=extrema[0], excess=extrema[1], tilt=x[:,2].max(),
                  slip=slip[0]/slip[1] if slip[1] else float('inf'), error=x[:,3].max(),
                  rest=np.linalg.norm(d.qvel[:2]), brake=np.linalg.norm(x[-1,:2]-x[end,:2]))
    if direction:
        result.update(progress=direction*x[-1,1])
    else:
        result.update(two=crossing(2), ten=crossing(10),
                      cruise=(x[end,0]-x[min(59,end),0])/((duration-60)/t.hz))
    return result


CASES = [("patrol",0,175), ("chase",9,158), ("left",12,158,1), ("right",15,158,-1),
         ("restart L",18,158,1,True), ("restart R",21,158,-1,True)]
HOLDOUT = [("late",29,167), ("short",8,123)]


def passes(r):
    return (r["hip"] > .85 and r["excess"] == 0 and r["tilt"] < 30 and
            r["slip"] < .22 and r["error"] < .4 and r["rest"] < .1 and
            r["brake"] < 2.1 and r.get("progress",8.) > 7 and
            r.get("ten",0.) <= (5.2 if r["name"] == "patrol" else 3.85))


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


def approach(t, distance):
    t.reset("field")
    t.steering.stop_at([distance,0.])
    lo, hi = t.model.jnt_range[t.joints].T
    peak = 0.
    def observe(model,data):
        nonlocal peak
        peak = max(peak,data.qpos[0]-distance)
        q = data.qpos[t.qidx]
        assert np.all((q >= lo) & (q <= hi)) and data.qpos[2] > .85, (distance,data.time)

    d = t.data
    for _ in range(round(t.hz*(distance/t.steering.max_forward+4))):
        t.step(command=(1,0,0),chase=True,observe=observe)
    error = np.linalg.norm(d.qpos[:2]-[distance,0.])
    print(distance,"m approach, peak overshoot",round(peak,4),"m, final error",round(error,4),"m")
    assert peak < .10 and error < .06 and np.linalg.norm(d.qvel[:2]) < .2
    t.steering.stop_at(None)
    for _ in range(t.hz):
        t.step(command=(1,0,0),chase=False)
    assert d.qpos[0] > distance+.8 and d.qpos[2] > .85


def stress(t):
    lo, hi = t.model.jnt_range[t.joints].T
    for seed in range(956,968):
        rng = np.random.default_rng(seed)
        t.reset("field")
        lowest = np.inf
        excess = 0.
        tilt = 0.

        def observe(model,data):
            nonlocal lowest, excess
            q = data.qpos[t.qidx]
            lowest = min(lowest, data.qpos[2])
            excess = max(excess, (lo-q).max(), (q-hi).max())
        for i in range(360):
            if i%30 == 0:
                cmd = [rng.choice([0,1,1,1]),rng.choice([-1,0,0,0,1]),rng.choice([0,0,-1,1])]
                chase = rng.random() > .35
            t.step(command=cmd,chase=chase,observe=observe)
            tilt = max(tilt,np.degrees(np.arccos(np.clip(t.data.body("Head").xmat[8],-1.,1.))))
            if lowest < .7:
                break
        print(seed,"hip",lowest,"limit excess",excess,"tilt",tilt,flush=True)
        assert lowest > .85 and excess == 0 and tilt < 30, seed


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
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
    results = []
    for case in CASES+HOLDOUT:
        result = measure(t,*case,record=record)
        results.append(result)
        show(result)
        assert passes(result), result
    t.reset("manual")
    assert t.model.opt.impratio == 10 and np.array_equal(t.model.jnt_margin[t.cup],t.cup_margin)
    baseline = measure(t,"precision",9,360,profile=None)
    show(baseline)
    assert 9.5 < baseline["ten"] < 10.5
    for distance in (2,4,10,20):
        approach(t,distance)
    if args.stress:
        stress(t)
    if args.record:
        args.record.write_text(json.dumps(dict(**t.describe(),trials=record),allow_nan=False))
    if args.opponent:
        compare(results,args.opponent)
