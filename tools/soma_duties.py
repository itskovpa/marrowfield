"""Direct supply handling and a contact-operated electrical reset on a shared deck."""
from pathlib import Path
import xml.etree.ElementTree as ET

import numpy as np
import mujoco as mj
from soma_carry import Carry, Loads, PICK, YAW, travel
from soma_deck import baked_glb, deck
from soma_reach import smooth, vec

LOCAL_PROPS = Path(__file__).resolve().parents[1]/"out/qa"
# Masses are practice inputs in kg, not measurements from a game model.
ITEMS = {
    "bottle": ("lab_bottle_01", .045, [242, 147, 53]),
    "vial": ("lab_bottle_02", .035, [117, 207, 238]),
    "beaker": ("lab_beaker_small", .065, [104, 225, 178]),
    "cap": ("lab_cap_05", .018, [252, 111, 77]),
}
PANEL = np.array([1.105, .085, .94])


def surface(path):
    """Single baked game prop in metres. Convert +Y up to SOMA +Z up once."""
    gltf, read = baked_glb(path)
    node, = gltf["nodes"]
    points, faces, count = [], [], 0
    for p in gltf["meshes"][node["mesh"]]["primitives"]:
        v = read(p["attributes"]["POSITION"], "VEC3").reshape(-1, 3)
        f = read(p["indices"], "SCALAR") if "indices" in p else np.arange(len(v))
        if p.get("mode", 4) != 4 or f.max() >= len(v) or not np.isfinite(v).all():
            raise ValueError("Expected finite triangles")
        points.append(v[:,[0,2,1]]*[1,-1,1])
        faces.append(f.astype(int).reshape(-1,3)+count)
        count += len(v)
    return np.vstack(points), np.vstack(faces)


def sections(points, faces, axis, cuts):
    """Convex pieces share exact triangle/plane cuts, without gaps at seams."""
    edges = points[faces[:,[0,1,2,0]]]
    a, b = edges[:,:-1].reshape(-1,3), edges[:,1:].reshape(-1,3)
    remaining = points
    for level in cuts:
        cross = (a[:,axis] < level) != (b[:,axis] < level)
        p = a[cross]
        delta = b[cross]-p
        seam = p+delta*((level-p[:,axis])/delta[:,axis])[:,None]
        below = remaining[:,axis] < level
        yield np.vstack((remaining[below], seam))
        remaining = np.vstack((remaining[~below], seam))
    yield remaining


def add_mesh(xml, parent, name, vertices, **attrs):
    assets = xml.find("asset")
    if assets is None:
        assets = ET.SubElement(xml.getroot(), "asset")
    vertices = np.unique(vertices.round(7), axis=0)
    ET.SubElement(assets, "mesh", name=name, vertex=vec(vertices.ravel()), inertia="convex")
    ET.SubElement(parent, "geom", name=name, type="mesh", mesh=name, **attrs)


class DutyLoads(Loads):
    def __init__(self, m, ids):
        super().__init__(m, ids)
        self.button = m.geom("reset").id
        self.ticks = 0
        self.power = False
        self.required = round(3/m.opt.timestep)

    def sense(self, m, d):
        super().sense(m,d)
        if self.power:
            return
        pressed = False
        if d.joint("reset").qpos[0] >= .006:
            for j, c in enumerate(d.contact):
                a, b = c.geom
                if self.button not in (a,b):
                    continue
                hand = b if a == self.button else a
                if self.hands.get(hand, (-1,))[0] == 1:
                    mj.mj_contactForce(m,d,j,self.wrench)
                    if self.wrench[0] > .05:
                        pressed = True
                        break
        self.ticks = self.ticks+1 if pressed else 0
        self.power = self.ticks >= self.required


class Duties(Carry):
    def __init__(self, path, item, mass=None, props=LOCAL_PROPS, distance=.96):
        filename, default, self.color = ITEMS[item]
        self.item = item
        self.distance = distance
        # Keep the stop and backstep on a quarter-second grid. The arm
        # absorbs at most 35 mm of difference in the final lateral reach.
        self.duration = round(distance*3.5/.96*4)/4
        self.vertices, self.faces = surface(props/(filename+".glb"))
        self.panel, self.panel_faces = surface(props/"power_box_01.glb")
        self.height = self.vertices[:,2].max()
        cuts = {"bottle": [.054, .069], "vial": [.050]}.get(item, [])
        pieces = list(sections(self.vertices, self.faces, 2, cuts))
        names = [f"supply{i}" for i in range(len(pieces))]
        # Engage the straight wall below the shoulder or lip. The short cap
        # needs the thumb clear of the stand and a slightly tighter closure.
        height = {"bottle":.034, "vial":.034, "beaker":.050, "cap":self.height}[item]
        self.target = np.array([*PICK[:2], .99+height])
        self.destination = PICK+[0,distance,0]
        mass = default if mass is None else mass
        if not (.005 <= mass <= .5 and .75 <= distance <= 1.65):
            raise ValueError("Expected 0.005–0.5 kg and 0.75–1.65 m")

        def fixtures(xml, world):
            boxes, _ = deck(path)
            for name, pos in (("start", PICK), ("finish", self.destination)):
                boxes += [(name, [*pos[:2],.97], [.105,.12,.02]),
                          ("leg"+name,[*pos[:2],.475],[.026,.026,.475])]
                for part in names:
                    ET.SubElement(xml.find("contact"), "pair", geom1=part, geom2=name, condim="6",
                                  friction=".85 .85 .003 .002 .002", solref=".004 1")
            top = PANEL[2]-self.panel[:,2].max()
            boxes.append(("base", [*PANEL[:2], top/2], [.18,.18,top/2]))
            for name, pos, size in boxes:
                ET.SubElement(world, "geom", name=name, type="box", size=vec(size), pos=vec(pos))
            body = ET.SubElement(world, "body", name="cargo", pos=vec([*PICK[:2],.99]), euler=f"0 0 {YAW}")
            ET.SubElement(body, "freejoint", name="cargo")
            for name, vertices in zip(names, pieces):
                add_mesh(xml, body, name, vertices, priority="2", condim="6", solmix="10")
            self.panel_pos = [*PANEL[:2], top]
            for i, part in enumerate(sections(self.panel, self.panel_faces, 0, [-.12])):
                add_mesh(xml, world, f"panel{i}", part, pos=vec(self.panel_pos))
            switch = ET.SubElement(world, "body", name="reset", pos=vec(PANEL+[0,0,.03]))
            ET.SubElement(switch, "joint", name="reset", type="slide", axis="0 0 -1", limited="true",
                          range="0 .018", stiffness="150", damping="6")
            ET.SubElement(switch, "geom", name="reset", type="box", size=".063 .065 .01", mass=".08")
        self.configure(path, mass, fixtures, names)
        # Preserve the volume-weighted mass distribution across all pieces.
        cargo = self.model.body("cargo")
        cargo.inertia[:] *= mass/cargo.mass[0]
        cargo.mass[0] = mass
        mj.mj_setConst(self.model, mj.MjData(self.model))
        if item == "cap":
            hand = self.pair.people[0].reach
            hand.closed = hand.open+1.15*(hand.closed-hand.open)
        self.loads = DutyLoads(self.model,self.ids)
        self.starts[1] = (1.5,-.2)
        self.targets = [self.target, PANEL+[0,0,.042]]

    def reset(self, hold=False):
        super().reset(hold)
        self.loads.ticks = 0
        self.loads.power = False
        self.lifted = self.stocked = False
        self.clearance = .05 if hold else 0.

    def step(self):
        # Withholding the reset raises the fingers. The timer only sees contacts.
        self.clearance += np.clip((.05 if self.hold else 0.)-self.clearance, -.003, .003)
        super().step()

    def inputs(self, a, t):
        if a.index:
            reach = smooth(t, .7, 2.)-smooth(t,8.,9.)
            lower = smooth(t, 2.,3.4)-smooth(t,7.1,8.)
            grip = .65*reach
            retreat = .28*smooth(t,7.85,9.35)
            return 0., self.offset[1]+[.075*(1-reach)+retreat,0,.115*(1-lower)+.005+self.clearance], reach, grip
        s = t-4.7-self.duration
        reach = smooth(t,.7,2.)-smooth(s,3.8,4.8)
        grip = smooth(t,2.8,3.55)-smooth(s,2.2,2.95)
        y = travel(t,4.7,self.duration,self.distance)
        z = .115*(1-smooth(t,1.3,2.8)+smooth(s,3.05,3.95))+.11*smooth(t,3.6,4.6)-.115*smooth(s,.85,2.17)
        return .55*(t >= 4.7 and s < 0), self.offset[0]+[-.075*(1-reach)-.28*smooth(s,3.7,5.2), y, z], reach, grip

    def blend(self, a, t):
        if a.index:
            return smooth(t,-.6,.7)-smooth(t,8.65,10.)
        return 1-smooth(t-self.duration,9.25,10.6)

    def forward(self, a,t):
        if a.index:
            return -.4 if 7.8 <= t < 8.8 else 0.
        return -.4 if 8.35 <= t-self.duration < 9.35 else 0.

    def advance(self, t):
        d = self.data
        s = t-4.7-self.duration
        obj = d.body("cargo")
        first, _, start, end = self.loads.force/self.weight
        paused = False
        if not self.upright():
            self.result = "Posture limit"
        elif self.dropped or obj.xpos[2] < .93:
            self.status = "Falling"
            self.dropped += 1
            self.drop = True
            if self.dropped >= self.pair.hz:
                self.result = "Dropped"
        elif t < 3.6:
            self.status = "Picking up" if t >= 0 else "Preparing"
        elif t < 4.7:
            self.status = "Lifting"
            paused = t < 3.7 and self.loads.grasp[0] != 3
        elif s < .85:
            self.status = "Carrying"
            if not self.lifted:
                self.lifted = bool(first > .5 and self.loads.grasp[0] == 3 and not start and obj.xpos[2] > 1.05)
                if not self.lifted:
                    self.result = "Missed pickup"
            elif self.loads.grasp[0] != 3 or start or end:
                # Falling onto the correct stand is still a loss of control.
                self.dropped = 1
                self.drop = True
        elif s < 2.2:
            self.status = "Lowering"
            if not self.loads.grasp[0] and not self.placed:
                self.dropped = 1
                self.drop = True
            self.placed |= bool(end > .2 and self.loads.grasp[0])
        else:
            self.placed |= bool(end > .2 and self.loads.grasp[0])
            paused = not self.placed
            self.status = "Releasing" if s < 3.7 else "Stepping back"
            settled = (end > .85 and not any(self.loads.grasp) and np.linalg.norm(d.joint("cargo").qvel) < .04
                       and obj.xmat[8] > .96 and np.linalg.norm(obj.xpos[:2]-self.destination[:2]) < .06)
            self.stable = self.stable+1 if settled else 0
            self.stocked = self.stable >= 15 and self.lifted
            if s >= 6.6:
                self.result = ("Missed placement" if not self.stocked else
                               "Station ready" if self.loads.power else "Power offline")
        self.wait = self.wait+1 if paused else 0
        if self.wait > 2*self.pair.hz:
            self.result = "Grip not secure" if not self.lifted else "Missed placement"
        if not paused:
            self.frame += 1

    def describe(self):
        data = super().describe()
        data["boxes"].append(dict(name="reset", half=self.model.geom("reset").size.tolist(),
                                  pose=[*PANEL,1,0,0,0]))
        data.update(duty=self.item, distance=self.distance)
        for name, points, faces, pos, color in [
                ("panel",self.panel,self.panel_faces,self.panel_pos,[89,134,150]),
                ("supply",self.vertices,self.faces,[0,0,0],self.color)]:
            data["boxes"].append(dict(name=name, half=[0,0,0], pose=[*pos,1,0,0,0],
                                      moving=name=="supply", color=color,
                                      vertices=points.round(7).tolist(), faces=faces.tolist()))
        return data

    def sample(self):
        sample = super().sample()
        sample.update(switch=self.data.body("reset").xpos.tolist(), powered=self.loads.power,
                      progress=self.loads.ticks/self.loads.required, stocked=self.stocked,
                      canHold=not self.loads.power and self.frame < 8*self.pair.hz)
        return sample
