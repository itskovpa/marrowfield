"""Physics-rate checks for bilateral freight, door contact and route clearance."""
import argparse
import mujoco as mj
import numpy as np
import torch

from soma_freight import Freight, SHIP, START, GRIP, plan, route


def check(trial, delay=0, drop=False):
    trial.reset(hold=bool(delay))
    m, d = trial.model, trial.data
    hinges = m.actuator_trnid[:,0]
    assert len(hinges) == 196 and m.jnt_limited[hinges].all()
    assert m.neq == 0 and not m.nmocap
    assert m.joint("cargo").type[0] == mj.mjtJoint.mjJNT_FREE
    assert m.joint("slide").type[0] == mj.mjtJoint.mjJNT_SLIDE
    assert m.joint("slide").id not in hinges and m.joint("cargo").id not in hinges
    q = m.jnt_qposadr[hinges]
    lo, hi = m.jnt_range[hinges].T
    original = trial.loads.sense

    def observe(model,data):
        actual = data.qpos[q]
        assert np.all((actual >= lo) & (actual <= hi)), ("joint",data.time)
        assert np.all((data.ctrl >= lo) & (data.ctrl <= hi)), ("command",data.time)
        assert not data.xfrc_applied.any() and not data.qfrc_applied.any()
        for a in trial.pair.people:
            for r in (a.reach,a.left):
                assert r.valid(data.qpos[a.q][r.qa]), ("wrist",data.time,a.index,r.side)
                assert r.valid(data.ctrl[a.u][r.arm]), ("target",data.time,a.index,r.side)
        original(model,data)
        if trial.loads.impulse == 0:
            assert abs(data.joint("slide").qpos[0]) < 1e-6

    trial.loads.sense = observe
    transit, poses, chest = [], [], []
    while not trial.result:
        assert d.time < 50
        if d.time > delay:
            trial.hold = False
        if drop and d.time > 8:
            trial.drop = True
        trial.step()
        poses.append(trial.stance)
        chest.append(d.body("peer/Chest").xquat.copy())
        p = d.body("cargo").xpos
        if trial.status == "Waiting for door":
            assert p[0] < -2.35
        if -.5 < p[0] < .4:
            assert trial.slide > 1.90 and trial.loads.impulse > .1
        if trial.lifted and not trial.placed and not drop:
            assert trial.loads.grasp == [3,3] and not trial.loads.force[2:].any()
            low = d.geom("case").xpos[2]-abs(d.geom("case").xmat[6:9])@m.geom("case").size
            transit.append([*p, low, *trial.loads.force[:2]])
    trial.loads.sense = original
    assert not trial.loads.blocked
    if drop:
        assert trial.result == "Dropped" and d.body("cargo").xpos[2] < .25 and not trial.placed
        print("Grip release dropped the case")
        return
    assert trial.result == "Delivered" and trial.crossed and trial.placed, trial.result
    assert d.time < 34+trial.wait/trial.pair.hz
    assert trial.loads.force[3] > .9*trial.weight and not any(trial.loads.grasp)
    if delay:
        assert trial.wait >= trial.pair.hz
    samples = np.array(transit)
    assert samples[-1,0]-samples[0,0] > 9.85 and samples[:,3].min() > .83
    assert np.all(samples[(samples[:,0] > 4.8) & (samples[:,0] < 6.),1] < .10)
    forces = samples[:,4:].mean(0)
    assert np.all(abs(forces/trial.weight-.5) < .1)
    assert abs(forces.sum()/trial.weight-1) < .03
    poses = np.array(poses)
    assert poses[:,:,0].min() > .90 and poses[:,:,1].max() < 12 and poses[:,:,2].max() < 30
    # Fourth differences reject smooth turns. Normalize by 16 for a
    # unit alternating signal and by 2 rad per unit quaternion displacement.
    q = np.array(chest)
    q[1:] *= np.cumprod(np.where((q[1:]*q[:-1]).sum(1)<0,-1.,1.))[:,None]
    def shake(start, stop):
        diff = np.diff(q[round(start*trial.pair.hz):round(stop*trial.pair.hz)], n=4, axis=0)
        return np.degrees(np.sqrt(np.mean((diff*diff).sum(1))))/8
    pushing = shake(3,9)
    idle = shake(15+delay,30+delay)
    print("Helper chest high-frequency RMS degrees",pushing,idle)
    assert pushing < .15 and idle < .05
    print(trial.mass,"kg",trial.result,round(d.time,2),"s, N per hand",forces.round(3),
          "door impulse N s",round(trial.loads.impulse,3),"hip min",poses[:,:,0].min(),
          "peak lean, head tilt, neck offset",poses[:,:,1:].max(axis=(0,1)),flush=True)


def lane_check():
    crate = ("Crate",[5.4,1,.35],[.4,.4,.35])
    lane = lambda obstacles: (START+GRIP+route(plan(obstacles),100)[0])[1]
    assert lane([]) > .4 and lane([crate]) < 0
    try:
        plan([("Crate",[5,0,.4],[.4,1.3,.4])])
    except ValueError:
        return
    raise AssertionError("Blocked corridor accepted")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--ship", action="store_true")
    args = parser.parse_args()
    torch.set_num_threads(1)
    lane_check()
    path = SHIP if args.ship else None
    trial = Freight(path,2.)
    check(trial)
    check(trial,drop=True)
    check(Freight(path,1.5),delay=4.)
