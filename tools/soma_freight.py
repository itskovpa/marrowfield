"""Two-handed transport through a passive sliding bulkhead. Metres, +Z up."""
import json
from pathlib import Path
import xml.etree.ElementTree as ET

import mujoco as mj
import numpy as np
from soma_carry import Carry, Loads, YAW, travel
from soma_reach import smooth, vec

SHIP = Path(__file__).resolve().parents[1]/"out/qa/ship_boxes.json"
START = np.array([-3.,-.54,0.])
GRIP = np.array([.395,0,1.016])
SPAN = .255
CRUISE = .8
CHANGE = 10.2+4/CRUISE
ARRIVE = CHANGE+3+6/CRUISE


def plan(boxes):
    """Choose the closest clear lane past the crates, allowing room for both elbows."""
    entry = START[1]+.96
    obstacles = [(pos[1],half[1]) for name,pos,half in boxes
                 if name.startswith("Crate") and pos[0]+half[0] > 1 and pos[0]-half[0] < 7.6]
    for shift in (0.,-.55,-.95):
        if all(abs(y-entry-shift) > half+.48 for y,half in obstacles):
            return [(4.7,3.5,0,.96), (9.2,4/CRUISE,4.,0.),
                    (CHANGE,2.,0,shift), (CHANGE+3,6/CRUISE,6.,0.)]
    raise ValueError("No clear lane to the receiving stand")


def route(legs,t):
    pos = np.zeros(3)
    v = np.zeros(2)
    for begin, duration, dx, dy in legs:
        pos[:2] += np.array([dx,dy])*travel(t,begin,duration,1)
        if begin <= t < begin+duration:
            v[:] = [dx/duration,2*dy/duration]
    return pos, v


def layout(path):
    if not path:
        return [("deck",[0,0,-.1],[12,4,.1]),
                ("jambA",[0,2.5,1.1],[.14,1.5,1.1]), ("jambB",[0,-2.5,1.1],[.14,1.5,1.1]),
                ("lintel",[0,0,2.25],[.14,1,.15]), ("Crate",[5.4,1,.35],[.4,.4,.35])]
    boxes = []
    for row in json.loads(path.read_text())["boxes"]:
        shape, name = row["three"], row["name"]
        x,h,z = shape["center"]
        if (h > 3 or x > 18 or shape["rotationZ_rad"] or
                not name.startswith(("Wall_", "Floor_", "DoorFrame_", "Bench_", "Incubator_", "Crate_L","Cage_"))):
            continue
        sx,sh,sz = shape["size"]
        boxes.append((name,[x,-z,h],[sx/2,sz/2,sh/2]))
    if not {"Floor_Lab","Floor_Corridor_L","DoorFrame_0_2"} <= {b[0] for b in boxes}:
        raise ValueError("Missing lab or corridor geometry")
    return boxes


def station(boxes, legs, mass):
    for name, pos in (("start", START+GRIP), ("finish", START+GRIP+route(legs,100)[0])):
        boxes.extend([(name,[*pos[:2],.84],[.125,.17,.02]),("leg"+name,[*pos[:2],.41],[.035,.035,.41])])
    parts = [("case",[0,0,-.096],[.10,.18,.06],.76,0)]
    for i, sign in enumerate((-1,1)):
        parts.append((f"grip{i}",[0,sign*SPAN,0],[.026,.061,.026],.08,-sign*YAW))
        parts.append((f"rail{i}",[0,sign*.212,-.044],[.015,.064,.019],.04,0))

    def build(xml, world):
        for name, pos, size in boxes:
            ET.SubElement(world,"geom",name=name,type="box",size=vec(size),pos=vec(pos))
        body = ET.SubElement(world,"body",name="cargo",pos=vec(START+GRIP))
        ET.SubElement(body,"freejoint",name="cargo")
        for name, pos, size, share, angle in parts:
            ET.SubElement(body,"geom",name=name,type="box",pos=vec(pos),size=vec(size),euler=f"0 0 {angle}",
                          mass=str(mass*share),priority="2",condim="6",solmix="10")
        for stand in ("start","finish"):
            ET.SubElement(xml.find("contact"),"pair",geom1="case",geom2=stand,condim="6",
                          friction=".85 .85 .003 .002 .002",solref=".004 1")
        door = ET.SubElement(world,"body",name="hatch",pos="-.215 0 0")
        ET.SubElement(door,"joint",name="slide",type="slide",axis="0 1 0",limited="true",
                      range="0 2.08",damping="1.5",frictionloss=".25")
        ET.SubElement(door,"geom",name="leaf",type="box",size=".035 1.01 1.02",pos="0 0 1.05",mass="4")
        ET.SubElement(door,"geom",name="pull",type="box",size=".077 .022 .145",pos="-.112 .06 1.05",mass=".25")
    return build, [p[0] for p in parts]


class FreightLoads(Loads):
    def __init__(self,m,ids):
        super().__init__(m,ids)
        self.hands = {}
        self.door = {m.geom("leaf").id,m.geom("pull").id}
        self.pushers = set()
        self.obstacles = set()
        self.blocked = False
        self.impulse = 0.
        for i in range(m.ngeom):
            name = m.geom(i).name
            if name.startswith(("Right:", "RightHand","Left:", "LeftHand")):
                self.hands[i] = (int(name.startswith("Left")), 1 if "thumb" in name else 2)
            if name.startswith(("peer/Right:", "peer/RightHand")):
                self.pushers.add(i)
            if name.startswith(("Wall_", "DoorFrame_", "Crate", "jamb", "lintel")):
                self.obstacles.add(i)

    def sense(self,m,d):
        super().sense(m,d)
        for j,c in enumerate(d.contact):
            a,b = c.geom
            if a in self.obstacles or b in self.obstacles:
                self.blocked = True
            if a in self.door or b in self.door:
                other = b if a in self.door else a
                if other in self.pushers:
                    mj.mj_contactForce(m,d,j,self.wrench)
                    self.impulse += self.wrench[0]*m.opt.timestep
                else:
                    self.blocked = True


class Freight(Carry):
    def arm_drive(self, actor, reach, blend):
        # A free arm gets policy targets at 30 Hz. Leaving the 120 Hz reach
        # stiffness active there excites a two-tick shoulder/chest oscillation.
        # Keep damping proportional to sqrt(stiffness) through release.
        arm = slice(actor.u.start+reach.arm.start, actor.u.start+reach.arm.stop)
        ratio = .05+.95*blend
        self.model.actuator_gainprm[arm,0] = reach.kp*ratio
        self.model.actuator_biasprm[arm,1] = -reach.kp*ratio
        self.model.actuator_biasprm[arm,2] = actor.t.model.actuator_biasprm[reach.arm,2]*ratio**.5

    def support(self,a,t,u):
        blend = self.blend(a,t)
        for r in a.arms:
            self.arm_drive(a,r,blend)
        if a.index:
            return
        # Bias the gaze towards neutral while retaining tracker feedback.
        u[9:16] += (a.neutral[16:23]-u[9:16])*(1-1/3)
        scale = smooth(t,3.55,3.95)-smooth(t-ARRIVE,1.8,2.25)
        torque = self.weight*GRIP[0]*scale
        pitch = a.t.data.body("Neck1").xpos[0]-a.t.data.qpos[0]
        # Express requested torque as a shorter displacement around the
        # measured angles. Keep all original stops and torque limits.
        axis = slice(2,9,3)
        q = a.t.data.qpos[a.t.qidx[axis]]
        u[axis] = q+(u[axis]-q-torque/50.-max(0.,pitch-.02))/3

    def __init__(self,path=None,mass=1.):
        if not .2 <= mass <= 5:
            raise ValueError("Expected 0.2 to 5 kg")
        boxes = layout(path)
        self.legs = plan(boxes)
        build,names = station(boxes,self.legs,mass)
        self.configure(path,mass,build,names,True)
        # Reduce numerical creep of sustained tangential contact.
        self.model.opt.impratio = 100
        self.model.actuator_gainprm[2:9:3,0] *= 3
        self.model.actuator_biasprm[2:9:3,1] *= 3
        self.model.actuator_gainprm[9:16,0] *= 3
        self.model.actuator_biasprm[9:16,1] *= 3
        self.model.actuator_biasprm[9:16,2] *= 3**.5
        a,b = self.pair.people
        b.arms = [b.reach]
        self.arm_drive(b,b.left,0.)
        b.reach.orient(YAW)
        a.left.orient(YAW)
        for r in a.arms:
            r.closed = r.open+1.4*(r.closed-r.open)
        self.starts = [START[:2],(-.75,.235,0)]
        self.targets = [START+GRIP-[0,SPAN,0],np.array([-.355,-.05,1.035])]
        self.loads = FreightLoads(self.model,self.ids)

    def reset(self,hold=False):
        super().reset(hold)
        a,b = self.pair.people
        a.t.steering.stride_scale = .9
        r = a.left
        self.other = START+GRIP+[0,SPAN,0]-r.grip_center()
        seed = r.ik(a.t,self.other+[0,0,.1],r.rest,40)
        r.seed = r.ik(a.t,self.other+[-.075,0,.115],seed,30)
        d = self.data
        d.qpos[a.q][r.qa] = d.ctrl[a.u][r.arm] = a.t.steering.idle[33:43] = r.seed
        b.reach.seed = b.reach.ik(b.t,self.offset[1]+[-.10,0,.04],b.reach.rest,40)
        d.qpos[b.q][b.reach.qa] = d.ctrl[b.u][b.reach.arm] = b.t.steering.idle[23:33] = b.reach.seed
        mj.mj_forward(self.model,d)
        for actor in (a,b):
            actor.sense(d)
        self.loads.impulse = 0.
        self.loads.blocked = False
        self.slide = 0.
        self.gate = round((self.legs[1][0]+1)*self.pair.hz)-1
        self.peer_frame = 0
        self.lifted = self.crossed = False

    def peer_time(self,t):
        return t+(self.peer_frame-self.frame)/self.pair.hz

    def inputs(self,a,t):
        if a.index:
            t = self.peer_time(t)
            reach = smooth(t,.4,1.4)-smooth(t,9.3,10.3)
            y = travel(t,1.6,7.25,1.98)
            target = self.offset[1]+[-.10*(1-reach)-.28*smooth(t,9.45,10.95),y,.04*(1-reach)]
            return .55*(1.6 <= t < 8.85),target,reach,.7*reach
        s = t-ARRIVE
        reach = smooth(t,.7,2.)-smooth(s,3.8,4.8)
        grip = smooth(t,2.8,3.55)-smooth(s,2.2,2.95)
        pos,v = route(self.legs,t)
        z = .115*(1-smooth(t,1.3,2.8)+smooth(s,3.05,3.95))+.13*smooth(t,3.6,4.6)-.135*smooth(s,.85,2.17)
        goal = self.offset[0]+pos+[-.075*(1-reach)-.28*smooth(s,3.7,5.2),0,z]
        # Feed only part of each pelvis correction into the two hand goals.
        # Passing the full fore-aft sway through jolts the case at heel strike.
        feedback = np.array([.25,.1])*(smooth(t,3.55,4.2)-smooth(s,.25,1.7))
        goal[:2] += feedback*(a.t.data.qpos[:2]-START[:2]-pos[:2])
        # Tuck the load after lift, then reach out before setting it down.
        goal[0] -= .030*(smooth(t,3.8,4.7)-smooth(s,.1,1.))
        return v[1],goal,reach,grip

    def arm_inputs(self,a,r,t):
        v,goal,reach,grip = self.inputs(a,t)
        if r is not a.reach:
            goal += self.other-self.offset[0]
        return v,goal,reach,grip

    def forward(self,a,t):
        if a.index:
            t = self.peer_time(t)
            return -.4 if 9.4 <= t < 10.4 else 0.
        return -.4 if 3.65 <= t-ARRIVE < 4.65 else route(self.legs,t)[1][0]

    def blend(self,a,t):
        return 1-smooth(self.peer_time(t),10.2,11.6) if a.index else 1-smooth(t-ARRIVE,4.55,5.9)

    def advance(self,t):
        d = self.data
        self.slide = float(d.joint("slide").qpos[0])
        obj = d.body("cargo")
        x,y,z = obj.xpos
        right,left,start,end = self.loads.force/self.weight
        secure = self.loads.grasp == [3,3]
        pause = False
        if not self.upright():
            self.result = "Posture limit"
        elif self.loads.blocked:
            self.result = "Collision"
        elif self.dropped or z < .91:
            self.status = "Grip lost"
            self.dropped += 1
            self.drop = True
            if self.dropped >= self.pair.hz:
                self.result = "Dropped"
        elif t < 3.6:
            self.status = "Taking handles"
        elif t < 4.7:
            self.status = "Lifting"
            if not secure:
                self.result = "Missed grip"
        elif t < ARRIVE+.85:
            if not self.lifted:
                self.lifted = bool(secure and min(left,right) > .12 and z > 1.075 and not start)
                if not self.lifted:
                    self.result = "Missed lift"
            if not secure or start or end:
                self.dropped = 1
            # Hold the last stationary tick. Resume on the same foot phase
            # as a clear passage, before issuing any forward command.
            if self.frame < self.gate:
                self.status = "Aligning with door"
            elif (self.slide < 1.90 or not self.loads.impulse or
                  (self.frame == self.gate and self.wait % self.pair.hz)):
                self.status = "Waiting for door"
                pause = True
            elif self.pair.people[0].t.data.qpos[0] < .45:
                self.status = "Through doorway"
            else:
                self.crossed = True
                self.status = "Changing lanes" if CHANGE <= t < CHANGE+3 else "Corridor"
        else:
            self.placed |= bool(end > .2 and any(self.loads.grasp))
            if not self.placed and not secure:
                self.dropped = 1
            self.status = "Lowering" if t < ARRIVE+2.2 else "Releasing"
            target = self.model.geom("finish").pos
            settled = (self.placed and end > .85 and not any(self.loads.grasp) and obj.xmat[8] > .98
                       and np.hypot(x-target[0],y-target[1]) < .06 and np.linalg.norm(d.joint("cargo").qvel) < .04)
            self.stable = self.stable+1 if settled else 0
            if t > ARRIVE+6.6:
                self.result = "Delivered" if self.stable >= 15 and self.crossed else "Missed stand"
        if not self.hold or self.peer_time(t) < 1.4:
            self.peer_frame += 1
        if not pause:
            self.frame += 1
        else:
            self.wait += 1
            if not self.hold and self.peer_frame > 13*self.pair.hz:
                self.result = "Door blocked"

    def describe(self):
        data = super().describe()
        for name in ("leaf","pull"):
            g = self.model.geom(name)
            data["boxes"].append(dict(name=name,half=g.size.tolist(),pose=np.r_[g.pos,g.quat].tolist(),door=True))
        data.update(freight=True,route=[(START+GRIP+route(self.legs,t)[0]).tolist()
                                      for t in (0,9.2,CHANGE,CHANGE+3,ARRIVE+1)])
        return data

    def sample(self):
        frame = super().sample()
        hatch = self.data.body("hatch")
        frame.update(slide=self.slide,door=np.r_[hatch.xpos,hatch.xquat].tolist(),
                     canHold=self.peer_frame <= round(2.4*self.pair.hz),crossed=self.crossed)
        return frame
