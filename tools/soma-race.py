"""JSON-lines bridge for two 60 Hz host ticks per SOMA decision on a clear lane."""
import argparse
import json
from pathlib import Path
import sys
import numpy as np
import torch

from protomotions import Tracker
from soma_metrics import contact_speed
from soma_runner import Runner, DEFAULT


def send(data):
    print(json.dumps(data,allow_nan=False,separators=(",",":")),flush=True)


def run(weights):
    torch.set_num_threads(1)
    t = Tracker()
    lo, hi = t.model.jnt_range[t.joints].T
    send(t.describe())
    for line in sys.stdin:
        request = json.loads(line)
        if "reset" in request:
            if request["reset"] not in ("trained","base"):
                raise ValueError("Expected trained or base")
            t.runner = Runner.load(weights) if request["reset"] == "trained" else None
            t.reset("field")
            if "stopAt" in request:
                t.steering.stop_at(request["stopAt"])
            send(t.sample())
            continue

        if request["forward"] not in (0,1) or not isinstance(request["chase"],bool):
            raise ValueError("Expected forward 0 or 1 and a chase flag")
        samples = []
        slip = np.zeros(2)
        step = 0

        def observe(m,d):
            nonlocal step
            step += 1
            q = d.qpos[t.qidx]
            if not np.all((q >= lo) & (q <= hi)) or d.qpos[2] < .85:
                raise RuntimeError(f"Unsafe race posture at {d.time:.4f} s")
            slip[:] += contact_speed(m,d)
            if step % (t.substeps//2) == 0:
                samples.append(d.qpos[:3].tolist())

        t.step(command=(request["forward"],0,0),chase=request["chase"],observe=observe)
        send(dict(samples=samples, slip=slip.tolist(), frame=t.sample()))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--weights",type=Path,default=DEFAULT)
    run(parser.parse_args().weights)
