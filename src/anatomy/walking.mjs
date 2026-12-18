import { compose, rotate, transform } from '../geometry/frame.mjs';
import { handShape } from '../motion/gesture.mjs';
import { poseRig } from './pose.mjs';
import { buildSkin } from './skin.mjs';

export function fallSurface(rig, cycle) {
  let skin;
  return state => {
    skin ??= buildSkin(rig);
    return skin.deform(walkingFrames(rig, state, cycle)).positions;
  };
}

const up = [0, 1, 0], right = [1, 0, 0], forward = [0, 0, 1];
const difference = (first, second) => first.map((value, index) => value - second[index]);
const unit = vector => {
  const length = Math.hypot(...vector);
  return vector.map(value => value / length);
};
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
    0.29 * swing, 0.4 + 0.19 * swing, -0.29 * swing, 0.4 - 0.19 * swing];
  const sample = phase * cycle.length / 2, start = Math.floor(sample);
  const first = cycle[start % cycle.length], second = cycle[(start + 1) % cycle.length];
  return first.map((value, index) => value + (second[index] - value) * (sample - start));
}

export function walkingFrames(rig, state, cycle = null) {
  const { body } = rig, { feet, stride, scale, phase } = state;
  const mass = state.fall?.origin ?? state.mass;
  const motion = gait(phase, cycle);
  const speed = mass.vx * Math.sin(mass.yaw) + mass.vz * Math.cos(mass.yaw);
  const gain = stride * Math.min(1, Math.abs(speed) / scale + 0.13);
  const pelvisYaw = mass.yaw + motion[0] * gain;
  const orientation = compose(rotate(forward, mass.roll), compose(rotate(right, mass.pitch),
    compose(rotate(up, pelvisYaw), rotate(forward, motion[1] * gain))));
  const root = [mass.x - 0.032 * scale * Math.sin(mass.yaw), mass.y - 0.077 * scale, mass.z - 0.032 * scale * Math.cos(mass.yaw)];
  const thigh = Math.hypot(...difference(body.knee, body.hip)), shin = Math.hypot(...difference(body.ankle, body.knee));
  const legs = feet.map((foot, index) => {
    const angle = foot.pitch, advance = body.ankle[1] * Math.sin(angle) +
      (angle > 0 ? 0.193 : -0.07) * body.footM / 0.25 * (1 - Math.cos(angle));
    const ankle = [foot.x + advance * Math.sin(foot.yaw), foot.y + body.ankle[1] * Math.cos(angle),
      foot.z + advance * Math.cos(foot.yaw)];
    const socket = transform(orientation, [(index ? -1 : 1) * body.hip[0], 0, 0], 0);
    const squared = (ankle[0] - root[0] - socket[0]) ** 2 + (ankle[2] - root[2] - socket[2]) ** 2;
    const available = (thigh + shin - 0.002 * scale) ** 2 - squared;
    root[1] = Math.min(root[1], ankle[1] - socket[1] + Math.sqrt(Math.max(0.01 * scale ** 2, available)));
    return { ...foot, ankle };
  });
  const lean = 0.026 + gain * (motion[3] - 0.026) + 0.055 * speed / scale;
  const twist = (motion[2] - motion[0]) * gain + 0.12 * mass.wy;
  const pose = {
    root: place(orientation, [0, body.hip[1], 0], root), lean, twist,
    nod: 0.025 + motion[4] * gain - lean, look: (motion[5] - motion[2]) * gain + 0.16 * mass.wy,
  };
  for (const [index, side] of ['left', 'right'].entries()) {
    const signal = motion[6 + 2 * index];
    pose[side] = {
      reach: -0.06 + gain * (signal + 0.06), bend: 0.24 + 0.61 * gain * (motion[7 + 2 * index] - 0.24),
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
