import { bounded } from '../physics/centroid.mjs';
import { strideForces } from './stride-forces.mjs';
import { strideReference } from './stride-reference.mjs';

const unit = value => bounded(value, 0, 1);
const blend = t => t ** 3 * (10 + t * (6 * t - 15));

// Seconds, metres and radians for the reference adult. Positive transfer
// overlaps the support requests. Negative transfer overlaps the swings.
export const strideProfiles = {
  walk: { speed: .8, period: .465, transfer: .09, height: .86, lift: .065, amp: 0,
    lead: 0, wait: 0, width: .075, gain: 2.5, roll: .18, arms: .32, flex: 0 },
  run: { speed: 1.65, period: .2654407, transfer: -.1345224, height: .8668898, lift: .086642, amp: .0171211,
    lead: .0138475, wait: .0953086, width: .0585629, gain: 3.7403985, roll: .0455336, arms: .3835952, flex: 1 },
};

// Undefined preserves the calibrated task. Null uses the procedural
// locomotion reference when the optional CMU walk is not available.
export function referenceProfile(gait, speed, reference, routed = false) {
  const base = strideProfiles[gait];
  if (reference === undefined) return base;
  if (gait === 'run' && routed) return { ...base, reference, period: .29, roll: .25, lift: .1,
    yawCompensation: .75, yawStiffness: 50, yawDamping: 13, phase: .4, twist: .75, swing: .85, wait: .095 };
  if (gait === 'run') {
    const jog = unit((1.5 - speed) / .15), fast = unit((speed - 1.65) / .15);
    const adjust = Math.max(jog, fast);
    // Keep the high-clearance swing near the reference pace. At slower
    // and faster speeds reserve more effort for balance and propulsion.
    const recovery = blend(unit(1 - Math.abs(speed - base.speed) / .115));
    return { ...base, reference, recovery, period: .275 + .015 * jog + .002 * recovery, roll: .2, lift: .093,
      yawCompensation: .55 - .13 * jog - .03 * recovery, yawStiffness: 55, yawDamping: 18 - 6 * jog,
      phase: .35, armDelay: .39 * (1 - adjust) + .08 * recovery,
      twist: .75 - .1 * adjust, swing: .72 + .08 * adjust + .06 * recovery, wait: .08 + .015 * adjust,
      height: .86, lead: base.lead + (.022 - base.lead) * recovery, leanBias: .015 * recovery,
      heelLift: .035 * recovery, heelPitch: .08 * recovery, balanceGain: recovery ** 2 };
  }
  if (routed) return { ...base, reference, yawCompensation: .25, yawStiffness: 60, yawDamping: 8, phase: .06 };
  const period = bounded(.58 - .36 * (speed - .8), .42, .65);
  const fast = unit((speed - .8) / .2);
  return { ...base, reference, period, yawCompensation: .9 - .65 * fast, yawStiffness: 140 - 80 * fast, yawDamping: 21 - 13 * fast,
    phase: .06, swing: 1 - .5 * unit((speed - .86) / .32), width: .052, amp: .017, lead: period / 2 - .01,
    roll: .67 - .46 * fast, rollDuration: .51 + .28 * fast, lift: .13 - .06 * fast, transfer: .08 };
}

// Dorsiflex in the second half of swing, then release towards flat.
// Negative pitch raises the toes. The derivatives are with respect to
// seconds, so retiming the stride also retimes the ankle effort.
function prepareLanding(foot, side, step, u, duration) {
  if (u <= .5 || step <= 2) return;
  const pitch = -.21 * unit((step - 2) / 3);
  const angle = Math.PI * (2 * u - 1), w = 2 * Math.PI / duration;
  foot.pitch += pitch * Math.sin(angle) ** 2;
  foot.omega += pitch * w * Math.sin(2 * angle);
  foot.alpha += pitch * 2 * w * w * Math.cos(2 * angle);
}

// Free travel with compliant soles. Keep the matched upper body and
// heel recovery. Shorten the cycle again as propulsion demand rises.
export function cushionedProfile(gait, speed, reference) {
  const profile = referenceProfile(gait, speed, reference);
  if (reference === undefined) return profile;
  if (gait === 'walk') {
    // Reserve knee travel for accepting weight. Take a lower swing
    // and transfer support earlier around the comfortable walk pace.
    const w = blend(unit(1 - Math.abs(speed - profile.speed) / .2));
    const period = profile.period + .06 * w;
    return { ...profile, period, lead: period / 2 - .01, transfer: profile.transfer - .02 * w,
      height: profile.height - .015 * w, lift: profile.lift - .025 * w,
      amp: profile.amp - .009 * w, roll: profile.roll - .22 * w };
  }
  const fast = blend(unit((speed - 1.7) / .15));
  const { recovery } = profile;
  return { ...profile, period: .325 - .03 * fast, wait: .105 - .015 * fast,
    armDelay: profile.armDelay + .1 * recovery, leanBias: .025 * recovery,
    transfer: -.145, lead: .021, amp: .022 - .004 * fast, height: .855, width: .06,
    roll: .1 + .08 * fast, rollDuration: .88, balanceGain: .8 * profile.balanceGain, shapeSwing: prepareLanding };
}

// Recruit the heel lift over several steps. Multiplying the arch by
// 2u delays toe rotation while preserving zero speed at both ends.
function recoverHeel(task, foot, step, last, u, duration) {
  const ramp = unit(Math.min((step - 2) / 3, (last - step - 1) / 2));
  const w = Math.PI / duration, angle = Math.PI * u;
  const arch = Math.sin(angle) ** 2, rate = w * Math.sin(2 * angle);
  const accel = 2 * w * w * Math.cos(2 * angle);
  const lift = ramp * task.heelLift, roll = 2 * ramp * task.heelPitch;
  foot.p[1] += lift * arch;
  foot.v[1] += lift * rate;
  foot.a[1] += lift * accel;
  foot.pitch += roll * u * arch;
  foot.omega += roll * (u * rate + arch / duration);
  foot.alpha += roll * (u * accel + 2 * rate / duration);
  // The previous tick's lateral capture error is a position feedback
  // signal in metres. Only the swing foot can seek a wider landing.
  foot.p[0] += unit((last - step - 1) / 2) * u * u * (3 - 2 * u) *
    bounded(task.balanceGain * (task.ex ?? 0), -.09, .09);
}

// Start in quiet stance. The outside foot leads and the trailing foot
// closes the gap before the next pair of steps. Positive is local +X.
export function muscleSidestep(state, shift, warningS = Infinity) {
  if (!Number.isFinite(shift) || shift === 0 || Math.abs(shift) > 2) throw new RangeError('Invalid sidestep');
  const urgent = warningS < 2;
  return steps(state, 'walk', 0, { ...strideProfiles.walk, prepareS: urgent ? .14 : .35,
    lift: .045, period: urgent || Math.abs(shift) > .6 ? .3 : .34, transfer: .07, roll: 0 }, shift);
}

export function muscleGait(state, gait = 'walk', speed = strideProfiles[gait]?.speed, profile = strideProfiles[gait]) {
  if (!['walk', 'run'].includes(gait) || !(speed > 0 && Number.isFinite(speed))) throw new RangeError('Invalid stride');
  if (profile.landings != null && (!Number.isSafeInteger(profile.landings) || profile.landings < 3)) {
    throw new RangeError('Invalid number of landings');
  }
  return steps(state, gait, speed, profile, 0);
}

function steps(state, gait, speed, profile, shift) {
  const { model, dt } = state, { com } = model;
  const forces = strideForces(model);
  const feet = model.feet.map(f => ({ p: f.site.position.slice(), v: [0, 0, 0], a: [0, 0, 0], weight: .5 }));
  const targets = model.q.slice();
  const arms = ['left:humerus', 'right:humerus'].map(name => model.byName[name].joints[1].index);
  const elbows = ['left:ulna', 'right:ulna'].map(name => model.byName[name].joints[0].index);
  const base = feet[0].p.slice(), home = model.q[1], restZ = com.position[2];
  const starts = feet.map(f => f.p.slice());
  base[2] = (base[2] + feet[1].p[2]) / 2;
  const centerX = (base[0] + feet[1].p[0]) / 2;
  base[0] -= centerX;
  const task = { ...profile, feet, dt, gait, active: true, speed, plan, stop, forward, braking: !!shift, sideStepM: shift };
  if (profile.reference !== undefined) task.tracking = strideReference(model, task, profile.reference);
  const pairs = Math.ceil(Math.abs(shift) / (Math.abs(shift) > .6 ? .245 : .19));
  // When the pelvis remains turned after braking, lead with the hip
  // that is farther forward. Keep the usual lead near neutral yaw.
  const leftFirst = profile.heelLift && model.rotation[2] < -.025;
  const mirrored = shift > 0 || (!shift && (profile.firstSwing ? profile.firstSwing === 'left' : !!leftFirst));
  const support = n => mirrored ? 1 - n % 2 : n % 2;
  let elapsed = 0, last = shift ? 2 * pairs - 1 : (profile.landings ?? Infinity) - 1;
  let trim = 0, stopX = centerX + shift;
  function stop(remaining) {
    if (shift) {
      // Allow one full step and a load transfer for deceleration.
      // Stopping late in a trailing swing can tip the trunk sideways.
      const horizon = elapsed - time0 + task.period + task.transfer;
      const pair = Math.max(1, Math.ceil(horizon / (2 * task.period)));
      last = Math.min(last, 2 * pair - 1);
      stopX = centerX + shift * (last + 1) / (2 * pairs);
      return;
    }
    if (task.braking) return;
    task.braking = true;
    // Allow an extra weight transfer to lower the heel before stopping.
    const remainingSteps = task.heelLift ? 3 : 2;
    last = Math.min(last, Math.max(0, Math.ceil((elapsed - time0 - Math.min(0, task.transfer)) / task.period)) + remainingSteps);
    if (Number.isFinite(remaining)) {
      // Distribute a bounded correction over future landings. An already
      // swinging foot keeps its original target even if braking comes late.
      const desired = (com.position[2] - restZ + remaining) / (task.period * task.speed);
      trim = bounded(desired - (last - .98), -.75, .35);
    }
    // At an interrupted detour the final support can be well off the
    // original line. Preview a quiet stance between the last two soles.
    if (task.lateral) stopX = centerX + task.lateral(forward(last), last);
  }
  const time0 = shift ? profile.prepareS : .8;
  function forward(n) {
    const stride = Math.max(0, n - (n > 1 ? .55 : .4));
    const adjusted = Math.min(stride, last - .98) + trim * unit((n - last + 2) / 2);
    return adjusted * task.period * task.speed;
  }
  function location(i, n, k) {
    if (k === 1) return base[1];
    if (k === 2) return base[2] + forward(n);
    if (shift) {
      const pair = Math.min(Math.ceil(n / 2), (last + 1) / 2);
      return centerX + shift * pair / pairs + (i ? -base[0] : base[0]);
    }
    // Sample the same path for foot swing and the support preview.
    const offset = task.lateral ? task.lateral(forward(n), n) : 0;
    return centerX + offset + (i ? -1 : 1) * (n > 0 && n < last ? task.width : base[0]);
  }
  function pressure(t, k) {
    t -= Math.min(0, task.transfer);
    if (t < 0) return k ? restZ : centerX;
    const n = Math.floor(t / task.period), u = unit((t - n * task.period) / Math.max(.02, Math.abs(task.transfer)));
    const from = n ? location(support(n - 1), n - 1, k) : k ? base[2] : centerX;
    const to = n > last && !k ? stopX : location(support(n), n, k);
    if (n > last + 1) return k ? to + restZ - base[2] : stopX;
    return from + (to - from) * blend(u) + (k ? restZ - base[2] : 0);
  }
  function preview(t, k) {
    // Backward integration of the divergent component x + v/omega
    // over a 2.4 s preview of the intended support points.
    const w = 3.2, h = .025, factor = Math.exp(-w * h);
    let future = 0;
    for (let j = 95; j >= 0; j--) future = factor * future + (1 - factor) * pressure(t + (j + .5) * h, k);
    future += Math.exp(-w * 96 * h) * pressure(t + 96 * h, k);
    const d = com.position[k] + com.velocity[k] / w - future;
    task[k === 0 ? 'ex' : 'ez'] = d;
    return pressure(t, k) + task.gain * d;
  }
  function plan(target) {
    if (profile.landings && task.lateral) stopX = centerX + task.lateral(forward(last), last);
    const t = elapsed - time0;
    elapsed += dt;
    const T = task.period, D = task.transfer, S = T - D;
    const n = Math.max(0, Math.floor((t - Math.min(0, D)) / T));
    const phase = t - n * T;
    for (let i = 0; i < 2; i++) {
      const foot = feet[i], swing = i !== support(n);
      const weight = (n ? 0 : .5) + (n ? 1 : .5) * blend(unit((phase - Math.min(0, D)) / Math.max(.02, Math.abs(D))));
      foot.weight = n > last + 1 ? .5 : n === last + 1 ? .5 + (swing ? .5 : -.5) * (1 - weight) : swing ? 1 - weight : weight;
      const step = swing ? n : n - 1;
      const u = step < 0 || step > last ? 1 : unit((t - step * T - D) / S);
      const wait = task.wait;
      const h = S - wait, b = unit((u * S - wait) / h), f = blend(b);
      const speed = 30 * b ** 2 * (1 - b) ** 2 / h;
      const accel = 60 * b * (1 - b) * (1 - 2 * b) / (h * h);
      for (let k = 0; k < 3; k++) {
        const a = step <= 1 ? starts[i][k] : location(i, step - 1, k);
        const delta = step < 0 ? 0 : location(i, step + 1, k) - a;
        foot.p[k] = a + delta * f;
        foot.v[k] = delta * speed;
        foot.a[k] = delta * accel;
      }
      foot.pitch = foot.omega = foot.alpha = 0;
      // The supporting sole may have slipped during braking. Ease the
      // final foot request towards its measured longitudinal position.
      if (task.heelLift && step === last) {
        const error = model.feet[1 - i].site.position[2] - location(1 - i, last, 2);
        foot.p[2] += blend(unit((u - .25) / .55)) * bounded(error, -.06, .06);
      }
      if (u > 0 && u < 1) {
        const roll = task.roll;
        const w = Math.PI / (S * (task.rollDuration ?? .79));
        const angle = Math.min(Math.PI, w * u * S);
        foot.pitch = roll * Math.sin(angle) ** 2;
        foot.omega = w * roll * Math.sin(2 * angle);
        foot.alpha = angle < Math.PI ? 2 * w * w * roll * Math.cos(2 * angle) : 0;
        const lift = task.lift;
        foot.p[1] += lift * Math.sin(Math.PI * u) ** 2;
        foot.v[1] = Math.PI * lift * Math.sin(2 * Math.PI * u) / S;
        foot.a[1] = 2 * Math.PI ** 2 * lift * Math.cos(2 * Math.PI * u) / S ** 2;
        if (task.heelLift) recoverHeel(task, foot, step, last, u, S);
        // Optional changes to the task-space request still go through
        // the support solve, muscle recruitment and contact constraints.
        task.shapeSwing?.(foot, i, step, u, S);
      }
    }
    const effort = unit((last * T - t) / (1.5 * T));
    task.x = preview(t, 0);
    task.z = preview(t, 2);
    targets.set(target);
    if (task.tracking) task.tracking.apply(targets, t, last, mirrored, state.goal);
    else {
      const flex = (task.flex ?? 0) * blend(unit(t / T)) * effort;
      for (let i = 0; i < 2; i++) {
        targets[elbows[i]] -= flex;
        targets[arms[i]] += .14 * flex;
        const direction = (i ? -1 : 1) * (mirrored && !shift ? -1 : 1);
        targets[arms[i]] += direction * Math.cos(Math.PI * (t + .08) / T) * task.arms * task.speed * unit(t / T) * effort;
      }
    }
    task.gravity = state.gravity;
    task.y = home + (task.height - home) * blend(unit((t + time0) / .65));
    const w = 2 * Math.PI / T, a = task.amp * unit(t / T) * effort;
    const angle = w * (t - D / 2 + task.lead);
    task.y += a * Math.cos(angle);
    task.vy = -w * a * Math.sin(angle);
    task.ay = -w * w * a * Math.cos(angle);
    if (t > (last + 1) * T + .55) task.active = false;
    task.y += .091;
    return forces(task, targets);
  }
  return task;
}
