import { stridePose } from './stride-pose.mjs';

// A low-pass periodic target. Preserve the cadence, fundamental and
// second harmonic without differentiating noisy capture samples per tick.
export function strideReference(model, task, cycle) {
  const { q, byName, body } = model;
  const running = task.gait === 'run';
  const speed = task.speed, omega = Math.PI / task.period;
  const mass = { vx: 0, vz: speed, yaw: 0, wy: 0 };
  const state = { stride: 1, pace: speed, scale: body.scale,
    running: running ? { blend: 1, feedback: { lean: 0 } } : null };
  const channels = [];
  function track(name, read) {
    const arm = name.includes(':');
    const delay = arm ? task.armDelay ?? 0 : 0, scale = arm ? task.swing ?? 1 : 1;
    for (const [j, joint] of byName[name].joints.entries()) {
      channels.push({ joint, delay, scale, value: pose => read(pose)[j], mean: 0, c: 0, s: 0, c2: 0, s2: 0 });
    }
  }
  track('chest', p => [p.lean + (task.leanBias ?? 0), p.sway + p.roll, (p.twist + p.yaw) * (task.twist ?? 1)]);
  track('head', p => [p.nod, p.tilt, p.look * (task.twist ?? 1)]);
  for (const side of ['left', 'right']) {
    track(side + ':humerus', p => [p[side].raise, -p[side].reach, p[side].yaw]);
    track(side + ':ulna', p => [-p[side].bend, p[side].turn]);
    track(side + ':hand', p => [-p[side].wrist, 0]);
  }
  const count = 32;
  for (let i = 0; i < count; i++) {
    state.phase = 2 * i / count;
    const { pose, yaw, roll } = stridePose(body, state, mass, cycle);
    pose.yaw = yaw;
    pose.roll = roll;
    for (const ch of channels) {
      const a = Math.PI * state.phase + ch.delay;
      const value = (ch.value(pose) - ch.joint.rest) / count;
      ch.mean += value;
      ch.c += 2 * value * Math.cos(a);
      ch.s += 2 * value * Math.sin(a);
      ch.c2 += 2 * value * Math.cos(2 * a);
      ch.s2 += 2 * value * Math.sin(2 * a);
    }
  }
  const velocity = new Float64Array(q.length), acceleration = new Float64Array(q.length);
  const [pitch, roll, yaw] = byName.chest.joints;
  const tracking = { apply, velocity, acceleration, override: null };
  function apply(target, t, last, mirrored, goal) {
    tracking.override = goal?.joint;
    const T = task.period;
    const start = (t + .45 * T) / (1.8 * T), end = (last * T - t) / (1.8 * T);
    const u = Math.max(0, Math.min(1, start, end));
    const rate = (start < end ? 1 : -1) / (1.8 * T);
    const gain = u ** 3 * (10 + u * (6 * u - 15));
    const dg = 30 * u ** 2 * (1 - u) ** 2 * rate;
    const ddg = 60 * u * (1 - u) * (1 - 2 * u) * rate ** 2;
    const stand = Math.max(0, Math.min(1, (t + .8) / .8, ((last + 1) * T + .55 - t) / .8));
    const ready = stand ** 3 * (10 + stand * (6 * stand - 15));
    const change = 30 * stand ** 2 * (1 - stand) ** 2 * (t < 0 ? 1 : -1) / .8;
    const secondRate = 60 * stand * (1 - stand) * (1 - 2 * stand) / .64;
    const a = omega * t + (mirrored ? 0 : Math.PI) + (task.phase ?? 0);
    const c = Math.cos(a), s = Math.sin(a), c2 = c * c - s * s, s2 = 2 * c * s;
    for (const ch of channels) {
      const i = ch.joint.index;
      if (goal?.joint === ch.joint) {
        velocity[i] = acceleration[i] = 0;
        continue;
      }
      const m = ch.scale;
      const first = m * (ch.c * c + ch.s * s), second = m * (ch.c2 * c2 + ch.s2 * s2);
      const position = first + second;
      const v = m * omega * (ch.s * c - ch.c * s + 2 * (ch.s2 * c2 - ch.c2 * s2));
      target[i] += gain * position + ready * ch.mean;
      velocity[i] = gain * v + dg * position + change * ch.mean;
      acceleration[i] = -gain * omega ** 2 * (first + 4 * second) + 2 * dg * v + ddg * position + secondRate * ch.mean;
    }
    const r = model.rotation, v = model.v;
    if (tracking.override !== yaw) {
      target[yaw.index] -= task.yawCompensation * Math.atan2(r[2], r[10]);
      velocity[yaw.index] -= task.yawCompensation * v[4];
    }
    if (tracking.override !== roll) {
      target[roll.index] -= r[4];
      velocity[roll.index] -= v[5];
    }
    if (tracking.override !== pitch) {
      target[pitch.index] -= r[9];
      velocity[pitch.index] -= v[3];
    }
  }
  return tracking;
}
