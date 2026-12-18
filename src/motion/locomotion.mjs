import { bounded, centroid } from '../physics/centroid.mjs';
import { tumble } from '../physics/tumble.mjs';

const smooth = phase => phase * phase * (3 - 2 * phase);
const mix = (start, end, amount) => start + (end - start) * amount;
const side = index => index === 0 ? 1 : -1;
const copy = foot => ({ x: foot.x, z: foot.z, yaw: foot.yaw });

function offset(origin, across, forward, yaw = origin.yaw) {
  const sine = Math.sin(yaw), cosine = Math.cos(yaw);
  return { x: origin.x + cosine * across + sine * forward, z: origin.z - sine * across + cosine * forward, yaw };
}

function midpoint(left, right) {
  return { x: (left.x + right.x) / 2, z: (left.z + right.z) / 2, yaw: (left.yaw + right.yaw) / 2 };
}

export function locomotion(body, hz = 240, fallSurface = null) {
  const dynamics = centroid(body), { support, mass, height, kg, tiltInertia } = dynamics;
  const dt = 1 / hz, scale = body.scale, half = 0.094 * scale, lead = 0.032 * scale;
  const feet = [{}, {}], queue = [], command = {};
  const state = { dynamics, feet, dt, scale, mass, support, gravity: 9.81, friction: 0.85,
    forward: 0, lateral: 0, turn: 0, active: true, recover: true };
  const center = () => midpoint(feet[0], feet[1]);
  const sole = foot => offset(foot, 0, lead);
  let next, wait, elapsed, phase, pivot, requested, settling, correction;
  function reset() {
    dynamics.reset();
    for (const [index, foot] of feet.entries()) {
      Object.assign(foot, { x: side(index) * half, y: 0, z: 0, yaw: 0, pitch: 0, planted: true, rock: 0 });
    }
    next = 0;
    wait = elapsed = phase = settling = 0;
    queue.length = 0;
    pivot = sole(center());
    requested = false;
    correction = null;
    Object.assign(state, { active: true, fallen: false, fall: null, forward: 0, lateral: 0, turn: 0,
      time: 0, steps: 0, catches: 0, phase: 0, stride: 0, mode: 'Standing', capture: {}, trail: [] });
    support.update(feet);
    support.distribute(mass.x, mass.z);
  }

  function plan() {
    const moving = !!(state.forward || state.lateral || state.turn);
    if (!moving && !queue.length) return;
    if (!queue.length) {
      next = state.lateral < 0 ? 1 : 0;
      wait = 0.48;
      elapsed = 0;
      pivot = sole(center());
    }
    if (wait && !moving) {
      queue.length = 0;
      wait = 0;
      return;
    }
    const last = queue[0];
    queue.length = last ? 1 : 0;
    let index = last ? 1 - last.index : next;
    const planned = feet.map(copy);
    if (last) planned[last.index] = last.to;
    let anchor = last ? last.anchor : center();
    if (!moving && last?.close) return;
    const maxSpeed = 1.13 - Math.abs(state.lateral) * (0.6 + Math.abs(state.turn) * 1.3);
    const speed = bounded(state.forward, -0.64, maxSpeed);
    const duration = 0.54 - 0.09 * Math.min(1, Math.abs(speed));
    if ((!moving || speed < 0) && last?.speed > 0.65 && last.duration - elapsed < 0.32) {
      const brakeShift = side(index) * last.lateral > 0 ? 0.5 * last.lateral * scale : 0;
      anchor = offset(anchor, brakeShift, last.speed * scale * 0.21);
      const to = offset(anchor, side(index) * half, 0);
      queue.push({ index, anchor, from: planned[index], to, pressure: sole(planned[1 - index]),
        duration: 0.46, transfer: 0.115 });
      planned[index] = to;
      index = 1 - index;
    }
    while (queue.length < 5) {
      const rate = !last && !queue.length ? 0.65 : 1;
      const yaw = anchor.yaw + state.turn * duration;
      const shift = side(index) * state.lateral > 0 ? 2 * duration * state.lateral : 0;
      const advance = rate * duration * speed;
      anchor = offset(anchor, shift * scale, advance * scale, yaw);
      const to = offset(anchor, side(index) * half, 0);
      queue.push({ index, anchor, from: planned[index], to, pressure: sole(planned[1 - index]),
        duration, transfer: 0.115, speed, lateral: state.lateral, close: !moving });
      planned[index] = to;
      if (!moving) break;
      index = 1 - index;
    }
  }

  function catchStep(omega, across, forward) {
    const origin = center(), cosine = Math.cos(origin.yaw), sine = Math.sin(origin.yaw);
    const localX = (across - origin.x) * cosine - (forward - origin.z) * sine;
    const localZ = (across - origin.x) * sine + (forward - origin.z) * cosine;
    if (Math.abs(localX) < 0.142 * scale && Math.abs(localZ - lead) < 0.109 * scale) return;
    const index = Math.abs(localX) > 0.035 * scale ? (localX > 0 ? 0 : 1) : next;
    const stance = feet[1 - index], from = feet[index];
    const duration = 0.255, expansion = Math.exp(omega * duration);
    const acrossGoal = side(index) * half + localX * expansion;
    const forwardGoal = (localZ - lead) * expansion;
    const dx = acrossGoal - side(index) * half;
    const distance = Math.hypot(dx, forwardGoal);
    const factor = Math.min(1.13, 0.43 * scale / Math.max(distance, 0.001));
    const to = offset(origin, side(index) * half + dx * factor, forwardGoal * factor);
    const anchor = midpoint(to, stance);
    queue.push({ index, anchor, from: copy(from), to, pressure: sole(stance),
      duration, transfer: 0, recovery: true, close: true });
    elapsed = wait = 0;
  }

  function preview(omega) {
    const first = queue[0], last = queue.at(-1);
    const end = last ? sole(last.anchor) : pivot;
    let across = end.x, forward = end.z;
    for (let index = queue.length - 1; index >= 0; index--) {
      const step = queue[index], previous = index ? queue[index - 1].pressure : pivot;
      const time = index ? 0 : elapsed;
      const single = Math.exp(-omega * (step.duration - Math.max(time, step.transfer)));
      across = mix(step.pressure.x, across, single);
      forward = mix(step.pressure.z, forward, single);
      if (time < step.transfer) {
        const amount = (step.transfer - time) / step.transfer;
        const decay = Math.exp(-omega * (step.transfer - time));
        const weight = amount - (1 - decay) / (omega * step.transfer);
        across = mix(step.pressure.x, across, decay) + weight * (previous.x - step.pressure.x);
        forward = mix(step.pressure.z, forward, decay) + weight * (previous.z - step.pressure.z);
      }
    }
    const blend = first && !wait ? (first.transfer ? Math.min(1, elapsed / first.transfer) : 1) : 0;
    const reference = first ? first.pressure : pivot;
    const decay = Math.exp(-omega * wait);
    const gain = 3.4;
    command.x = mix(pivot.x, reference.x, blend) + gain * (mass.x + mass.vx / omega - mix(pivot.x, across, decay));
    command.z = mix(pivot.z, reference.z, blend) + gain * (mass.z + mass.vz / omega - mix(pivot.z, forward, decay));
    command.height = height + state.stride * 0.013 * scale * Math.sin(2 * Math.PI * phase);
    command.yaw = (feet[0].yaw + feet[1].yaw) / 2;
  }

  function walk() {
    const step = queue[0];
    if (wait > 0) {
      wait = Math.max(0, wait - dt);
      state.mode = 'Weight shift';
      return;
    }
    if (!step) {
      state.mode = 'Standing';
      return;
    }
    elapsed += dt;
    if (correction) {
      const ratio = bounded((elapsed - correction.start) / (step.duration - correction.start), 0, 1);
      const change = smooth(ratio) - correction.done;
      correction.done += change;
      for (let index = 0; index < queue.length; index++) {
        const entry = queue[index];
        entry.to.x += change * correction.x;
        entry.to.z += change * correction.z;
        entry.anchor.x += change * correction.x;
        entry.anchor.z += change * correction.z;
        if (index > 0) {
          entry.pressure.x += change * correction.x;
          entry.pressure.z += change * correction.z;
        }
      }
    }
    phase = Math.min(1, elapsed / step.duration);
    const fraction = bounded((elapsed - step.transfer) / (step.duration - step.transfer), 0, 1);
    const travel = smooth(fraction), foot = feet[step.index];
    const span = Math.hypot(step.to.x - step.from.x, step.to.z - step.from.z);
    const arc = Math.sin(Math.PI * fraction);
    const clearance = Math.min(0.098 * scale, 0.045 * scale + 0.06 * span);
    foot.yaw = mix(step.from.yaw, step.to.yaw, travel);
    const outward = side(step.index) * arc ** 2 * (0.016 + 0.055 * Math.abs(step.to.yaw - step.from.yaw)) * scale;
    foot.x = mix(step.from.x, step.to.x, travel) + Math.cos(foot.yaw) * outward;
    foot.z = mix(step.from.z, step.to.z, travel) - Math.sin(foot.yaw) * outward;
    const advance = (step.to.z - step.from.z) * Math.cos(foot.yaw) + (step.to.x - step.from.x) * Math.sin(foot.yaw);
    const drive = bounded(advance / (0.9 * scale), 0, 1);
    const roll = step.transfer ? smooth(bounded((elapsed / step.transfer - 0.24) / 0.76, 0, 1)) * drive : 0;
    foot.pitch = 0.245 * roll * (1 - smooth(fraction)) + 0.36 * Math.sin(2 * Math.PI * fraction) * arc * drive;
    const pivotM = (foot.pitch > 0 ? 0.193 : -0.07) * body.footM / 0.25;
    foot.rock = fraction === 0 && roll > 0 ? pivotM : 0;
    foot.y = Math.max(clearance * arc ** 2, pivotM * Math.sin(foot.pitch) + 0.018 * scale * arc ** 2);
    foot.planted = fraction === 0 || fraction === 1;
    state.mode = step.recovery ? 'Recovery step' : step.close ? 'Stopping' : 'Walking';
    state.phase = step.index + phase;
    if (phase < 1) return;
    Object.assign(foot, step.to, { y: 0, pitch: 0, planted: true, rock: 0 });
    state.trail.push({ ...step.from, index: step.index });
    if (state.trail.length > 14) state.trail.shift();
    next = 1 - step.index;
    state.steps++;
    correction = null;
    if (step.recovery) {
      state.catches++;
      settling = 0.8;
    }
    elapsed = 0;
    pivot = step.close ? sole(center()) : step.pressure;
    queue.shift();
    if (!step.close) plan();
  }

  function push(across, forward, above = 0.27 * scale) {
    dynamics.push(across, forward, above);
    const step = queue[0];
    if (!step || wait || step.recovery || !state.recover || step.duration - elapsed < 0.08) return;
    const omega = Math.sqrt(state.gravity / height);
    const gain = (1 + above / height) * Math.exp(omega * (step.duration - elapsed)) / (kg * omega);
    const length = Math.min(gain, 0.31 * scale / Math.max(1e-6, Math.hypot(across, forward)));
    const cosine = Math.cos(step.to.yaw), sine = Math.sin(step.to.yaw);
    const lateral = side(step.index) * (across * cosine - forward * sine) * length;
    const limit = Math.max(0, -0.074 * scale - lateral) * side(step.index);
    correction = { start: elapsed, done: 0, x: across * length + cosine * limit, z: forward * length - sine * limit };
  }

  function steer(forward, turn = 0, lateral = 0) {
    if (![forward, turn, lateral].every(Number.isFinite)) throw new RangeError('Expected finite velocity and turn rate');
    lateral = bounded(lateral, -0.26, 0.26);
    turn = bounded(turn, -0.85, 0.85);
    if (forward === state.forward && turn === state.turn && lateral === state.lateral) return;
    Object.assign(state, { forward, turn, lateral });
    requested = true;
  }
  function step() {
    state.time += dt;
    if (state.fall) {
      state.fall.step(dt, state.gravity, state.friction);
      return;
    }
    const omega = Math.sqrt(state.gravity / height);
    const capture = state.capture;
    capture.x = mass.x + (mass.vx - tiltInertia * mass.wz / (kg * height)) / omega;
    capture.z = mass.z + (mass.vz + tiltInertia * mass.wx / (kg * height)) / omega;
    // Keep commands issued during recovery queued until touchdown.
    if (requested && !queue[0]?.recovery) {
      plan();
      requested = false;
    }
    settling -= dt;
    if (state.active && !state.fallen && state.recover && settling <= 0 && !queue.length && Math.hypot(mass.vx, mass.vz) > 0.18 * scale) {
      catchStep(omega, capture.x, capture.z);
    }
    if (state.active && !state.fallen) walk();
    support.update(feet);
    const target = queue.length && !wait && !queue[0].recovery ? 1 : 0;
    state.stride += (target - state.stride) * 9 * dt;
    preview(omega);
    dynamics.advance(dt, state.gravity, state.friction, state.active && !state.fallen ? command : null);
    const distance = Math.hypot(mass.x - support.center.x, mass.z - support.center.z);
    if (!state.active || distance > 0.55 * scale || Math.hypot(mass.pitch, mass.roll) > 0.8) {
      state.fallen = true;
      state.mode = 'Fallen';
      state.fall = tumble(mass, feet, scale, fallSurface?.(state));
      for (const foot of feet) foot.planted = false;
      support.update(feet);
    }
  }
  reset();
  return Object.assign(state, { reset, step, steer, push });
}
