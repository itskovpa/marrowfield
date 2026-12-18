import { compose, rotate, transform } from '../geometry/frame.mjs';
import { handShape } from '../motion/gesture.mjs';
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
  if (state.segmentFrames) return state.segmentFrames;
  if (state.actionFrames) return state.actionFrames();
  if (state.fall?.response) {
    const rotation = state.fall.frame(), frames = {};
    for (const [name, frame] of Object.entries(state.fall.response.frames)) frames[name] = compose(rotation, frame);
    return frames;
  }
  const { body } = rig, { feet, stride, scale, phase } = state;
  const mass = state.fall?.origin ?? state.mass;
  const run = state.running;
  const blend = run?.blend ?? 0;
  const walkPhase = run ? run.entryPhase : phase;
  const mix = (a, b) => a + (b - a) * blend;
  const motion = blend === 1 ? [] : gait(walkPhase, cycle);
  // CMU 02_03: elbows stay flexed, trunk leans forward and head pitch
  // changes little while the pelvis and shoulders counter-rotate.
  const swingAngle = run ? Math.cos(Math.PI * (phase - .07)) : 0;
  if (run) {
    const trunk = [.12 * swingAngle, .045 * swingAngle, -.16 * swingAngle, .17, -.03, .012 * swingAngle];
    for (let i = 0; i < trunk.length; i++) motion[i] = mix(motion[i] ?? 0, trunk[i]);
    motion[10] = mix(motion[10] ?? 0, .055 * swingAngle);
    motion[11] = mix(motion[11] ?? 0, .02 * swingAngle);
  }
  const speed = mass.vx * Math.sin(mass.yaw) + mass.vz * Math.cos(mass.yaw);
  const gain = stride * Math.min(1, state.pace + 0.13);
  const pelvisYaw = mass.yaw + motion[0] * gain;
  const orientation = compose(rotate(forward, mass.roll), compose(rotate(right, mass.pitch),
    compose(rotate(up, pelvisYaw), rotate(forward, motion[1] * gain))));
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
  const lean = 0.026 + gain * (motion[3] - 0.026) + 0.016 * speed / scale;
  const twist = (motion[2] - motion[0]) * gain + 0.12 * mass.wy;
  const pose = {
    root: place(orientation, [0, body.hip[1], 0], root), lean, twist,
    sway: ((motion[10] ?? 0) - motion[1]) * gain + (run?.feedback.lean ?? 0) * stride,
    tilt: ((motion[11] ?? 0) - (motion[10] ?? 0)) * gain,
    nod: 0.025 + motion[4] * gain - lean, look: (motion[5] - motion[2]) * gain + 0.16 * mass.wy,
  };
  // Wrists pass one another earlier in a slow step. Sample ahead without
  // changing foot contact timing or driving the arms from instantaneous speed.
  const slow = Math.max(0, Math.min(1, (1.1 - state.pace) / 0.22));
  const armMotion = blend === 1 ? null : gait(walkPhase + 0.09 + 0.2 * slow, cycle);
  const swing = gain * (1 - 0.5 * slow);
  for (const [index, side] of ['left', 'right'].entries()) {
    const signal = armMotion?.[6 + 2 * index] ?? 0;
    const bend = 0.24 + 0.78 * swing * ((armMotion?.[7 + 2 * index] ?? .24) - 0.24);
    // Project the recorded shoulder-to-wrist vector onto the sagittal plane.
    // Remove the forearm's contribution before rotating the upper arm.
    const wrist = armMotion?.[12 + index];
    const reach = wrist == null ? signal : wrist + lean -
      Math.atan2(body.forearmM * Math.sin(bend), body.shoulder[1] - body.elbow[1] + body.forearmM * Math.cos(bend));
    const raise = .02 + .06 * gain + Math.min(.6, Math.abs(mass.vx * Math.cos(mass.yaw) - mass.vz * Math.sin(mass.yaw)) * .7);
    const counter = (index ? -1 : 1) * swingAngle;
    const drive = stride * Math.min(1, .34 + speed / (3.4 * scale)), lift = run?.lift ?? 0;
    pose[side] = {
      reach: -.06 + mix(swing * (reach + .06), drive * (-.29 + .55 * counter + .28 * lift)),
      bend: mix(bend, .24 + drive * (1.39 + .25 * counter)),
      raise: mix(raise, .02 + drive * (.115 + .12 * lift)), yaw: -.19 * blend * drive,
      turn: 1.18 + mix(.18 * gain * signal, drive * (-.06 + .15 * counter)),
      wrist: mix(-.08 * gain * signal, -.09 * drive), ...handShape(.24 + mix(.07 * gain * signal, .18 * drive)),
    };
  }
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
