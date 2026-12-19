import { identity, compose, rotate } from '../geometry/frame.mjs';
import { poseArm } from './arm.mjs';
import { poseCarpus, poseDigits } from './digits.mjs';
import { poseGirdle } from './girdle.mjs';
import { skullForwardMm, spinePivot } from './spine.mjs';

const across = [1, 0, 0], vertical = [0, 1, 0], forward = [0, 0, 1];
const mirror = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export const reducedPose = Symbol('reducedPose');

export function contractionPose({ chains }, frame) {
  const pose = { reduced: true, left: {}, right: {} };
  for (const chain of chains) (chain.side ? pose[chain.side] : pose)[chain.key] = chain.angle[frame];
  return pose;
}

export function axialPivots(scale) {
  return { lean: [0, 1.097 * scale, -0.008 * scale], nod: [0, 1.529 * scale, -0.016 * scale] };
}

function joint(parent, pivot, pitch = 0, yaw = 0, roll = 0) {
  let result = parent;
  if (yaw) result = compose(result, rotate(vertical, yaw, pivot));
  if (roll) result = compose(result, rotate(forward, roll, pivot));
  if (pitch) result = compose(result, rotate(across, pitch, pivot));
  return result;
}

export function poseRig({ body, arm, digits }, pose = {}) {
  const { lean = 0, twist = 0, sway = 0, nod = 0, look = 0, tilt = 0, jaw = 0, root = identity } = pose;
  const unit = body.scale / 1000;
  const frames = { pelvis: root };
  let spine = root;
  const reduced = pose.reduced && axialPivots(body.scale);
  if (reduced) frames[reducedPose] = true;
  for (let index = 5; index >= 1; index--) {
    const pivot = spinePivot('L', index, unit);
    if (!reduced) spine = joint(spine, pivot, lean / 5, twist / 5, sway / 5);
    else if (index === 3) spine = joint(spine, reduced.lean, lean);
    frames[`L${index}`] = spine;
  }
  frames.chest = spine;
  for (let index = 7; index >= 1; index--) {
    const pivot = spinePivot('C', index, unit);
    if (!reduced) spine = joint(spine, pivot, nod / 7, look / 7, tilt / 7);
    else if (index === 4) spine = joint(spine, reduced.nod, nod);
    frames[`C${index}`] = spine;
  }
  frames.neck = frames.C5;
  frames.head = spine;
  frames.jaw = joint(spine, [0, 1611 * unit, (5 + skullForwardMm) * unit], jaw);
  for (const side of ['left', 'right']) {
    const { raise = 0, reach = 0, bend = 0, turn = 0, yaw = 0, wrist = 0, hip = 0, spread = 0,
      deviation = 0, knee = 0, ankle = 0 } = pose[side] ?? {};
    const local = side === 'left' ? identity : mirror;
    for (const name of ['head', 'chest', 'pelvis']) frames[`${side}:${name}`] = compose(frames[name], local);
    const chest = frames[`${side}:chest`];
    const shoulder = joint(chest, body.shoulder, -reach, 0, raise);
    poseGirdle(frames, side + ':', body, !reduced && shoulder !== chest ? shoulder : null);
    const girdle = frames[`${side}:girdle`];
    if (girdle !== chest) {
      for (let row = 0; row < 12; row += 4) {
        shoulder[row + 3] += girdle[row + 3] - chest[row + 3];
        for (let axis = 0; axis < 3; axis++) shoulder[row + 3] += (girdle[row + axis] - chest[row + axis]) * body.shoulder[axis];
      }
    }
    const limb = poseArm(arm, 'left', bend, turn, yaw);
    for (const name of ['humerus', 'hinge', 'ulna', 'radius']) frames[`${side}:${name}`] = compose(shoulder, limb[name]);
    const pivot = [0, -body.forearmM, 0];
    frames[`${side}:hand`] = joint(frames[`${side}:radius`], pivot, -wrist, 0, deviation);
    poseCarpus(frames, side + ':', pivot, reduced);
    poseDigits(digits, frames, side + ':', pose[side]);
    const thigh = joint(frames[`${side}:pelvis`], body.hip, -hip, 0, spread);
    const shin = joint(thigh, body.knee, knee);
    const glide = pose.hingeKnees ? 0 : 16 * unit * Math.max(0, (knee * 180 / Math.PI - 55) / 80) ** 2;
    if (glide) {
      for (const index of [3, 7, 11]) shin[index] += shin[index - 1] * glide;
    }
    frames[`${side}:thigh`] = thigh;
    frames[`${side}:patella`] = joint(thigh, body.knee, knee * 0.5);
    frames[`${side}:shin`] = shin;
    frames[`${side}:foot`] = joint(shin, body.ankle, -ankle);
    frames[`${side}:toes`] = frames[`${side}:foot`];
  }
  return frames;
}
