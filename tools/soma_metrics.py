"""Headless motion diagnostics in SI units."""
import mujoco as mj
import numpy as np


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
