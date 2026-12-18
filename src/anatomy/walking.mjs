import { compose, rotate, transform } from '../geometry/frame.mjs';
import { handShape } from '../motion/gesture.mjs';
import { poseRig } from './pose.mjs';
import { buildSkin } from './skin.mjs';
import { fallResponse } from '../motion/brace.mjs';
import { footPivot } from '../physics/support.mjs';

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

function gait(phase, cycle) {
  const angle = phase * Math.PI, swing = Math.cos(angle);
  if (!cycle) return [0.09 * swing, 0.046 * swing, -0.07 * swing, 0.04, 0.08, 0,
    0.29 * swing, 0.4 + 0.19 * swing, -0.29 * swing, 0.4 - 0.19 * swing,
    0.03 * Math.sin(angle), 0];
  const sample = phase * cycle.length / 2, start = Math.floor(sample);
  const first = cycle[start % cycle.length], second = cycle[(start + 1) % cycle.length];
  return first.map((value, index) => value + (second[index] - value) * (sample - start));
}

export function walkingFrames(rig, state, cycle = null) {
  if (state.actionFrames) return state.actionFrames();
  if (state.fall?.response) {
    const rotation = state.fall.frame(), frames = {};
    for (const [name, frame] of Object.entries(state.fall.response.frames)) frames[name] = compose(rotation, frame);
    return frames;
  }
  const { body } = rig, { feet, stride, scale, phase } = state;
  const mass = state.fall?.origin ?? state.mass;
  const motion = gait(phase, cycle);
  const speed = mass.vx * Math.sin(mass.yaw) + mass.vz * Math.cos(mass.yaw);
  const gain = stride * Math.min(1, state.pace + 0.13);
  const pelvisYaw = mass.yaw + motion[0] * gain;
  const orientation = compose(rotate(forward, mass.roll), compose(rotate(right, mass.pitch),
    compose(rotate(up, pelvisYaw), rotate(forward, motion[1] * gain))));
  const root = [mass.x - 0.032 * scale * Math.sin(mass.yaw), mass.y - 0.077 * scale, mass.z - 0.032 * scale * Math.cos(mass.yaw)];
  // Begin loading the knee before heel strike. Otherwise the hard leg reach
  // limit switches sides in a single frame and kicks the pelvis upward.
  const loading = Math.max(0, Math.min(1, (state.pace - 0.55) / 0.85));
  root[1] -= stride * scale * 0.052 * loading * ((1 + Math.cos(phase * 2 * Math.PI)) / 2) ** 1.5;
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
    root[1] = softMinimum(root[1], ceiling, 0.014 * scale * stride);
    return { ...foot, ankle };
  });
  const lean = 0.026 + gain * (motion[3] - 0.026) + 0.016 * speed / scale;
  const twist = (motion[2] - motion[0]) * gain + 0.12 * mass.wy;
  const pose = {
    root: place(orientation, [0, body.hip[1], 0], root), lean, twist,
    sway: ((motion[10] ?? 0) - motion[1]) * gain,
    tilt: ((motion[11] ?? 0) - (motion[10] ?? 0)) * gain,
    nod: 0.025 + motion[4] * gain - lean, look: (motion[5] - motion[2]) * gain + 0.16 * mass.wy,
  };
  // Wrists pass one another earlier in a slow step. Sample ahead without
  // changing foot contact timing or driving the arms from instantaneous speed.
  const slow = Math.max(0, Math.min(1, (1.1 - state.pace) / 0.22));
  const armMotion = gait(phase + 0.09 + 0.2 * slow, cycle);
  const swing = gain * (1 - 0.5 * slow);
  for (const [index, side] of ['left', 'right'].entries()) {
    const signal = armMotion[6 + 2 * index];
    const bend = 0.24 + 0.78 * swing * (armMotion[7 + 2 * index] - 0.24);
    // Project the recorded shoulder-to-wrist vector onto the sagittal plane.
    // Remove the forearm's contribution before rotating the upper arm.
    const wrist = armMotion[12 + index];
    const reach = wrist == null ? signal : wrist + lean -
      Math.atan2(body.forearmM * Math.sin(bend), body.shoulder[1] - body.elbow[1] + body.forearmM * Math.cos(bend));
    pose[side] = {
      reach: -0.06 + swing * (reach + 0.06), bend,
      raise: 0.02 + 0.06 * gain + Math.min(0.6, Math.abs(mass.vx * Math.cos(mass.yaw) - mass.vz * Math.sin(mass.yaw)) * 0.7),
      turn: 1.18 + 0.18 * gain * signal, wrist: -0.08 * gain * signal, ...handShape(0.24 + 0.07 * gain * signal),
    };
  }
  const frames = poseRig(rig, pose);
  for (const [index, foot] of legs.entries()) leg(body, frames, foot, index, thigh, shin);
  if (state.fall) {
    const rotation = state.fall.frame();
    for (const name of Object.keys(frames)) frames[name] = compose(rotation, frames[name]);
  }
  return frames;
}
