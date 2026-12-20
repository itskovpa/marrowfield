"""Bounded policy search on the actual articulated world, without a renderer."""
import argparse
import json
from pathlib import Path
import torch

from soma_exchange import Exchange, LOCAL


def rollout(env, params, delayed=False):
    env.reset(hold=delayed, **params)
    while not env.result:
        if delayed and env.ready >= 48:
            env.hold = False
        env.step()
        if env.frame >= 30*env.pair.hz:
            raise RuntimeError("Readiness did not settle")
    # Prefer standing tall, then shorter time. Reject any failed scene.
    return dict(result=env.result, seconds=round(env.data.time, 3),
                pelvis_m=round(float(env.min_height), 4))


def fit(path):
    direct, detour = (Exchange(path, mode) for mode in (False, True))
    history = []
    baseline = dict(stroke=.28, clearance=.5)

    def evaluate(params):
        samples = [rollout(env, params) for env in (direct, detour)]
        ok = all(row["result"] == "Exchange complete" and row["pelvis_m"] >= .75 for row in samples)
        score = min(row["pelvis_m"] for row in samples)-.005*sum(row["seconds"] for row in samples)
        history.append(dict(parameters=params, trials=samples, score=score if ok else None))
        print(params, samples, flush=True)
        return score if ok else float("-inf")

    best, high = baseline, evaluate(baseline)
    # Adjust the stroke first, then the path with the selected stroke.
    for field, values in (("stroke", (.27, .29)), ("clearance", (.40, .60))):
        for value in values:
            candidate = {**best, field: value}
            score = evaluate(candidate)
            if score > high:
                best, high = candidate, score
    if high == float("-inf"):
        raise RuntimeError("No candidate passed both trials")
    validation = rollout(direct, best, delayed=True)
    if validation["result"] != "Exchange complete" or validation["pelvis_m"] < .75:
        raise RuntimeError(f"Held-out delayed signal failed: {validation}")
    return dict(parameters=best, search=history, validation=validation)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--ship", type=Path, default=LOCAL if LOCAL.exists() else None)
    parser.add_argument("--output", type=Path, default=Path("out/exchange-policy.json"))
    args = parser.parse_args()
    torch.set_num_threads(2)
    result = fit(args.ship)
    args.output.write_text(json.dumps(result, indent=2))
    print("Selected", result["parameters"], "validation", result["validation"])
