import { blend, dualQuaternion } from '../geometry/binding.mjs';
import { compose, rotate, transform } from '../geometry/frame.mjs';
import { poseCarpus, poseDigits } from './digits.mjs';
import { poseGirdle } from './girdle.mjs';
import { spinePivot } from './spine.mjs';
import { handShape } from '../motion/gesture.mjs';

const sides = ['left:', 'right:'];
const spine = ['L5', 'L4', 'L3', 'L2', 'L1', 'C7', 'C6', 'C5', 'C4', 'C3', 'C2', 'C1'];
const limbs = ['thigh', 'shin', 'foot', 'humerus', 'ulna', 'radius', 'hand'];
const channels = ['pelvis', ...spine, ...sides.flatMap(key => limbs.map(name => key + name))];
const mirror = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const zero = [0, 0, 0];

function anchor(frame, local, world) {
  const offset = transform(frame, local, 0);
  for (let i = 0; i < 3; i++) frame[4 * i + 3] = world[i] - offset[i];
  return frame;
}

// World rotations and a single translation. Strip the right-side reflection
// before quaternion conversion, then rebuild joint positions from rig lengths.
export function posture(body, frames, curl = 0.18) {
  const row = [...transform(frames.pelvis, [0, body.hip[1], 0]), curl];
  const q = new Float64Array(8);
  for (const key of channels) {
    dualQuaternion(key.startsWith('right:') ? compose(frames[key], mirror) : frames[key], q);
    row.push(q[0], q[1], q[2], q[3]);
  }
  return row;
}

export function interpolatePose(first, second, t) {
  const result = first.map((value, i) => value + t * (second[i] - value));
  for (let i = 4; i < first.length; i += 4) {
    let dot = 0;
    for (let j = i; j < i + 4; j++) dot += first[j] * second[j];
    if (dot < 0) for (let j = i; j < i + 4; j++) result[j] -= 2 * t * second[j];
    const length = Math.hypot(result[i], result[i + 1], result[i + 2], result[i + 3]);
    for (let j = i; j < i + 4; j++) result[j] /= length;
  }
  return result;
}

export function reconstruct(rig, row) {
  const { body } = rig, { shoulder, elbow, hip, knee, ankle } = body;
  const frames = {}, q = new Float64Array(8), scratch = new Float64Array(8);
  let index = 4;
  for (const name of channels) {
    const frame = new Float64Array(12);
    for (let j = 0; j < 4; j++) q[j] = row[index++];
    blend(q, q, 0, scratch, frame);
    frames[name] = name.startsWith('right:') ? compose(frame, mirror) : frame;
  }
  let parent = anchor(frames.pelvis, [0, hip[1], 0], row);
  for (const name of spine) {
    const pivot = spinePivot(name[0], Number(name[1]), body.scale / 1000);
    parent = anchor(frames[name], pivot, transform(parent, pivot));
  }
  frames.chest = frames.L1;
  frames.neck = frames.C5;
  frames.head = frames.jaw = frames.C1;
  const upper = shoulder.map((v, i) => v - elbow[i]), wrist = [0, -body.forearmM, 0];
  for (const key of sides) {
    for (const name of ['pelvis', 'chest', 'head']) {
      frames[key + name] = key === 'left:' ? frames[name] : compose(frames[name], mirror);
    }
    const thigh = anchor(frames[key + 'thigh'], hip, transform(frames[key + 'pelvis'], hip));
    const shin = anchor(frames[key + 'shin'], knee, transform(thigh, knee));
    anchor(frames[key + 'foot'], ankle, transform(shin, ankle));
    frames[key + 'patella'] = thigh;
    const arm = frames[key + 'humerus'];
    poseGirdle(frames, key, body, arm);
    frames[key + 'hinge'] = anchor(arm, upper, transform(frames[key + 'girdle'], shoulder));
    for (const name of ['ulna', 'radius']) anchor(frames[key + name], zero, transform(arm, zero));
    anchor(frames[key + 'hand'], wrist, transform(frames[key + 'radius'], wrist));
    poseCarpus(frames, key, wrist);
    poseDigits(rig.digits, frames, key, handShape(row[3]));
  }
  return frames;
}

export function alignPose(body, frames, origin, target, yaw, reflect = false) {
  const turn = rotate([0, 1, 0], yaw);
  const base = reflect ? compose(turn, mirror) : turn;
  anchor(base, origin, target);
  const result = {};
  for (const key of channels) {
    let name = key;
    if (reflect && key.includes(':')) name = (key.startsWith('left:') ? 'right:' : 'left:') + key.split(':')[1];
    const frame = compose(base, frames[name]);
    result[key] = reflect && !key.includes(':') ? compose(frame, mirror) : frame;
  }
  return posture(body, result);
}
