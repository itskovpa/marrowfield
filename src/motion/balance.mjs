import { standingBody, limbs } from '../anatomy/standing.mjs';
import { postureDrive } from '../physics/posture.mjs';

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const ease = value => value * value * (3 - 2 * value);

function progress(curve, phase) {
  if (!curve) return ease(phase);
  const sample = phase * (curve.length - 1), index = Math.min(curve.length - 2, Math.floor(sample));
  return curve[index] + (curve[index + 1] - curve[index]) * (sample - index);
}

function twoLinks(goal, index, forward, drop, first, second, sign, limit) {
  const cosine = (forward * forward + drop * drop - first * first - second * second) / (2 * first * second);
  const flexion = sign * clamp(Math.acos(clamp(cosine, -1, 1)), 0.06, limit);
  goal[index] = Math.atan2(-forward, drop) - Math.atan2(second * Math.sin(flexion), first + second * Math.cos(flexion));
  goal[index + 1] = goal[index] + flexion;
}

function reachPose(state, goal, support, feet) {
  const { model, aim: target, reach, side, timing, reaction } = state;
  const trunk = progress(timing?.[0], reach);
  const { scale, waist, chest, upper, palmM, thigh, shin, ankle } = model;
  const distance = (target.z - support) / scale;
  const low = clamp(1.16 - target.y / scale, 0, 0.6);
  const lean = 0.045 + trunk * clamp(0.9 * (distance - 0.31) + 0.5 * low, 0, 0.84);
  goal[0] = support - 0.025 * scale;
  goal[2] = 0.34 * lean;
  goal[3] = lean;
  goal[4] = progress(timing?.[1], reach) * clamp(Math.atan2(1.59 - target.y / scale, Math.max(0.1, distance)) * 0.45, -0.3, 0.57);
  for (let pass = 0; pass < 6; pass++) {
    goal[1] = ankle + thigh + shin - (0.008 + trunk * low * 0.32 + 0.052 * lean ** 2 + 0.028 * Math.abs(reaction)) * scale;
    for (const foot of feet) {
      const along = foot.z - goal[0];
      goal[1] = Math.min(goal[1], ankle + foot.y + Math.sqrt(Math.max(0.16 * scale ** 2, (thigh + shin - 0.003 * scale) ** 2 - along ** 2)));
    }
    const shoulderZ = goal[0] + waist * Math.sin(goal[2]) + chest * Math.sin(goal[3]);
    const shoulderY = goal[1] + waist * Math.cos(goal[2]) + chest * Math.cos(goal[3]);
    for (let index = 0; index < limbs.length; index++) {
      const limb = limbs[index], foot = feet[index];
      twoLinks(goal, limb.thigh, foot.z - goal[0], goal[1] - ankle - foot.y, thigh, shin, 1, 2.2);
      goal[limb.foot] = 0;
      const arm = limb.arm;
      if (limb.side === side && reach > 0) {
        twoLinks(goal, arm, Math.max(0.025 * scale, target.z - shoulderZ), shoulderY - target.y, upper, palmM, -1, 2.36);
        goal[arm] = 0.055 + progress(timing?.[2], reach) * (goal[arm] - 0.055);
        goal[arm + 1] = -0.19 + progress(timing?.[3], reach) * (goal[arm + 1] + 0.19);
      } else {
        goal[arm] = 0.055 + 0.58 * lean + (index ? -0.64 : 0.39) * reaction;
        goal[arm + 1] = goal[arm] - 0.26 - 0.19 * trunk - 0.38 * Math.abs(reaction);
      }
    }
    const error = support - model.locate(goal).z;
    if (Math.abs(error) < 1e-6 * scale) break;
    goal[0] += 1.15 * error;
  }
}

export function balanceController(body, hz = 240, timing = null) {
  const model = standingBody(body), drive = postureDrive(model);
  const { scale, position, speed, com, contacts } = model;
  const goal = new Float64Array(position.length), supports = [];
  const feet = [{ z: 0, y: 0 }, { z: 0, y: 0 }];
  const dt = 1 / hz;
  const state = {
    model, dt, drive, goal, feet, side: 'right', target: { z: 0.65 * scale, y: 1.18 * scale },
    reach: 0, reaching: false, kg: 0, active: true, steps: 0, stepping: true, swing: null,
    gravity: 9.81, friction: 0.82, floor: 0, strength: 1, disabled: null, time: 0, fallen: false,
    timing, aim: {}, reaction: 0, belt: 0, travel: 0,
  };
  function reset() {
    for (const foot of feet) foot.y = foot.z = 0;
    state.steps = state.time = state.reach = state.reaction = state.travel = 0;
    state.belt = 0;
    Object.assign(state.aim, state.target);
    state.fallen = state.reaching = false;
    state.swing = null;
    state.active = true;
    speed.fill(0);
    model.load(state.side, state.kg);
    reachPose(state, goal, 0.027 * scale, feet);
    position.set(goal);
    model.locate();
  }
  function push(impulseNs, site = model.centers[1]) {
    model.prepare(state.gravity);
    model.push(site, impulseNs);
    model.locate();
  }
  function step() {
    state.time += dt;
    model.load(state.side, state.kg);
    model.locate();
    if (com.y < state.floor + 0.55 * scale || Math.abs(position[2]) > 1.3) state.fallen = true;
    const active = state.active && !state.fallen;
    if (!active) state.swing = null;
    const shift = state.belt * dt;
    state.travel += shift;
    for (const foot of feet) foot.z += shift;
    if (state.swing) {
      state.swing.from += shift;
      state.swing.to += shift;
    }
    const middle = (feet[0].z + feet[1].z) / 2;
    const support = middle + 0.027 * scale;
    const omega = Math.sqrt(Math.max(0.01, state.gravity) / Math.max(0.3, com.y - state.floor));
    let momentum = 0;
    for (let index = 0; index < model.links.length; index++) {
      const { kg, inertia } = model.links[index], center = model.centers[index];
      momentum += inertia * speed[index + 2] + kg * ((center.y - state.floor) * center.vz - (center.z - com.z) * center.vy);
    }
    const capture = com.z + (momentum / (com.kg * Math.max(0.3, com.y - state.floor)) - state.belt) / omega;
    const forward = capture > support;
    const end = forward ? Math.max(feet[0].z, feet[1].z) + model.ball : Math.min(feet[0].z, feet[1].z) + model.heel;
    const outside = (capture - end) * (forward ? 1 : -1);
    if (active && state.stepping && !state.swing && outside > 0.009 * scale && Math.abs(com.vz) < 1.45 * scale) {
      const index = (feet[0].z - feet[1].z) * (forward ? 1 : -1) <= 0 ? 0 : 1;
      const from = feet[index].z, other = feet[1 - index].z;
      const travel = Math.max(0.22 * scale, outside * Math.exp(omega * 0.46) + 0.13 * scale);
      const landing = other + (forward ? travel : -travel);
      state.swing = { index, from, to: clamp(landing, other - 0.48 * scale, other + 0.48 * scale), time: 0 };
    }
    if (state.swing) {
      const swing = state.swing, foot = feet[swing.index];
      swing.time += dt;
      const phase = Math.min(1, swing.time / 0.34);
      foot.z = swing.from + (swing.to - swing.from) * ease(phase);
      foot.y = 0.083 * scale * Math.sin(Math.PI * phase) ** 2;
      const landed = contacts[2 * swing.index].normalNs + contacts[2 * swing.index + 1].normalNs > 0;
      if (phase === 1 && (landed || swing.time > 0.6)) {
        state.swing = null;
        if (landed) state.steps++;
      }
    }
    if (active) {
      state.reaction += (clamp(com.vz / (0.52 * scale), -1, 1) - state.reaction) * dt * 9;
      state.reach = clamp(state.reach + (state.reaching ? 1 : -1) * dt / 0.82, 0, 1);
      state.aim.z += clamp(state.target.z - state.aim.z, -dt * scale, dt * scale);
      state.aim.y += clamp(state.target.y - state.aim.y, -dt * scale, dt * scale);
      reachPose(state, goal, support, feet);
    }
    model.prepare(state.gravity);
    supports.length = 0;
    for (let index = 0; index < 4; index++) {
      if (contacts[index].y <= state.floor + 0.004 * scale && (state.swing?.index !== Math.floor(index / 2) || state.swing.time >= 0.34)) supports.push(index);
    }
    if (active && supports.length) drive.track(goal, supports, state.floor, state.strength, state.disabled);
    else drive.torques.fill(0);
    model.advance(dt, state.floor, state.friction, state.belt);
  }
  reset();
  return Object.assign(state, { step, reset, push });
}
