import { bounded, centroid } from '../physics/centroid.mjs';
import { tumble } from '../physics/tumble.mjs';
import { footPivot } from '../physics/support.mjs';
import { runner } from './running.mjs';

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
    forward: 0, lateral: 0, turn: 0, active: true, recover: true, adaptive: true };
  const center = () => midpoint(feet[0], feet[1]);
  const sole = foot => offset(foot, 0, lead);
  let next, wait, elapsed, phase, pivot, requested, settling, correction, reassess;
  function reset(x = 0, z = 0, yaw = 0) {
    dynamics.reset();
    const base = { x, z, yaw };
    Object.assign(mass, sole(base));
    for (const [index, foot] of feet.entries()) {
      Object.assign(foot, offset(base, side(index) * half, 0), { y: 0, pitch: 0, planted: true, rock: 0 });
    }
    next = 0;
    wait = elapsed = phase = settling = 0;
    queue.length = 0;
    pivot = sole(center());
    requested = false;
    correction = null;
    reassess = 0;
    Object.assign(state, { active: true, fallen: false, fall: null, forward: 0, lateral: 0, turn: 0,
      time: 0, steps: 0, catches: 0, phase: 0, stride: 0, pace: 0, mode: 'Standing', capture: {}, trail: [],
      running: null, runRequested: false, jumpQueued: false, lostGrip: false, runBlocked: false });
    support.update(feet);
    support.distribute(mass.x, mass.z);
  }

  function plan() {
    // At fast walking speeds keep taking forward braking steps before
    // closing the stance, reversing or turning across the planted leg.
    const previous = queue[0]?.speed ?? 0;
    const brakingForward = previous > 1.4 && (state.forward < 1.4 || state.lateral || state.turn);
    const moving = !!(brakingForward || state.forward || state.lateral || state.turn);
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
    const turn = brakingForward ? 0 : state.turn, lateral = brakingForward ? 0 : state.lateral;
    const heading = bounded(1 - Math.abs(turn) / 0.6 - Math.abs(lateral) / 0.2, 0, 1);
    const maxSpeed = 1 + 1.2 * heading - Math.abs(lateral) * (0.6 + Math.abs(turn) * 1.3);
    const desired = bounded(state.forward, -0.64, brakingForward ? 1 : maxSpeed);
    const speed = desired > 1.4 || previous > 1.4 || (desired > 0 && previous > 1 && desired < .6)
      ? bounded(desired, previous - .28, Math.max(last ? .65 : 1.25, previous + .28)) : desired;
    // Lengthen the stride on straight walks. Reserve room for crossover and braking on turns.
    const straight = bounded(speed / 0.7, 0, 1) * heading;
    const width = half - straight * 0.038 * scale;
    const brisk = bounded((speed - 1.1) / 0.6, 0, 1) * straight;
    const period = Math.min(0.68, .75 / Math.max(.1, speed), Math.max(0.98 - 0.38 * speed, 0.745 - 0.17 * speed));
    const slow = bounded((.6 - speed) / .5, 0, 1) * heading;
    const duration = mix(0.54 - 0.09 * Math.min(1, Math.abs(speed)), period, straight)
      + (speed > 0 ? .32 * slow : 0);
    const braking = (!moving && last?.speed > 0.65) || (speed < 0 && last?.speed > 0);
    if (braking && last.duration - elapsed < 0.32 + Math.max(0, last.speed - 1.1) * 0.32) {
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
      const enteringTurn = queue.length === 1 && last?.narrow && last.turn !== turn;
      const yaw = anchor.yaw + turn * duration * (enteringTurn ? 0.45 : 1);
      const shift = side(index) * lateral > 0 ? 2 * duration * lateral : 0;
      const advance = rate * duration * speed;
      anchor = offset(anchor, shift * scale, advance * scale, yaw);
      const to = offset(anchor, side(index) * width, 0);
      queue.push({ index, anchor, from: planned[index], to, pressure: offset(planned[1 - index], 0, lead + straight * 0.026 * scale),
        duration, transfer: 0.115 - brisk * 0.035, speed, lateral, turn, narrow: straight > 0.5, close: !moving });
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
    // At toe-off, compensate for residual lateral momentum that the last
    // landing couldn't absorb without crossing the legs.
    if (reassess && first && !wait && elapsed >= first.transfer && elapsed - dt < first.transfer) {
      reassess--;
      const error = (state.capture.x - across) * Math.cos(first.to.yaw)
        - (state.capture.z - forward) * Math.sin(first.to.yaw);
      if (!correction && Math.abs(error) > 0.012 * scale) {
        const shift = bounded(error * Math.exp(omega * (first.duration - elapsed)), -0.18 * scale, 0.18 * scale);
        redirect(first, Math.cos(first.to.yaw) * shift, -Math.sin(first.to.yaw) * shift);
      }
    }
    const gain = 3.4;
    command.x = mix(pivot.x, reference.x, blend) + gain * (mass.x + mass.vx / omega - mix(pivot.x, across, decay));
    command.z = mix(pivot.z, reference.z, blend) + gain * (mass.z + mass.vz / omega - mix(pivot.z, forward, decay));
    command.height = height + state.stride * scale * (0.017 * Math.sin(2 * Math.PI * (phase - 0.1)) - 0.009);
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
        // Keep the first landing clear of the stance leg. Take the residual
        // displacement with the opposite foot on the following step.
        entry.to.x += change * (index ? correction.x : correction.firstX);
        entry.to.z += change * (index ? correction.z : correction.firstZ);
        entry.anchor.x += change * correction.x;
        entry.anchor.z += change * correction.z;
        if (index > 0) {
          entry.pressure.x += change * (index === 1 ? correction.firstX : correction.x);
          entry.pressure.z += change * (index === 1 ? correction.firstZ : correction.z);
        }
      }
    }
    phase = Math.min(1, elapsed / step.duration);
    const fraction = bounded((elapsed - step.transfer) / (step.duration - step.transfer), 0, 1);
    const foot = feet[step.index];
    const travel = smooth(fraction * (1 - 0.15 * (1 - fraction) * bounded(step.speed || 0, 0, 1)));
    const span = Math.hypot(step.to.x - step.from.x, step.to.z - step.from.z);
    const arc = Math.sin(Math.PI * fraction);
    const clearance = Math.min(0.075 * scale, 0.045 * scale + 0.04 * span);
    foot.yaw = mix(step.from.yaw, step.to.yaw, travel);
    const outward = side(step.index) * arc ** 2 * (0.016 + 0.092 * Math.abs(step.to.yaw - step.from.yaw)) * scale;
    foot.x = mix(step.from.x, step.to.x, travel) + Math.cos(foot.yaw) * outward;
    foot.z = mix(step.from.z, step.to.z, travel) - Math.sin(foot.yaw) * outward;
    const advance = (step.to.z - step.from.z) * Math.cos(foot.yaw) + (step.to.x - step.from.x) * Math.sin(foot.yaw);
    const drive = bounded(advance / (0.9 * scale), 0, 1);
    // Continue rotating through toe-off. Two independent ramps used to
    // stop the ankle briefly and start it again as soon as the foot lifted.
    const peak = step.transfer + 0.2 * (step.duration - step.transfer);
    const toe = (step.recovery ? 0.47 : 1.15) * drive * smooth(Math.min(1, elapsed / peak));
    const lower = smooth(bounded((fraction - 0.2) / 0.71, 0, 1));
    foot.pitch = mix(toe, step.close ? 0 : -0.46 * drive, lower);
    const stance = feet[1 - step.index];
    // Let a recovery step cross the midline only after it passes the stance foot.
    if (step.crossing && fraction > 0 && fraction < 1) {
      const sine = Math.sin(stance.yaw), cosine = Math.cos(stance.yaw);
      const dx = foot.x - stance.x, dz = foot.z - stance.z;
      const along = dx * sine + dz * cosine;
      const lateral = side(step.index) * (dx * cosine - dz * sine);
      const margin = 0.11 * scale * (1 - smooth(bounded((along / scale - 0.18) / 0.18, 0, 1)));
      const extra = side(step.index) * Math.max(0, margin - lateral) *
        (1 - smooth(bounded((along / scale - 0.27) / 0.13, 0, 1)));
      foot.x += cosine * extra;
      foot.z -= sine * extra;
    }
    // Roll the other foot down from heel strike while both feet share the load.
    if (stance.pitch < 0) {
      stance.pitch = stance.landing * (1 - smooth(Math.min(1, elapsed / Math.min(0.09, step.transfer || 0.09))));
      stance.rock = stance.pitch < 0 ? footPivot(body, stance.pitch) : 0;
      stance.y = stance.rock * Math.sin(stance.pitch);
    }
    const pivotM = footPivot(body, foot.pitch);
    foot.rock = (fraction === 0 && foot.pitch > 0) || (fraction === 1 && foot.pitch < 0) ? pivotM : 0;
    const floor = pivotM * Math.sin(foot.pitch) + 0.018 * scale * arc ** 2;
    const difference = clearance * arc ** 2 - floor;
    const blend = 0.035 * scale * arc ** 2;
    foot.y = floor + 0.5 * (difference + Math.hypot(difference, blend));
    foot.planted = fraction === 0 || fraction === 1;
    state.control?.lift(foot, fraction);
    state.mode = step.recovery ? 'Recovery step' : step.close ? 'Stopping' : 'Walking';
    state.phase = step.index + phase;
    if (phase < 1) return;
    Object.assign(foot, step.to, { landing: foot.pitch, planted: true });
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
    if (!queue.length) reassess = 0;
    if (!step.close) plan();
  }

  function push(across, forward, above = 0.27 * scale, offsetX = 0, offsetZ = 0) {
    dynamics.push(across, forward, above, offsetX, offsetZ, state.momentum?.inertia);
    const run = state.running;
    if (run?.release && run.airTick >= 0 && run.airTick < run.airTicks) {
      run.release[0] += above * forward * dt;
      run.release[1] += (offsetZ * across - offsetX * forward) * dt;
      run.release[2] -= above * across * dt;
      run.replan = true;
    }
    state.running?.perturb(across, forward);
    const step = queue[0];
    if (!step || wait || step.recovery || !state.recover || step.duration - elapsed < 0.08) return;
    const omega = Math.sqrt(state.gravity / height);
    const gain = (1 + above / height) * Math.exp(omega * (step.duration - elapsed)) / (kg * omega);
    const length = Math.min(gain, 0.31 * scale / Math.max(1e-6, Math.hypot(across, forward)));
    redirect(step, across * length, forward * length);
    reassess = 2;
  }

  function redirect(step, x, z) {
    const cosine = Math.cos(step.to.yaw), sine = Math.sin(step.to.yaw);
    const lateral = side(step.index) * (x * cosine - z * sine);
    const other = feet[1 - step.index];
    const advance = (step.to.x - other.x) * sine + (step.to.z - other.z) * cosine;
    step.crossing = step.narrow && advance > 0.42 * scale && lateral < -0.04 * scale;
    const limit = Math.max(0, -(step.crossing ? 0.2 : 0.074) * scale - lateral) * side(step.index);
    correction = { start: elapsed, done: 0, x, z, firstX: x + cosine * limit, firstZ: z - sine * limit };
  }

  function steer(forward, turn = 0, lateral = 0, gait = 'auto') {
    if (![forward, turn, lateral].every(Number.isFinite)) throw new RangeError('Expected finite velocity and turn rate');
    if (gait !== 'auto' && gait !== 'walk' && gait !== 'run') throw new RangeError('Unknown gait');
    const runRequested = forward > 0 && (gait === 'run' || (gait === 'auto' && forward > 1.4));
    lateral = bounded(lateral, -0.26, 0.26);
    turn = bounded(turn, -0.85, 0.85);
    if (forward === state.forward && turn === state.turn && lateral === state.lateral && runRequested === state.runRequested) return;
    Object.assign(state, { forward, turn, lateral, runRequested, runBlocked: false });
    requested = true;
  }
  function loseBalance(lostGrip = false) {
    if (state.fallen) return;
    state.fallen = true;
    state.lostGrip = lostGrip;
    state.mode = lostGrip ? 'Lost grip' : 'Fallen';
    state.fall = tumble(mass, feet, scale, fallSurface?.(state));
    state.running = null;
    state.jumpQueued = false;
    for (const foot of feet) foot.planted = false;
    support.update([]);
  }
  function jump() {
    if (state.fallen || state.friction <= 0 || !state.runRequested ||
        state.running?.jumping || state.jumpQueued || state.running?.queued) return false;
    if (state.running) state.running.queued = true;
    else state.jumpQueued = true;
    return true;
  }
  function step() {
    state.time += dt;
    if (state.fall) {
      state.fall.step(dt, state.gravity, state.friction);
      state.mode = state.fall.time < 0.4 ? 'Bracing' : state.fall.time < 1.3 ? 'Landing' : 'Down';
      return;
    }
    if (state.friction <= 0) state.jumpQueued = false;
    if (!state.running && state.runRequested && state.active && !queue[0]?.recovery && feet.every(foot => foot.planted)) {
      queue.length = 0;
      correction = null;
      wait = elapsed = phase = 0;
      state.running = runner(body, state);
      state.running.queued = state.jumpQueued;
      state.jumpQueued = false;
    }
    if (state.running) {
      const result = state.running.advance();
      if (result === 'unsupported' && state.mode === 'Standing' && Math.hypot(mass.vx, mass.vz) < .001 * scale) {
        // Still balanced on both feet. Reject an infeasible start without
        // inventing a fall or leaving a jump queued for a later surface.
        state.running = null;
        steer(0);
        state.runBlocked = true;
      } else if (result === 'unsupported') {
        // No powered impulse has been applied this tick. Advance the same
        // interval under passive contact, preserving any existing momentum.
        loseBalance(true);
        state.fall.step(dt, state.gravity, state.friction);
      } else if (result === 'slip' || result === 'fall' || !state.active) {
        loseBalance(result === 'slip');
      } else if (result === 'stop') {
        state.running = null;
        for (const foot of feet) foot.landing = 0;
        pivot = sole(center());
        support.update(feet);
        support.distribute(mass.x, mass.z);
        requested = true;
        state.mode = 'Standing';
      }
      if (!state.runBlocked) return;
    }
    if (!state.runRequested) state.jumpQueued = false;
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
    const pace = Math.abs(mass.vx * Math.sin(mass.yaw) + mass.vz * Math.cos(mass.yaw)) / scale;
    state.pace += (pace - state.pace) * 5 * dt;
    preview(omega);
    dynamics.advance(dt, state.gravity, state.friction, state.active && !state.fallen ? command : null, state.control?.balance);
    const distance = Math.hypot(mass.x - support.center.x, mass.z - support.center.z);
    const overreach = !queue.length && distance > 0.32 * scale;
    if (!state.active || overreach || distance > 0.55 * scale || Math.hypot(mass.pitch, mass.roll) > 0.8) {
      loseBalance();
    }
  }
  reset();
  return Object.assign(state, { reset: () => reset(), standAt: reset, step, steer, push, loseBalance, jump });
}
