import { handShape } from './gesture.mjs';

function gait(phase, cycle) {
  const angle = phase * Math.PI, swing = Math.cos(angle);
  if (!cycle) return [0.09 * swing, 0.046 * swing, -0.07 * swing, 0.04, 0.08, 0,
    0.29 * swing, 0.4 + 0.19 * swing, -0.29 * swing, 0.4 - 0.19 * swing,
    0.03 * Math.sin(angle), 0];
  const sample = phase * cycle.length / 2, start = Math.floor(sample);
  const first = cycle[start % cycle.length], second = cycle[(start + 1) % cycle.length];
  return first.map((value, index) => value + (second[index] - value) * (sample - start));
}

// A common reference for the kinematic gait and the muscle controller.
export function stridePose(body, state, mass, cycle) {
  const { stride, phase, scale } = state;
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
  const lean = 0.026 + gain * (motion[3] - 0.026) + 0.016 * speed / scale;
  const twist = (motion[2] - motion[0]) * gain + 0.12 * mass.wy;
  const pose = {
    lean, twist,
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
  return { pose, yaw: motion[0] * gain, roll: motion[1] * gain, walkPhase, blend };
}
