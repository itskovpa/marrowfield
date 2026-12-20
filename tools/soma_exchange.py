"""Two SOMA walkers exchange a free parcel on a shared deck. SI, +Z up."""
import argparse
import json
from pathlib import Path
import sys

import mujoco as mj
import numpy as np
import torch

from soma_deck import station
from soma_pair import Pair
from soma_reach import smooth

LOCAL = Path(__file__).resolve().parents[1]/"out/qa/deck-source.glb"


def route(model, stand, clearance):
    """Receiver faces -X. Go past the +Y edge of the blocking crate."""
    if "freight" not in (model.geom(i).name for i in range(model.ngeom)):
        return [], [1.85, -.25]
    box = model.geom("freight")
    x, y = box.pos[:2]
    dx, dy = box.size[:2]
    lane = y+dy+clearance
    return [(x+dx+.36, lane), (x-dx-.36, lane), (stand, -.25)], [x+dx+1.4, -.25]


def steer(actor, via, stand):
    sign = actor.sign
    x, y = actor.t.steering.location[:2]
    if via:
        tx, ty = via[0]
        if len(via) > 1 and np.hypot(tx-x, ty-y) < .14:
            via.pop(0)
            tx, ty = via[0]
        return [np.clip(2*(x-tx), 0, .8), np.clip(4*(y-ty), -.85, .85), 0.]
    return [np.clip(2*(-sign*x-stand), 0, .8), 0., 0.]


def push(actor, elapsed, lateral, stroke):
    # Raise outside the lip, lower behind the parcel, push, then clear it.
    u, s = elapsed, actor.sign
    effort = max(0., min(1., smooth(u, 0, .9)-smooth(u, 2.4, 3.6)))
    forward = smooth(u, 1.1, 2.1)-smooth(u, 2.3, 2.96)
    lower = smooth(u, .75, 1.2)-smooth(u, 2.1, 2.4)
    goal = [s*(-.365+stroke*forward), lateral-s*.032, 1.108-.09*lower]
    return dict(target=goal, effort=effort)


class Exchange:
    def __init__(self, path=None, detour=False):
        self.pair = Pair(station(path, detour))
        self.model = m = self.pair.model
        self.detour, self.source = detour, bool(path)
        # Priority lets the table's sliding friction override the default feet.
        m.geom("table").priority[0] = 1
        m.geom("table").friction[0] = .32
        self.cargo = m.geom("cargo").id
        self.block = m.geom("freight").id if detour else -1
        self.owner = {}
        for i in range(m.ngeom):
            for a in self.pair.people:
                if m.geom(i).name.startswith((a.prefix+"Right:", a.prefix+"RightHand")):
                    self.owner[i] = a.index
        self.wrench = np.zeros(6)

    def reset(self, hold=False, stand=.65, clearance=.50, stroke=.28):
        self.hold, self.stand, self.stroke = hold, stand, stroke
        self.via, start = route(self.model, stand, clearance)
        self.pair.reset([(-1.85, .25), start])
        for actor in self.pair.people:
            # Bias the tracker toward the shared work surface while waiting.
            actor.neutral[16:23] = np.radians([-7, 0, 6, 0, -9, 0, 8])
        self.data = self.pair.data
        self.frame = self.ready = self.phase = self.stable = 0
        self.held_ticks = 0
        self.since = None
        self.impulse = [0., 0.]
        self.hit = False
        self.min_height = 1.
        self.result = None
        self.status = "Approaching"

    def contact(self, m, d):
        for j, c in enumerate(d.contact):
            a, b = c.geom
            if self.block in (a, b):
                self.hit = True
            if self.cargo not in (a, b):
                continue
            other = b if a == self.cargo else a
            if other in self.owner:
                mj.mj_contactForce(m, d, j, self.wrench)
                self.impulse[self.owner[other]] += self.wrench[0]*m.opt.timestep

    def step(self):
        if self.result:
            return
        d, pair = self.data, self.pair
        commands = [dict(command=steer(a, self.via if a.index else [], self.stand)) for a in pair.people]
        if self.since is not None:
            elapsed = (self.frame-self.since)/pair.hz
            if elapsed < 3.8:
                commands[self.phase].update(push(pair.people[self.phase], elapsed, self.lateral, self.stroke))
        pair.step(commands, self.contact)
        self.frame += 1
        cube = d.body("cargo").xpos
        people = [a.t.data for a in pair.people]
        self.min_height = min(self.min_height, *(a.qpos[2] for a in people))
        settled = all(abs(a.sign*a.t.data.qpos[0]+.61) < .085 and
                      abs(a.sign*a.t.data.qpos[1]-.25) < .085 and
                      np.linalg.norm(a.t.data.qvel[:2]) < .16 for a in pair.people)
        quiet = np.linalg.norm(d.joint("cargo").qvel) < .04 and abs(cube[2]-.98) < .003
        if self.hit or self.min_height < .68 or cube[2] < .90:
            self.result = "Blocked" if self.hit else "Lost balance" if self.min_height < .68 else "Parcel dropped"
        elif self.since is None:
            if self.hold:
                self.held_ticks += 1
            self.ready = self.ready+1 if settled and quiet else 0
            self.status = ("Waiting for partner" if self.hold or self.ready >= 5 else
                           "Recovering stance" if self.phase else "Approaching")
            if self.ready >= 18 and not self.hold:
                self.since = self.frame
                self.lateral = np.clip(cube[1], -.045, .045)
        else:
            self.status = ("Sending", "Returning")[self.phase]
            passed = (1-2*self.phase)*cube[0] > .045 and self.impulse[self.phase] > .001
            self.stable = self.stable+1 if passed and quiet else 0
            if self.frame-self.since >= 4*pair.hz:
                if self.stable < 12:
                    self.result = "Missed transfer"
                elif self.phase:
                    self.status = "Recovering stance"
                    if settled:
                        self.result = "Exchange complete"
                else:
                    self.phase, self.since, self.ready, self.stable = 1, None, 0, 0
        if self.frame-self.held_ticks > 23*pair.hz and not self.result:
            self.result = "Timeout"

    def describe(self):
        boxes = []
        m = self.model
        for i in range(m.ngeom):
            if m.geom_bodyid[i] == 0 or i == self.cargo:
                g = m.geom(i)
                assert g.type[0] == mj.mjtGeom.mjGEOM_BOX
                boxes.append(dict(name=g.name, half=g.size.tolist(), pose=np.r_[g.pos, g.quat].tolist()))
        return dict(**self.pair.people[0].t.describe(), boxes=boxes, imported=self.source, detour=self.detour)

    def sample(self):
        d = self.data
        cube = d.body("cargo")
        return dict(people=[a.sample() for a in self.pair.people], time=d.time, status=self.result or self.status,
                    done=bool(self.result), impulse=self.impulse.copy(), phase=self.phase,
                    prop=np.r_[cube.xpos, cube.xquat].tolist(), hold=self.hold)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--ship", type=Path)
    parser.add_argument("--detour", action="store_true")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--carry", choices=("bar", "case"))
    mode.add_argument("--freight", action="store_true")
    mode.add_argument("--duty", choices=("bottle", "vial", "beaker", "cap"))
    parser.add_argument("--kg", type=float)
    parser.add_argument("--metres", type=float)
    parser.add_argument("--props", type=Path)
    parser.add_argument("--policy", type=Path)
    parser.add_argument("--record", type=Path)
    args = parser.parse_args()
    torch.set_num_threads(2)
    if not args.freight and not args.ship and LOCAL.exists():
        args.ship = LOCAL
    if not args.duty and (args.metres is not None or args.props or (args.kg is not None and not args.freight)):
        parser.error("Use --kg with --freight or --duty, --metres and --props with --duty")
    handling = args.carry or args.duty or args.freight
    if handling and (args.policy or args.detour):
        parser.error("Use --detour and --policy with the tabletop push only")
    if args.freight:
        from soma_freight import Freight, SHIP
        path = args.ship or (SHIP if SHIP.exists() else None)
        trial = Freight(path, 1. if args.kg is None else args.kg)
    elif args.duty:
        from soma_duties import Duties, LOCAL_PROPS
        trial = Duties(args.ship, args.duty, args.kg, args.props or LOCAL_PROPS,
                       .96 if args.metres is None else args.metres)
    elif args.carry:
        from soma_carry import Carry
        trial = Carry(args.ship, .055 if args.carry == "case" else .04, args.carry == "case")
    else:
        trial = Exchange(args.ship, args.detour)
    options = {}
    if args.policy:
        options = json.loads(args.policy.read_text())["parameters"]
        if (set(options) != {"stroke", "clearance"} or not .24 <= options["stroke"] <= .32
                or not .3 <= options["clearance"] <= .8):
            raise ValueError("Invalid exchange parameters in metres")
    trial.reset(**options)
    if args.record:
        frames = [trial.sample()]
        while not trial.result:
            trial.step()
            frames.append(trial.sample())
        args.record.write_text(json.dumps(dict(**trial.describe(), frames=frames), allow_nan=False))
        if handling:
            poses = np.array([frame["posture"] for frame in frames])
            print(trial.result, trial.data.time, "min pelvis", poses[:,:,0].min(),
                  "peak trunk/head tilt", poses[:,:,1:3].max(axis=(0,1)))
        else:
            print(trial.result, trial.data.time, trial.impulse, trial.min_height)
        return
    print(json.dumps(trial.describe()), flush=True)
    for line in sys.stdin:
        request = json.loads(line)
        if "reset" in request:
            trial.reset(request["hold"], **options)
        else:
            trial.hold = request["hold"]
            if handling:
                trial.drop |= request.get("drop", False)
            trial.step()
        print(json.dumps(trial.sample(), allow_nan=False, separators=(",", ":")), flush=True)


if __name__ == "__main__":
    main()
