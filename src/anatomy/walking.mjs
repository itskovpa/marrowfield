import { compose, rotate, transform } from '../geometry/frame.mjs';
import { stridePose } from '../motion/stride-pose.mjs';
import { poseRig } from './pose.mjs';
import { buildSkin } from './skin.mjs';
import { fallResponse } from '../motion/brace.mjs';
import { footPivot } from '../physics/support.mjs';
import { bodyCenter } from '../physics/flight.mjs';

export function fallSurface(rig, cycle) {
  let skin;
  return state => {
    skin ??= buildSkin(rig);
    return fallResponse(rig, state, walkingFrames(rig, state, cycle), skin);
  };
}

const up = [0, 1, 0], right = [1, 0, 0], forward = [0, 0, 1];
const difference = (first, second) => first.map((value, index) => value - second[index]);
const unit = vector => {
  const length = Math.hypot(...vector);
  return vector.map(value => value / length);
};
function softMinimum(a, b, width) {
  if (!width) return Math.min(a, b);
  const overlap = Math.max(0, width - Math.abs(a - b));
  return Math.min(a, b) - overlap * overlap / (4 * width);
}
const cross = (first, second) => [
  first[1] * second[2] - first[2] * second[1],
  first[2] * second[0] - first[0] * second[2],
  first[0] * second[1] - first[1] * second[0],
];

function place(frame, local, world) {
  const mapped = transform(frame, local, 0);
  for (let axis = 0; axis < 3; axis++) frame[axis * 4 + 3] = world[axis] - mapped[axis];
  return frame;
}

function segment(start, end, from, to, lateral, sign) {
  const down = unit(difference(to, from)), front = cross(down, lateral);
  const rest = unit(difference(end, start));
  const frame = new Float64Array(12);
  for (let axis = 0; axis < 3; axis++) {
    frame[4 * axis] = rest[0] * down[axis] - sign * rest[1] * lateral[axis];
    frame[4 * axis + 1] = rest[1] * down[axis] + sign * rest[0] * lateral[axis];
    frame[4 * axis + 2] = front[axis];
  }
  return place(frame, start, from);
}

function leg(body, frames, foot, index, thigh, shin) {
  const key = index ? 'right:' : 'left:', sign = index ? -1 : 1;
  const hip = transform(frames[key + 'pelvis'], body.hip);
  const axis = unit(difference(foot.ankle, hip));
  const ahead = [Math.sin(foot.yaw), 0, Math.cos(foot.yaw)];
  const lateral = unit(cross(ahead, axis)), pole = cross(axis, lateral);
  const distance = Math.hypot(...difference(foot.ankle, hip));
  const along = (thigh ** 2 - shin ** 2 + distance ** 2) / (2 * distance);
  const bend = Math.sqrt(Math.max(0, thigh ** 2 - along ** 2));
  const knee = hip.map((value, axisIndex) => value + along * axis[axisIndex] + bend * pole[axisIndex]);
  const upper = segment(body.hip, body.knee, hip, knee, lateral, sign);
  frames[key + 'thigh'] = upper;
  frames[key + 'shin'] = segment(body.knee, body.ankle, knee, foot.ankle, lateral, sign);
  frames[key + 'patella'] = compose(rotate(lateral, Math.atan2(bend, distance * 0.5), knee), upper);
  const sole = compose(rotate(up, foot.yaw), rotate(right, foot.pitch));
  for (const row of [0, 4, 8]) sole[row] *= sign;
  frames[key + 'foot'] = place(sole, body.ankle, foot.ankle);
}

export function walkingFrames(rig, state, cycle = null) {
  if (state.segmentFrames) return state.segmentFrames;
  if (state.actionFrames) return state.actionFrames();
  if (state.fall?.response) {
    const rotation = state.fall.frame(), frames = {};
    for (const [name, frame] of Object.entries(state.fall.response.frames)) frames[name] = compose(rotation, frame);
    return frames;
  }
  const { body } = rig, { feet, stride, scale } = state;
  const mass = state.fall?.origin ?? state.mass;
  const { pose, yaw, roll, walkPhase, blend } = stridePose(body, state, mass, cycle);
  const run = state.running;
  const mix = (a, b) => a + (b - a) * blend;
  const pelvisYaw = mass.yaw + yaw;
  const orientation = compose(rotate(forward, mass.roll), compose(rotate(right, mass.pitch),
    compose(rotate(up, pelvisYaw), rotate(forward, roll))));
  const root = [mass.x - 0.032 * scale * Math.sin(mass.yaw), mass.y - 0.077 * scale, mass.z - 0.032 * scale * Math.cos(mass.yaw)];
  // Begin loading the knee before heel strike. Otherwise the hard leg reach
  // limit switches sides in a single frame and kicks the pelvis upward.
  const loading = Math.max(0, Math.min(1, (state.pace - 0.55) / 0.85));
  const compression = .052 * loading * ((1 + Math.cos(walkPhase * 2 * Math.PI)) / 2) ** 1.5;
  root[1] -= stride * scale * mix(compression, .024);
  const thigh = Math.hypot(...difference(body.knee, body.hip)), shin = Math.hypot(...difference(body.ankle, body.knee));
  const legs = feet.map((foot, index) => {
    const angle = foot.pitch, advance = body.ankle[1] * Math.sin(angle) +
      footPivot(body, angle) * (1 - Math.cos(angle));
    const ankle = [foot.x + advance * Math.sin(foot.yaw), foot.y + body.ankle[1] * Math.cos(angle),
      foot.z + advance * Math.cos(foot.yaw)];
    const socket = transform(orientation, [(index ? -1 : 1) * body.hip[0], 0, 0], 0);
    const squared = (ankle[0] - root[0] - socket[0]) ** 2 + (ankle[2] - root[2] - socket[2]) ** 2;
    const available = (thigh + shin - 0.002 * scale) ** 2 - squared;
    const ceiling = ankle[1] - socket[1] + Math.sqrt(Math.max(0.01 * scale ** 2, available));
    root[1] = softMinimum(root[1], ceiling, mix(.014, .05) * scale * stride);
    return { ...foot, ankle };
  });
  pose.root = place(orientation, [0, body.hip[1], 0], root);
  const joints = state.control?.joints;
  const drives = state.drives ?? joints?.drives;
  let reference;
  if (drives?.size && !state.drives) {
    const nominal = poseRig(rig, pose);
    for (const [index, foot] of legs.entries()) leg(body, nominal, foot, index, thigh, shin);
    reference = bodyCenter(body, nominal);
  }
  if (drives?.size) joints.poseTargets(pose, legs, pose.root, state.adaptive, drives);
  const frames = poseRig(rig, pose);
  for (const [index, foot] of legs.entries()) leg(body, frames, foot, index, thigh, shin);
  if (state.control && !state.drives) state.control.balance.measure(reference && bodyCenter(body, frames), reference);
  if (state.momentum && stride > 0 && !state.fall) {
    // Keep both ankle targets fixed as the torso compensates for limb
    // movement. Only the two leg chains need rebuilding in this solve.
    const anchors = new Set(Object.values(frames));
    const shifts = [0, 0, 0];
    const center = bodyCenter(body, frames);
    const desired = [mass.x, mass.y, mass.z].map((x, i) => center[i] + stride * (x - center[i]));
    if (reference) {
      // Leave the shape-induced shift visible during support. Taper it
      // before release so internal movements cannot propel a flight.
      const weight = run ? run.stanceWeight ?? 0 : stride;
      desired[0] += weight * (center[0] - reference[0]);
      desired[2] += weight * (center[2] - reference[2]);
    }
    const reach2 = (thigh + shin - .001 * scale) ** 2;
    for (let iteration = 0; iteration < 6; iteration++) {
      const current = iteration ? bodyCenter(body, frames) : center;
      for (let j = 0; j < 3; j++) shifts[j] = (desired[j] - current[j]) / .835;
      for (const [i, side] of ['left:', 'right:'].entries()) {
        const hip = transform(frames[side + 'pelvis'], body.hip), ankle = legs[i].ankle;
        const horizontal = (hip[0] + shifts[0] - ankle[0]) ** 2 + (hip[2] + shifts[2] - ankle[2]) ** 2;
        shifts[1] = Math.min(shifts[1], ankle[1] + Math.sqrt(Math.max(0, reach2 - horizontal)) - hip[1]);
      }
      if (Math.hypot(...shifts) < 1e-8) break;
      for (const frame of anchors) {
        frame[3] += shifts[0];
        frame[7] += shifts[1];
        frame[11] += shifts[2];
      }
      for (const [index, foot] of legs.entries()) leg(body, frames, foot, index, thigh, shin);
    }
    if (run?.airborne) {
      const actual = bodyCenter(body, frames);
      for (const frame of new Set(Object.values(frames))) {
        for (let j = 0; j < 3; j++) frame[4 * j + 3] += desired[j] - actual[j];
      }
    }
  }
  if (state.fall) {
    const rotation = state.fall.frame();
    for (const name of Object.keys(frames)) frames[name] = compose(rotation, frames[name]);
  }
  return frames;
}
