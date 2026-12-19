"""Torque-limited digit chains on SOMA's dynamic wrists. SI units."""
import json
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET

import numpy as np


def vector(values):
    return " ".join(map(str, values))


class Hands:
    def __init__(self, xml):
        source = Path(__file__).with_name("soma-hand.mjs")
        spec = json.loads(subprocess.check_output(["node", str(source)]))
        self.table = np.array(spec["targets"])
        self.owner = np.array([i for i, chain in enumerate(spec["chains"])
                               for link in chain for _ in link["axes"]])
        self.columns = np.arange(len(self.owner))
        self.names = []
        self.links = []
        for side, sign in [("Left", 1), ("Right", -1)]:
            palm = xml.find(f".//body[@name='{side}Hand']")
            # The original 50 mm radius capsule fills the space for a fist.
            palm.remove(palm.find("geom"))
            ET.SubElement(palm, "geom", name=side+"Hand", type="box",
                          pos=vector([.001, sign*.040, 0]), size=".014 .029 .034")
            inertia = palm.find("inertial")
            mass = float(inertia.get("mass"))
            moved = 0.
            moment = np.zeros(3)

            # Hand bind is +90° about local Z, reflected on the right, then
            # cyclically permuted into SOMA. Rotation axes are axial vectors.
            def local(v):
                x, y, z = v
                return np.array([z, -sign*y, x])

            for chain in spec["chains"]:
                parent, origin = palm, np.zeros(3)
                for link in chain:
                    start, end = local(link["start"]), local(link["end"])
                    name = side + ":" + link["id"]
                    parent = ET.SubElement(parent, "body", name=name, pos=vector(start-origin))
                    origin = start
                    for axis in link["axes"]:
                        key = side + ":" + axis["name"]
                        self.names.append(key)
                        ET.SubElement(parent, "joint", name=key, type="hinge", limited="true",
                                      range=vector(axis["range"]), axis=vector(sign*local(axis["axis"])),
                                      armature=".00025")
                        ET.SubElement(xml.find("actuator"), "position", name=key, joint=key,
                                      kp="1.6", kv=".04", forcerange="-.32 .32", forcelimited="true")
                    span = end-start
                    length = np.linalg.norm(span)
                    radius = .0085 if "thumb" in name else .007
                    inset = min(.25, radius*.65/length)
                    kg = .32*length
                    moved += kg
                    moment += kg*(start+end)/2
                    ET.SubElement(parent, "geom", name=name, type="capsule", size=str(radius),
                                  fromto=vector(np.r_[span*inset, span*(1-inset)]), mass=str(kg),
                                  solref=".004 1", solmix="5")
                    self.links.append(name)
            # Redistribute the original hand mass and neutral first moment.
            center = np.fromstring(inertia.get("pos"), sep=" ")
            inertia.set("mass", str(mass-moved))
            inertia.set("pos", vector((mass*center-moment)/(mass-moved)))
            inertia.set("diaginertia", vector(np.fromstring(inertia.get("diaginertia"), sep=" ")*(1-moved/mass)))

    def reset(self):
        self.curl = np.full((2, 5), .24)
        return np.tile(self.table[24], 2)

    def targets(self, command, hz):
        if command is not None:
            goal = np.asarray(command, dtype=float)
            if goal.shape != (2, 5) or not np.all(np.isfinite(goal) & (goal >= 0) & (goal <= 1)):
                raise ValueError("Expected five curls per hand in [0,1]")
            # Follow the same outside-thumb closing path as the hand study.
            self.curl += np.clip(goal-self.curl, -1.6/hz, 1.6/hz)
        rows = np.rint(100*self.curl[:, self.owner]).astype(int)
        return self.table[rows, self.columns].ravel()
