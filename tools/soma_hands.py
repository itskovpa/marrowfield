"""Torque-limited digit chains on SOMA's dynamic wrists. SI units."""
import json
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET

import mujoco as mj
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
        # Thumb base, MCP, IP and index spread, MCP, PIP, DIP in hinge order.
        self.opposition = np.radians([53, 23, 1, 14, 24, -6, 25, 55, 44])
        # Clear the middle finger early when changing between pinch and
        # fist. The three thumb base motors follow a common arc, never a lock.
        for i in range(25, 76):
            u = (i-24)/52
            self.table[i,:5] = self.table[24,:5]+(self.table[76,:5]-self.table[24,:5])*u*u*(3-2*u)
        # Leave about 0.4 mm extra skin clearance as the thumb wraps under
        # walking loads. Spread is in radians and the joint stops are unchanged.
        self.table[84:,1] += .016*np.linspace(0., 1., 17)
        self.rows = np.arange(len(self.table))
        # Traverse the gesture with bounded changes in joint space.
        # Uniform curl increments rush the tuck and wrap stages of a fist.
        travel = np.max(abs(np.diff(self.table, axis=0)), axis=1)
        self.path = np.r_[0., np.cumsum(np.maximum(travel, .018))]
        self.path /= self.path[-1]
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
                    # The distal capsules stop inside the rounded skin. Add only
                    # the opposing tip pair, with no mass or world collision.
                    if link["id"] in ("thumb-3", "index-3"):
                        ET.SubElement(parent, "geom", name=name+"Pad", type="sphere",
                                      pos=vector(span), size=".00855" if "thumb" in name else ".0072",
                                      mass="0", contype="0", conaffinity="0")
            contact = xml.find("contact")
            if contact is None:
                contact = ET.SubElement(xml, "contact")
            ET.SubElement(contact, "pair", geom1=side+":thumb-3Pad", geom2=side+":index-3Pad",
                          condim="3", solref=".004 1", friction=".8 .8 .001 .001 .001")
            # Redistribute the original hand mass and neutral first moment.
            center = np.fromstring(inertia.get("pos"), sep=" ")
            inertia.set("mass", str(mass-moved))
            inertia.set("pos", vector((mass*center-moment)/(mass-moved)))
            inertia.set("diaginertia", vector(np.fromstring(inertia.get("diaginertia"), sep=" ")*(1-moved/mass)))

    def bind_pads(self, m):
        self.pads = [(m.geom(side+":thumb-3Pad").id, m.geom(side+":index-3Pad").id)
                     for side in ("Left", "Right")]
        self.wrench = np.zeros(6)

    def feedback(self, m, d):
        """Signed pad separation in metres and solved normal load in newtons."""
        result = [[mj.mj_geomDistance(m, d, a, b, 1., None), 0.] for a, b in self.pads]
        for j, pair in enumerate(d.contact.geom):
            for side, (thumb, index) in enumerate(self.pads):
                if (pair[0] == thumb and pair[1] == index) or (pair[1] == thumb and pair[0] == index):
                    mj.mj_contactForce(m, d, j, self.wrench)
                    result[side][1] += self.wrench[0]
        return result

    def reset(self):
        self.progress = np.full((2, 5), self.path[24])
        self.pinch = np.zeros(2)
        self.request = np.zeros(2)
        self.last = np.tile(self.table[24], 2)
        return self.last

    def targets(self, command, hz, pinch=None):
        if command is None and pinch is None:
            return self.last
        if command is not None:
            goal = np.asarray(command, dtype=float)
            if goal.shape != (2, 5) or not np.all(np.isfinite(goal) & (goal >= 0) & (goal <= 1)):
                raise ValueError("Expected five curls per hand in [0,1]")
            target = np.interp(100*goal, self.rows, self.path)
        else:
            target = self.progress.copy()
        request = np.zeros(2) if pinch is None else np.asarray(pinch, dtype=float)
        if request.shape != (2,) or not np.all((request == 0) | (request == 1)):
            raise ValueError("Expected one pinch switch per hand")
        self.request[:] = request
        # Pass through the relaxed pose so the thumb clears a closed fist.
        for side, on in enumerate(request):
            if on or self.pinch[side]:
                target[side, :2] = self.path[24]
                if np.all(self.progress[side, :2] == self.path[24]):
                    u = self.pinch[side]
                    self.pinch[side] = min(u+2.5/hz, on) if on else max(u-2.5/hz, 0)
        np.clip(target, self.progress-1.65/hz, self.progress+1.65/hz, out=self.progress)
        rows = np.interp(self.progress, self.path, self.rows)[:, self.owner]
        lower = np.minimum(rows.astype(int), 99)
        a = self.table[lower, self.columns]
        angles = a+(rows-lower)*(self.table[lower+1, self.columns]-a)
        for side, u in enumerate(self.pinch):
            if u:
                angles[side,:9] += (self.opposition-angles[side,:9])*(u*u*(3-2*u))
        self.last = angles.ravel()
        return self.last
