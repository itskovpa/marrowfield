"""Reusable arm reaches on a scratch SOMA skeleton. SI, +Z up."""
import xml.etree.ElementTree as ET
import mujoco as mj
import numpy as np


def vec(x):
    return " ".join(map(str, x))


def smooth(t, start, end):
    u = min(1., max(0.,(t-start)/(end-start)))
    return u**3*(10+u*(6*u-15))


def anatomical_wrist(q):
    """Right forearm turn, wrist flexion and deviation, radians.

    Factor SOMA's Rx(-a) Ry(b) Rz(c) and the fixed Ry(pi/2) palm mount
    into the authored hand order Ry(turn) Rz(flexion) Rx(-deviation).
    """
    from math import atan2, asin, cos, sin
    a, b, c = q[-3:]
    return (atan2(cos(a)*cos(b), -sin(b)), asin(-sin(a)*cos(b)),
            c-atan2(sin(a)*sin(b), cos(a)))


def admissible(q):
    turn, flex, deviation = np.degrees(anatomical_wrist(q))
    return 0 <= turn <= 125 and -45 <= flex <= 50 and -30 <= deviation <= 20


class Reach:
    side = "Right"

    def valid(self, q):
        return admissible(q)

    # Right-hand motor targets in radians for a 52 mm opposed grip.
    open = np.array([1.05, .455, .56, -.07, -.12, 0, .22, .35, .15, 0, .22, .35, .15,
                     .035, 0, .22, .35, .15, .06, 0, .22, .35, .15])
    closed = np.array([.96, .435, .56, .21, .28, 0, .435, .65, .325, 0, .435, .65, .325,
                       .045, 0, .47, .645, .335, .09, 0, .535, .675, .35])

    def grip_center(self):
        return self.palm @ [.046, -.098, .009] + [0, 0, -.024]

    neck_clearance = .0035
    arm = slice(16, 26)
    fingers = slice(75, 98)

    @staticmethod
    def mount(world, side="Right"):
        # Neutral pronation. In SOMA's T pose the right fingers extend along
        # -Y, the thumb points forward and the palm faces down. Mount only the
        # hand geometry and its digit chains. All tracker hinges stay intact.
        wrist = world.find(f".//body[@name='{side}Hand']")
        palm = ET.SubElement(wrist, "body", name=side+"Palm", euler="0 90 0")
        for child in list(wrist):
            if child is not palm and child.tag in ("geom", "body"):
                wrist.remove(child)
                palm.append(child)
        palm.find("geom").set("mass", "0")

    def orient(self, yaw):
        a, b = np.radians([-72, yaw])
        self.palm = np.array([[np.cos(b), -np.sin(b), 0.], [np.sin(b), np.cos(b), 0.], [0, 0, 1.]]) @ np.array(
            [[0., -1., 0.], [np.cos(a), 0., -np.sin(a)], [np.sin(a), 0., np.cos(a)]])

    def setup(self, t):
        m = t.model
        self.hand = m.body(self.side+"Palm").id
        self.scratch = mj.MjData(m)
        self.jac = np.zeros((6, m.nv))
        self.neck = m.geom("Neck1").id
        self.shoulder = m.geom(self.side+"Shoulder").id
        self.closest = np.empty(6)
        self.point_jac = np.empty((3, m.nv))
        self.damping = .0003*np.eye(7)
        self.qa = t.qidx[self.arm]
        self.va = t.vidx[self.arm]
        self.bounds = m.jnt_range[t.joints[self.arm]]
        self.rest = np.radians([12, -5, 19, -8, 12, -19, 74, 0, 15, 0])
        self.kp = np.array([380, 380, 380, 440, 440, 440, 320, 100, 100, 100])
        m.actuator_gainprm[self.arm, 0] = self.kp
        m.actuator_biasprm[self.arm, 1] = -self.kp
        m.actuator_biasprm[self.arm, 2] = -np.array([10, 14, 12, 16, 20, 20, 12, 2, 2, 2])

    def ik(self, t, goal, seed, iterations):
        s, m = self.scratch, t.model
        s.qpos[:] = t.data.qpos
        q = seed.copy()
        for iteration in range(iterations):
            s.qpos[self.qa] = q
            mj.mj_kinematics(m, s)
            mj.mj_comPos(m, s)
            r = s.xmat[self.hand].reshape(3, 3)
            err = np.r_[goal-s.xpos[self.hand], .5*np.cross(r.T, self.palm.T).sum(axis=0)]
            mj.mj_jacBody(m, s, self.jac[:3], self.jac[3:], self.hand)
            jac = self.jac[:, self.va]
            jac[3:] *= .17
            err[3:] *= .17
            # Restore a relaxed posture only in directions redundant for
            # this palm target. Do not solve the six wrist errors in isolation.
            bias = .06*(self.rest-q)
            # Add the distance gradient only when the clavicle approaches
            # the neck. These two shapes are rigidly attached to their bones.
            for g in ((self.neck, self.shoulder) if not iteration else (self.shoulder,)):
                mj.mj_local2Global(s, s.geom_xpos[g], s.geom_xmat[g], m.geom_pos[g],
                                   m.geom_quat[g], m.geom_bodyid[g], 0)
            gap = mj.mj_geomDistance(m, s, self.neck, self.shoulder, .01, self.closest)
            if gap < self.neck_clearance and abs(gap) > 1e-10:
                a, b = self.closest[:3], self.closest[3:]
                mj.mj_jac(m, s, self.point_jac, None, b, m.geom_bodyid[self.shoulder])
                normal = (b-a)/gap
                jac = np.vstack((jac, 4*normal @ self.point_jac[:, self.va]))
                err = np.append(err, 4*(self.neck_clearance-gap))
            n = len(err)
            dq = bias + jac.T @ np.linalg.solve(jac@jac.T+self.damping[:n,:n], err-jac@bias)
            q = np.clip(q+np.clip(dq, -.19, .19), self.bounds[:, 0]+.035, self.bounds[:, 1]-.035)
        return q


class LeftReach(Reach):
    side = "Left"
    arm = slice(26,36)
    fingers = slice(52,75)
    # Mirror axial vectors in the sagittal plane, then account for the
    # opposing Y axes of the two shoulder mounts in SOMA.
    signs = np.array([-1,-1,-1,-1,-1,-1,-1,-1,1,-1])
    reflect = np.diag([1.,-1.,1.])

    def setup(self,t):
        super().setup(t)
        self.rest *= self.signs

    def orient(self,yaw):
        super().orient(yaw)
        self.palm = self.reflect @ self.palm @ self.reflect

    def grip_center(self):
        return self.palm @ [.046,.098,.009]+[0,0,-.024]

    def valid(self,q):
        return admissible(q*self.signs)
