"""Small, bilateral residual policy on top of the frozen SOMA tracker."""
from math import cos, sin
from pathlib import Path
import json
import numpy as np


DEFAULT = Path(__file__).with_name("soma_runner.json")
VERSION = 1
# Six observations plus bias, four hidden units, five outputs.
COUNT = 7*4+5*5


def initial():
    # A neutral hidden layer with a small prior from single-joint trials.
    w = np.zeros(COUNT)
    w[-5:] = [.45,.45,.65,0.,0.]
    return w


class Runner:
    def __init__(self, weights):
        w = np.asarray(weights,dtype=float)
        if w.shape != (COUNT,) or not np.isfinite(w).all() or abs(w).max() > 5:
            raise ValueError("Invalid running policy")
        self.hidden = w[:28].reshape(7,4).copy()
        self.output = w[28:].reshape(5,5).copy()
        self.active = False

    @classmethod
    def load(cls, path=DEFAULT):
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        if data["version"] != VERSION:
            raise ValueError("Incompatible running policy")
        return cls(data["weights"])

    def prepare(self, s, d, command, chase):
        # Only take over on a fresh forward start. Keep ordinary gait control
        # for mixed inputs, turns, precision work and known stopping points.
        f, left, turn = command
        # Local forward and lateral axes projected on world up. The head's
        # pitch motor rotates around +Y and roll around -X in the SOMA rig.
        self.counter = .45*d.body("Head").xmat[6:8] if turn else None
        straight = not left and not turn and f in (0,1) and s.stop_point is None
        if not straight or (self.active and f and chase != self.chase):
            self.active = False
        if np.linalg.norm(s.velocity) < 1e-4:
            self.active = bool(straight and f and np.linalg.norm(d.qvel[:2]) < .2)
            self.chase = chase
        if not self.active:
            # A planted leg may still be supporting a lateral or rotational
            # correction when a new forward request arrives.
            if (f > 0 and s.velocity[0] < 2. and s.stop_point is None and
                    (abs(s.velocity[1]) > .02 or abs(s.velocity[2]) > .015 or left or turn)):
                s.acceleration = 1.7
            return
        phase = s.phase
        yaw = s.location[2]
        speed = (d.qvel[0]*cos(yaw)+d.qvel[1]*sin(yaw))/3.2
        demand = f*(s.max_forward if chase else s.patrol)/3.2
        pitch = d.body("Head").xmat[6]
        self.brace = .45*pitch if not f else 0.
        inputs = [[speed,demand,sign*cos(phase),sign*sin(phase),
                   d.body(side+"Foot").xmat[6],pitch,1.]
                  for sign, side in ((1,"Right"),(-1,"Left"))]
        hidden = np.tanh(inputs @ self.hidden)
        self.action = np.tanh(hidden @ self.output[:4]+self.output[4])
        up, down = self.action[:,3:].mean(axis=0)
        s.start_phase = .3
        s.acceleration = 3.03+.36*up if f else 3.7+.75*down
        if f and (not chase or s.velocity[0] < 2):
            s.acceleration -= .08

    def apply(self, s, u):
        if self.counter is not None:
            u[15] += self.counter[0]
            u[14] += self.counter[1]
        if not self.active:
            return
        # Positive hip and knee flexion axes mirror. Both ankle pitch axes
        # use the same sign. The window peaks just before heel strike.
        scale = max(0.,min(1.,s.velocity[0]/3.2))
        u[15] += self.brace
        for i, (sign,k) in enumerate(((1,36),(-1,44))):
            gate = max(0.,sign*cos(s.phase-3.42))**6*scale
            hip,knee,ankle = self.action[i,:3]*gate
            u[k] += sign*.8*hip
            u[k+3] += sign*.35*knee
            u[k+4] += .8*ankle
