"""Run headlessly with the optional ProtoMotions environment."""
import argparse

import mujoco as mj
import numpy as np
import torch

from protomotions import Tracker


def contact_speed(model, data):
    # MuJoCo spatial velocities use the root subtree COM as the origin.
    load = weighted_speed = 0.
    force = np.empty(6)
    for i, contact in enumerate(data.contact):
        link = model.geom_bodyid[contact.geom2]
        if model.geom_bodyid[contact.geom1] or not link:
            continue
        mj.mj_contactForce(model, data, i, force)
        if force[0] < 10:
            continue
        velocity = data.cvel[link]
        at_contact = velocity[3:] + np.cross(velocity[:3], contact.pos - data.subtree_com[1])
        load += force[0]
        weighted_speed += np.linalg.norm(at_contact[:2]) * force[0]
    return np.array([weighted_speed, load])


def travel(t, command):
    t.reset("manual")
    d = t.data
    trace, total = [], np.zeros(2)
    for tick in range(120):
        t.step(command=command)
        assert d.qpos[2] > .75
        if tick >= 30:
            total += contact_speed(t.model, d)
            trace.append([d.body(side+part).xpos[0] - d.qpos[0]
                          for side in ("Left", "Right") for part in ("Foot", "Hand")])
    assert total[1] > 0 and total[0]/total[1] < .13
    if command == (1, 0, 0):
        for foot, wrist in [(0, 1), (2, 3)]:
            assert np.corrcoef(np.array(trace).T)[foot, wrist] < -.45
    for _ in range(70):
        t.step()
    assert d.time > 6 and d.qpos[2] > .8 and np.linalg.norm(d.qvel[:2]) < .2
    assert np.linalg.norm(d.qpos[:2] - t.steering.location[:2]) < .15
    if not command[2]:
        expected = np.array([4.0 if command[0] > 0 else 2.8, 2.0]) * command[:2]
        expected /= max(1., np.linalg.norm(command[:2]))
        assert np.linalg.norm(d.qpos[:2] - expected) < .15
    else:
        heading = d.body("Chest").xmat.reshape(3, 3)[:2, 0]
        assert np.dot(heading, [np.cos(4.4), command[2]*np.sin(4.4)]) > .9
    print(command, 'end xy', d.qpos[:2].round(2), 'loaded slip m/s', round(total[0]/total[1], 3))


def stress(t):
    rng = np.random.default_rng(42)
    for case in range(8):
        t.reset("manual")
        for tick in range(480):
            if tick % 15 == 0:
                command = rng.integers(-1, 2, 3)
            t.step(command=command)
            assert t.data.qpos[2] > .65, (case, tick, command)
        print('Interrupted travel', case, 'end xy', t.data.qpos[:2].round(2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--stress', action='store_true')
    args = parser.parse_args()
    torch.set_num_threads(2)
    tracker = Tracker()
    for cmd in [(1,0,0), (-1,0,0), (0,1,0), (0,-1,0), (1,1,0), (1,0,1), (0,0,-1)]:
        travel(tracker, cmd)
    if args.stress:
        stress(tracker)
    tracker.reset('manual')
    for _ in range(50):
        tracker.step(command=(1, 0, 0), drive=False)
    assert tracker.data.qpos[2] < .4
    tracker.reset(0)
    assert tracker.steering is None and tracker.model.opt.cone == tracker.contacts[0]
    for _ in range(60):
        tracker.step()
    assert tracker.error() < .1
    print('Release and return to recording passed')
