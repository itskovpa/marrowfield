"""Paired physical carry tests. Run in the local SOMA environment."""
import argparse
import numpy as np
import mujoco as mj
import torch

from soma_carry import Carry
from soma_exchange import LOCAL
from soma_reach import admissible, anatomical_wrist


def verify(c, delay=0):
    c.reset(hold=bool(delay))
    m, d = c.model, c.data
    assert m.joint("cargo").type[0] == mj.mjtJoint.mjJNT_FREE and m.neq == 0
    hinges = m.actuator_trnid[:,0]
    q = m.jnt_qposadr[hinges]
    lo, hi = m.jnt_range[hinges].T
    assert len(hinges) == 196 and m.jnt_limited[hinges].all()
    original = c.loads.sense

    def observe(model, data):
        angles = data.qpos[q]
        assert np.all((angles >= lo) & (angles <= hi)), "hinge outside limits"
        assert np.all((data.ctrl >= lo) & (data.ctrl <= hi)), "motor outside range"
        for actor in c.pair.people:
            wrist = data.qpos[actor.q][actor.reach.qa]
            assert admissible(wrist), (d.time, actor.index, np.degrees(anatomical_wrist(wrist)))
        assert not data.xfrc_applied.any() and not data.qfrc_applied.any()
        original(model, data)

    c.loads.sense = observe
    poses, carries = [], [[], []]
    seen_shared = False
    while not c.result:
        if c.status == "Waiting":
            assert not c.released and c.loads.grasp == [3,0]
            delay -= 1
            c.hold = delay > 0
        assert d.time < 28
        c.step()
        poses.append(c.stance)
        if c.released and not seen_shared:
            assert c.loads.grasp == [3,3] and c.shared >= 3
            assert c.loads.force[1] > .25*c.weight and not c.loads.force[2:].any()
            seen_shared = True
        if c.status in ("First carry", "Second carry"):
            i = int(c.status == "Second carry")
            assert not c.loads.force[2:].any()
            assert d.body("cargo").xpos[2] > 1.05
            assert c.loads.grasp[1-i] == 0
            carries[i].append([d.body("cargo").xpos[1], c.pair.people[i].t.data.qpos[1],
                               c.loads.force[i]/c.weight, c.loads.grasp[i] == 3])
    c.loads.sense = original
    assert c.result == "Delivered" and seen_shared and c.transferred, c.result
    assert not any(c.loads.grasp) and c.loads.force[3] > .9*c.weight
    for i, samples in enumerate(carries):
        positions = np.array(samples)
        assert np.all(positions[-1,:2]-positions[0,:2] > (.85 if not i else .67))
        assert abs(positions[:,2].mean()-1) < .05
        assert positions[:,3].mean() > .92
    poses = np.array(poses)
    assert poses[:,:,0].min() > .90 and poses[:,:,1].max() < 10
    assert poses[:,:,2].max() < 24 and poses[:,:,3].max() < .082
    print(c.mass, c.result, round(d.time,2), "s, min hip height", poses[:,:,0].min(),
          "peak lean, head tilt and offset", poses[:,:,1:].max(axis=(0,1)))
    return poses


def compare_posture(c, corrected):
    """Keep the geometry and timing identical through the waiting interval."""
    c.correction = False
    c.reset()
    before = []
    while not c.result:
        assert c.data.time < 28
        c.step()
        before.append(c.stance)
    c.correction = True
    before = np.array(before)
    assert c.result == "Delivered"
    # Check the receiver during the pickup and the worst excursion of
    # either person over the whole task, including disengagement.
    waiting = slice(30,195)
    assert corrected[waiting,1,1].mean()+2 < before[waiting,1,1].mean()
    assert corrected[:,:,1].max()+2 < before[:,:,1].max()
    assert corrected[:,:,3].max()+.01 < before[:,:,3].max()
    print("uncorrected peak lean, head tilt and offset", before[:,:,1:].max(axis=(0,1)))


def fail(c, mode):
    c.reset()
    if mode == "slick":
        c.model.geom_friction[c.ids] = 0.
    while not c.result:
        assert c.data.time < 25
        if mode == "open" and c.data.time >= 7:
            c.drop = True
        if mode == "refuse" and c.data.time >= 9:
            # Remove motor closure at the receiver only. Keep the donor powered.
            a = c.pair.people[1]
            a.reach.closed = a.reach.open
        c.step()
    assert not c.transferred and not c.released
    if mode == "open":
        assert c.result == "Dropped" and c.data.body("cargo").xpos[2] < .15
    elif mode == "refuse":
        assert c.result == "Grip not secure" and c.loads.grasp[0] == 3
        del c.pair.people[1].reach.closed
    else:
        assert c.result in ("Missed pickup", "Grip not secure", "Dropped")
    print(mode, c.result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--ship", action="store_true")
    path = LOCAL if parser.parse_args().ship else None
    torch.set_num_threads(2)
    bar = Carry(path)
    compare_posture(bar, verify(bar))
    verify(Carry(path, .055, True))
    verify(bar, 32)
    for mode in ("open", "refuse", "slick"):
        fail(bar, mode)
