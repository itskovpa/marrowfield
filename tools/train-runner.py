"""Train the bilateral residual network by ranked, mirrored perturbations."""
import argparse
from concurrent.futures import ProcessPoolExecutor
import json
from pathlib import Path
import numpy as np
import torch

from protomotions import Tracker
from soma_runner import Runner, VERSION, COUNT, DEFAULT, initial
from soma_trials import measure, passes, CASES, HOLDOUT, MIXED_SEEDS, stress, approach


def setup():
    global tracker
    torch.set_num_threads(1)
    tracker = Tracker()


def rollout(job):
    weights, case = job
    tracker.runner = None if weights is None else Runner(weights)
    return measure(tracker,*case)


def score(r):
    # Lower is better. A fast fall or a joint excursion cannot earn credit.
    if not passes(r):
        return 100 + max(0.,r["tilt"]-30) + 100*r["excess"]
    return (3*r.get("two",0.) + r.get("ten",0.) + 12*r["slip"] +
            r["excursion"] + .008*r["tilt"] + .00003*r["peak"])


def train(pool, weights, start, epochs, population, folder, seed):
    mean = weights.copy()
    for epoch in range(start,start+epochs):
        rng = np.random.default_rng([seed,epoch])
        # Vary when the command arrives and where in the stride braking starts.
        cases = [("chase",int(rng.integers(1,24)),int(rng.integers(120,155))),
                 ("patrol",int(rng.integers(0,20)),int(rng.integers(160,183)))]
        noise = rng.normal(size=(population//2,COUNT))
        sigma = max(.055,.20*.87**epoch)
        batch = np.clip(mean+sigma*np.vstack((noise,-noise,np.zeros(COUNT))),-3.,3.)
        trials = list(pool.map(rollout,[(w,c) for w in batch for c in cases]))
        loss = np.array([score(r) for r in trials]).reshape(-1,len(cases)).mean(1)
        rank = np.argsort(loss)
        elite = rank[:max(2,population//4)]
        mean = batch[elite].mean(axis=0)
        winner = rank[0]
        attempt = dict(version=VERSION,epoch=epoch+1,weights=batch[winner].tolist(),
                       mean=mean.tolist(),loss=float(loss[winner]),seed=seed,
                       cases=cases,results=[{k:v if k=="name" or np.isfinite(v) else None for k,v in r.items()}
                                for r in trials[2*winner:2*winner+2]])
        path = folder/f"epoch-{epoch+1:04}.json"
        save(path,attempt)
        print("Epoch",epoch+1,"best",round(loss[winner],4),"paired passes",int((loss<50).sum()),
              "of",len(batch),flush=True)
        yield path


def save(path,data):
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(data,allow_nan=False,indent=2)+"\n",encoding="utf-8")
    temp.replace(path)


def load(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    if data["version"] != VERSION:
        raise ValueError(f"Incompatible policy in {path}")
    Runner(data["weights"])
    return np.asarray(data["weights"],dtype=float)


def qualify(job):
    weights, test, value = job
    tracker.runner = Runner(weights)
    try:
        if test == "approach":
            approach(tracker,value)
        else:
            stress(tracker,[value])
        return True
    except AssertionError:
        print("Failed",test,value,flush=True)
        return False


def promote(pool, candidate, champion, target):
    cases = CASES+HOLDOUT
    rows = list(pool.map(rollout,[(w,c) for w in (champion,candidate) for c in cases]))
    old, new = rows[:len(cases)], rows[len(cases):]
    if not all(map(passes,new)):
        print("Failed fixed trials:",[r["name"] for r in new if not passes(r)])
        return False

    # Compare paired trials again under today's controller. Training losses
    # depend on random command timings and are not comparable across epochs.
    def metrics(results):
        straight = [r for r in results if "two" in r]
        return np.array([np.mean([r[key] for r in straight])
                         for key in ("two","ten","excursion","slip","peak")])

    before, after = metrics(old), metrics(new)
    print("Mean 2 m, 10 m, brake excursion, contact speed and peak load")
    print("Incumbent",before,"candidate",after,flush=True)
    if np.any(after > before) or not np.any(after[:4] < before[:4]):
        return False
    if champion is not None:
        for prior, trial in zip(old,new):
            if "progress" in prior and trial["progress"] < prior["progress"]-.05:
                print("Lost turn progress",trial["name"])
                return False
    jobs = [(candidate,"approach",d) for d in (2,4,10,20)]
    jobs += [(candidate,"mixed",s) for s in MIXED_SEEDS]
    if not all(pool.map(qualify,jobs)):
        return False
    save(target,dict(version=VERSION,weights=candidate.tolist()))
    return True


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,default=Path("out/runner"))
    parser.add_argument("--workers",type=int,default=4)
    parser.add_argument("--epochs",type=int,default=4)
    parser.add_argument("--population",type=int,default=10)
    parser.add_argument("--seed",type=int,default=242)
    parser.add_argument("--candidate",type=Path,help="Evaluate an existing checkpoint instead of training")
    parser.add_argument("--baseline",action="store_true",help="Compare to original gait in a new output folder")
    args = parser.parse_args()
    if not __debug__:
        parser.error("Regression checks require Python assertions")
    if not args.candidate and not args.epochs:
        parser.error("Specify --candidate or at least one epoch")
    if args.population < 4 or args.population%2 or args.epochs < 0:
        parser.error("Use an even population of at least four and nonnegative epochs")
    folder = args.out
    folder.mkdir(parents=True,exist_ok=True)
    target = folder/"best.json"
    if args.baseline and target.exists():
        parser.error("Cannot bypass a local champion")
    champion = None if args.baseline else load(target if target.exists() else DEFAULT)
    previous = sorted(folder.glob("epoch-*.json"),key=lambda p:int(p.stem.split("-")[1]))
    start, weights = 0, initial() if champion is None else champion
    if previous and not args.candidate:
        latest = json.loads(previous[-1].read_text())
        if latest["version"] != VERSION or latest["seed"] != args.seed:
            parser.error("Use another output folder for a different version or seed")
        start, weights = latest["epoch"], np.array(latest["mean"])
        Runner(weights)
    with ProcessPoolExecutor(args.workers,initializer=setup) as pool:
        candidates = [args.candidate] if args.candidate else train(
            pool,weights,start,args.epochs,args.population,folder,args.seed)
        for path in candidates:
            candidate = load(path)
            if promote(pool,candidate,champion,target):
                print("Promoted",path,"to",target,flush=True)
                champion = candidate
            else:
                print("Kept incumbent. Candidate",path,"did not qualify.",flush=True)


if __name__ == "__main__":
    run()
