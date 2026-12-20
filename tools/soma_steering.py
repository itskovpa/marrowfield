"""Online target generator. Only the scratch kinematic skeleton is posed here."""
from math import atan2, cos, sin, sqrt, pi, acos
import mujoco as mj
import numpy as np


class Steering:
    def __init__(self, tracker):
        self.model, self.hz = tracker.model, tracker.hz
        self.scratch = mj.MjData(self.model)
        self.tracked = tracker.tracked
        self.qidx = tracker.qidx[:52]
        self.scratch.qpos[:] = tracker.data.qpos
        self.idle = np.r_[tracker.data.qpos[:7], tracker.data.qpos[self.qidx]]
        self.idle[:7] = [0, 0, .978, 1, 0, 0, 0]
        self.idle[7+9:7+16] = [0, 0, .08, 0, 0, 0, -.15]
        # Relaxed, mirrored shoulders, elbows and wrists in SOMA hinge order.
        for sign, j in [(1, 23), (-1, 33)]:
            self.idle[j:j+10] = [sign*.22, -sign*.30, sign*.22, sign*.44, sign*.59,
                                -sign*.66, sign*.46, sign*.06, -.19, sign*.05]
        # Left, right. Only the standing / walking reference uses these cues.
        self.hand_space = np.zeros(2)
        self.velocity = np.zeros(3)
        self.location = np.zeros(3)
        self.phase = 0.
        self.steps = tracker.future
        self.samples = np.r_[self.steps, self.steps + 1]
        self.times = np.arange(self.steps[-1]+2)[:,None] / self.hz
        # A 270 ms response lets the loaded foot unload before a reversal.
        self.fade = np.exp(-self.times * 3.7)
        self.current = self.pose(self.location, self.velocity, self.phase)[0]

    def clear_hands(self, pinch):
        # Ease each upper arm outward by up to 0.13 rad to leave room for
        # the fingertips beside a swinging thigh. The tracker supplies torque.
        step = 3./self.hz
        np.clip(pinch, self.hand_space-step, self.hand_space+step, out=self.hand_space)

    def pose(self, location, velocity, phase):
        x, y, yaw = location
        vx, vy, turn = velocity
        weight = min(1., sqrt(vx*vx + 3*vy*vy + .45*turn*turn))
        d = self.scratch
        q = self.idle[7:].copy()
        # The right leg swings first. Shift weight over the opposite foot.
        sway = .038 * sin(phase) * weight
        height = .973 - (.012 + .011 * cos(2*phase)) * weight
        d.qpos[:3] = [x - sin(yaw)*sway, y + cos(yaw)*sway, height]
        d.qpos[3:7] = [cos(yaw/2), 0, 0, sin(yaw/2)]
        q[0] += .075 * cos(phase) * vx
        q[8] += .06*vx
        q[9] += .22*turn
        q[20] -= .13*self.hand_space[1]
        q[30] += .13*self.hand_space[0]
        for sign, leg, arm in [(1,36,19),(-1,44,29)]:
            # +1 on right. At the middle of stance the foot passes the hip.
            wave = sign * sin(phase)
            swing = max(0., wave)
            travel = -sign * cos(phase) * .24
            stride = vx + sign * .112 * turn
            dx = stride * travel - .034
            dy = -.04*sign - sway + vy * travel
            dz = height - .0843 - .047 - .088 * swing**2 * weight
            length = sqrt(dx*dx + dy*dy + dz*dz)
            knee = 2*acos(min(.9997, length/.8553))
            hip = -atan2(dx, dz) - .5*knee - .0185
            roll = -atan2(dy, dz)
            foot_pitch = .21*vx*swing*(1 - .8*wave)
            q[leg:leg+8] = [sign*hip, roll, turn*travel, sign*(knee-.064),
                             foot_pitch-hip-knee+.064, -roll, -.09*sign, 0.]
            # Mirrored shoulder axes. Each wrist swings opposite its own foot.
            q[arm] += sign * 1.35 * travel * vx
            q[arm+3] += sign * .15 * weight
        d.qpos[self.qidx] = q
        mj.mj_kinematics(self.model, d)
        return d.xpos[self.tracked], d.xmat[self.tracked].reshape(-1,3,3)

    def preview(self, command):
        command = np.asarray(command, dtype=float)
        if command.shape != (3,) or not np.isfinite(command).all() or np.max(abs(command)) > 1:
            raise ValueError("Invalid steering vector")
        forward, left, turn = command
        scale = max(1., np.hypot(forward, left))
        goal = np.array([forward * (1 if forward > 0 else .7)/scale, left*.5/scale, turn*1.1])
        speed = goal + (self.velocity - goal) * self.fade
        delta = (speed[1:] + speed[:-1]) * (.5/self.hz)
        yaw = self.location[2] + np.cumsum(delta[:,2]) - .5 * delta[:,2]
        c, s = np.cos(yaw), np.sin(yaw)
        delta[:,0], delta[:,1] = c*delta[:,0]-s*delta[:,1], s*delta[:,0]+c*delta[:,1]
        path = self.location + np.cumsum(delta, axis=0)
        rate = 2*pi / self.hz
        poses = [self.pose(path[i-1], speed[i], self.phase+rate*i) for i in self.samples]
        self.location, self.velocity = path[0], speed[1]
        self.phase = (self.phase + rate) % (2*pi)
        p, r = map(np.array, zip(*poses))
        n = len(self.steps)
        spin = (r[n:] @ r[:n].swapaxes(-2, -1)) * (.5*self.hz)
        spin = spin - spin.swapaxes(-2, -1)
        self.current = p[0]
        return p[:n], r[:n], (p[n:]-p[:n])*self.hz, spin[..., [2,0,1], [1,2,0]]
