"""Online target generator. Only the scratch kinematic skeleton is posed here."""
from math import atan2, cos, sin, sqrt, pi, acos
import mujoco as mj
import numpy as np


class Steering:
    max_forward = 1.
    cadence = 1.
    stride_scale = 1.
    acceleration = None
    patrol = 2.2
    stop_point = None
    start_phase = .9

    def stop_at(self, point):
        """Brake on a straight approach to world XY in metres. None cancels."""
        if point is None:
            self.stop_point = None
            return
        p = np.array(point,dtype=float)
        if not self.acceleration or p.shape != (2,) or not np.isfinite(p).all():
            raise ValueError("Expected finite XY for a field approach")
        self.stop_point = p

    def field(self, cadence=1.45, stride=.65, acceleration=2.7, chase=3.2, elbow=.85):
        """Ground travel profile. Speeds in m/s, acceleration in m/s²."""
        self.max_forward = chase
        self.cadence = cadence
        self.stride_scale = stride
        self.acceleration = acceleration
        self.elbow = elbow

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
        if self.acceleration:
            clearance = .08*min(1.,max(0.,vx)/2.)
            q[20] -= clearance
            q[30] += clearance
            bend = self.elbow*max(0., min(1., (vx-1.)/2.))
            q[22] += bend
            q[32] -= bend
        for sign, leg, arm in [(1,36,19),(-1,44,29)]:
            # +1 on right. At the middle of stance the foot passes the hip.
            wave = sign * sin(phase)
            swing = max(0., wave)
            travel = -sign * cos(phase) * .24
            stride = vx*self.stride_scale + sign * .112 * turn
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

    def preview(self, command, chase=True, *, corner=False):
        command = np.asarray(command, dtype=float)
        if command.shape != (3,) or not np.isfinite(command).all() or np.max(abs(command)) > 1:
            raise ValueError("Invalid steering vector")
        forward, left, turn = command
        if self.acceleration:
            if np.linalg.norm(self.velocity) < 1e-4:
                # The resting pose is phase invariant. Start on a reproducible
                # support leg regardless of how long the actor has waited.
                self.phase = self.start_phase
            # Limit lateral acceleration during the first steps of a turn.
            if corner and turn:
                # A fast diagonal cut first needs to shed forward speed.
                # Preserve the raw turn request below for the braking ramp.
                support = max(0.,min(1.,(self.velocity[0]-1.7)/1.2))
                left *= 1-support*.75
                turn *= 1-support*.5
            turn *= min(1., 1.65/max(1., self.velocity[0]))
        limit = self.patrol if self.acceleration and not chase else self.max_forward
        scale = max(1., np.hypot(forward, left))
        if self.acceleration and (left or abs(self.velocity[1]) > .1):
            # Keep the lead leg available for lateral support. Constrain
            # forward input before normalizing the diagonal command.
            forward = min(forward, 1.85*scale/limit)
            scale = max(1., np.hypot(forward, left))
        goal = np.array([forward * (limit if forward > 0 else .7)/scale, left*.5/scale, turn*1.1])
        speed = goal + (self.velocity - goal) * self.fade
        if self.acceleration:
            # Forecast the same bounded acceleration the next tick can use.
            # Allow the stance foot to unload before changing direction.
            target = min(goal[0], self.max_forward-(self.max_forward-1.6)*abs(command[2]))
            change = self.acceleration*self.times[:,0]
            speed[:,0] = self.velocity[0]+np.clip(target-self.velocity[0],-change,change)
            if self.stop_point is not None and target > 0 and self.velocity[0] >= 0:
                # Project the remaining leg onto the current heading. Forecast
                # the braking ramp in every pose, including on short legs
                # where there is not enough room to reach cruising speed.
                dx, dy = self.stop_point-self.location[:2]
                yaw = self.location[2]
                remaining = max(0., dx*cos(yaw)+dy*sin(yaw))
                v, a = self.velocity[0], self.acceleration
                peak = max(v,min(target,sqrt(a*remaining+.5*v*v)))
                coast = max(0., remaining-(peak*peak-.5*v*v)/a)/max(.001,peak)
                end = (2*peak-v)/a+coast
                speed[:,0] = np.minimum(speed[:,0],np.maximum(0.,a*end-change))
        delta = (speed[1:] + speed[:-1]) * (.5/self.hz)
        yaw = self.location[2] + np.cumsum(delta[:,2]) - .5 * delta[:,2]
        c, s = np.cos(yaw), np.sin(yaw)
        delta[:,0], delta[:,1] = c*delta[:,0]-s*delta[:,1], s*delta[:,0]+c*delta[:,1]
        path = self.location + np.cumsum(delta, axis=0)
        rate = 2*pi*self.cadence / self.hz
        poses = [self.pose(path[i-1], speed[i], self.phase+rate*i) for i in self.samples]
        self.location, self.velocity = path[0], speed[1]
        self.phase = (self.phase + rate) % (2*pi)
        p, r = map(np.array, zip(*poses))
        n = len(self.steps)
        spin = (r[n:] @ r[:n].swapaxes(-2, -1)) * (.5*self.hz)
        spin = spin - spin.swapaxes(-2, -1)
        self.current = p[0]
        return p[:n], r[:n], (p[n:]-p[:n])*self.hz, spin[..., [2,0,1], [1,2,0]]
