"""Falsify the exchange by removing contact, readiness and navigation."""
import argparse
import numpy as np
import mujoco as mj
import torch

from soma_deck import box_faces
from soma_exchange import Exchange, LOCAL


def verify_geometry():
    vertices = np.array([[x,y,z] for x in (-1,1) for y in (-2,2) for z in (-3,3)])
    triangles = []
    for axis in (1, 2, 4):
        for side in (0, axis):
            a,b,c,d = [i for i in range(8) if i & axis == side]
            triangles.extend([[a,b,c], [b,c,d]])
    surface = vertices[triangles]
    center, half = box_faces(surface)
    np.testing.assert_array_equal(center, [0,0,0])
    np.testing.assert_array_equal(half, [1,2,3])
    for broken in (surface.copy(), surface.astype(float)):
        if broken.dtype == float:
            broken[0,0] *= .99
        else:
            broken[1] = broken[0]
        try:
            box_faces(broken)
        except ValueError:
            continue
        raise AssertionError("Accepted non-box geometry")


def verify_actors(trial):
    m = trial.model
    observe = trial.contact
    hinges = m.actuator_trnid[:, 0]
    qpos_indices = m.jnt_qposadr[hinges]
    low, high = m.jnt_range[hinges].T

    def checked(model, data):
        angles = data.qpos[qpos_indices]
        assert np.all((low <= angles) & (angles <= high)), "hinge overtravel"
        assert np.all((low <= data.ctrl) & (data.ctrl <= high)), "command outside stops"
        observe(model, data)

    trial.contact = checked
    assert m.nu == 196 and m.joint("cargo").type[0] == mj.mjtJoint.mjJNT_FREE
    for actor in trial.pair.people:
        t = actor.t
        indices = m.actuator_trnid[actor.u, 0]
        for name in ("jnt_type", "jnt_axis", "jnt_range", "jnt_limited"):
            np.testing.assert_equal(getattr(m, name)[indices], getattr(t.model, name)[t.joints])
    for box in trial.describe()["boxes"]:
        geom = m.geom(box["name"])
        np.testing.assert_equal(box["half"], geom.size)
        if geom.id != trial.cargo:
            np.testing.assert_equal(box["pose"][:3], geom.pos)


def finish(trial):
    events = []
    while not trial.result:
        trial.step()
        if not events or events[-1] != trial.status:
            events.append(trial.status)
        if trial.phase == 0:
            assert not trial.impulse[1]
        assert np.isfinite(trial.data.qpos).all()
        assert not trial.data.xfrc_applied.any() and not trial.data.qfrc_applied.any()
    print("detour" if trial.detour else "direct", trial.result, round(trial.data.time, 2),
          "s, lowest pelvis", round(trial.min_height, 3), "m, impulses", np.round(trial.impulse, 3))
    return events


def verify(path, detour):
    trial = Exchange(path, detour)
    trial.reset()
    verify_actors(trial)
    events = finish(trial)
    assert trial.result == "Exchange complete" and trial.min_height > .75
    assert events.index("Sending") < events.index("Returning")
    assert min(trial.impulse) > .01 and trial.data.body("cargo").xpos[0] < -.045
    if detour:
        trial.reset()
        trial.via.clear()
        finish(trial)
        assert trial.result == "Blocked" and not any(trial.impulse)
    else:
        trial.reset(hold=True)
        for _ in range(4*trial.pair.hz):
            trial.step()
        assert trial.ready >= 18 and trial.since is None and not any(trial.impulse)
        np.testing.assert_allclose(trial.data.body("cargo").xpos[:2], [-.08, 0.], atol=1e-5)
        trial.hold = False
        finish(trial)
        assert trial.result == "Exchange complete"
        # Keep cargo/table collisions, exclude both humanoids.
        m = trial.model
        m.geom_contype[trial.cargo] = 2
        m.geom_conaffinity[trial.cargo] = 2
        m.geom_conaffinity[m.geom("table").id] |= 2
        # MuJoCo caches the union of each body's masks for its broad phase.
        m.body_contype[m.body("cargo").id] = 2
        m.body_conaffinity[m.body("cargo").id] = 2
        m.body_conaffinity[0] |= 2
        trial.reset()
        finish(trial)
        assert trial.result == "Missed transfer" and not any(trial.impulse)
        np.testing.assert_allclose(trial.data.body("cargo").xpos[:2], [-.08, 0.], atol=1e-5)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--ship", action="store_true")
    args = parser.parse_args()
    torch.set_num_threads(2)
    verify_geometry()
    for detour in (False, True):
        verify(LOCAL if args.ship else None, detour)
