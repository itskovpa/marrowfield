import { articulatedFrames } from '../anatomy/articulation.mjs';
import { transform } from '../geometry/frame.mjs';
import { contactHull } from '../physics/support.mjs';
import { treeMomentum } from '../physics/segments.mjs';
import { muscleBalance } from './muscle-balance.mjs';
import { cushionedProfile, muscleGait, referenceProfile, strideProfiles } from './muscle-gait.mjs';
import { disturbanceSequence } from './disturbance.mjs';

// Lab tasks and readouts are separate from the force controller.
export function stance(rig, hz, { runningShoes = false } = {}) {
  const { body } = rig, state = muscleBalance(body, hz);
  const { model, dt, target, step, reset } = state;
  const neutral = target.slice(), mass = {}, feet = [{}, {}];
  const knees = ['left:shin', 'right:shin'].map(name => model.byName[name].joints[0].index);
  const momentum = treeMomentum(model);
  const soles = model.probes.filter(p => p.side != null).map(p => ({ p, side: p.side }));
  // N/m and N s/m per corner. Keep the same material through standing,
  // walking, braking and falls, including when drive is released.
  if (runningShoes) {
    const pad = { stiffness: 150000, damping: 400 };
    for (const { p } of soles) p.pad = pad;
  }
  const points = [], hull = [], pressure = {};
  const initial = model.com.position.slice();
  const control = { balance: { x: 0, z: 0 }, last: null, disturb, randomize, stopRandom() { sequence = null; } };
  let sequence, bend, movement, next, ready, loaded;
  function travel(gait, speed = strideProfiles[gait]?.speed) {
    if (state.bracing || state.fallen) return;
    if (gait && (!strideProfiles[gait] || !(speed > 0 && Number.isFinite(speed)))) throw new RangeError('Invalid gait');
    next = gait ? { gait, speed } : null;
    if (next) state.crouch = false;
    if (state.travel?.active) state.travel.stop();
    // A command just after braking must respect the same settling time
    // as one queued during the last swing.
    ready = Math.max(ready, state.time + bend / .4);
  }
  function sample() {
    const { rotation: r, com } = model;
    [mass.x, mass.y, mass.z] = com.position;
    [mass.vx, mass.vy, mass.vz] = com.velocity;
    mass.yaw = Math.atan2(r[2], r[10]);
    mass.roll = Math.atan2(-r[1], r[5]);
    mass.pitch = Math.atan2(r[9], r[5]);
    control.balance.x = mass.x - initial[0];
    control.balance.z = mass.z - initial[2];
    state.segmentFrames = articulatedFrames(rig, model);
    momentum.sample();
    for (let i = 0; i < feet.length; i++) {
      const frame = state.segmentFrames[model.feet[i].name], foot = feet[i];
      [foot.x, foot.y, foot.z] = transform(frame, body.ankle);
      foot.knee = model.q[knees[i]];
      foot.yaw = Math.atan2(frame[2], frame[10]);
      foot.planted = false;
    }
    let load = 0, left = 0;
    pressure.x = pressure.z = points.length = 0;
    for (const point of soles) {
      const { p, side } = point;
      if (p.impulse[1] <= 0) continue;
      feet[side].planted = true;
      point.x = p.position[0];
      point.z = p.position[2];
      point.fx = p.impulse[0] / dt;
      point.normal = p.impulse[1] / dt;
      point.fz = p.impulse[2] / dt;
      load += point.normal;
      if (!side) left += point.normal;
      pressure.x += point.normal * point.x;
      pressure.z += point.normal * point.z;
      points.push(point);
    }
    if (load) {
      pressure.x /= load;
      pressure.z /= load;
    }
    contactHull(points, hull);
    state.soleLoadN = load;
    state.flight = state.time > 0 && !model.probes.some(p => p.impulse[1] > 0);
    const moving = state.travel?.active && !state.bracing;
    if (moving && load > .2 * model.com.kg * state.gravity) {
      const side = left > .8 * load ? 0 : left < .2 * load ? 1 : null;
      if (side !== null && side !== loaded) {
        if (loaded !== null) {
          state.steps++;
          state.trail.push({ ...feet[side], index: side });
          if (state.trail.length > 12) state.trail.shift();
        }
        loaded = side;
      }
    }
    state.request = next ?? (moving && !state.travel.braking ? state.travel : null);
    state.mode = state.fallen ? 'Down' : !state.strength ? 'Relaxed' :
      state.bracing ? 'Bracing' : moving ? (state.travel.braking ? 'Braking' :
        state.travel.gait === 'walk' ? 'Muscle walk' : 'Muscle run') :
        next ? 'Preparing' : bend > .02 ? 'Knee bend' : 'Muscle balance';
  }
  function disturb(name, type, x, z) {
    const part = model.byName[name], size = Math.hypot(x, z);
    if (!part || !['move', 'push'].includes(type) || !Number.isFinite(size) ||
      size > (type === 'move' ? 1 : 100) + 1e-8) throw new RangeError('Invalid disturbance');
    if (!size || state.fallen) return false;
    const c = Math.cos(mass.yaw), s = Math.sin(mass.yaw);
    const across = c * x + s * z, forward = c * z - s * x;
    if (type === 'push') state.push(name, across, forward);
    else {
      // Project the requested direction onto the segment's joint axes.
      // Use the nearest upstream joint for directions a hinge cannot reach.
      const offset = new Float64Array(target.length);
      const { J } = part.site;
      if (name === 'pelvis') {
        for (const side of ['left:', 'right:']) {
          const [pitch, roll] = model.byName[side + 'thigh'].joints;
          offset[pitch.index] = .12 * forward;
          offset[roll.index] = (side === 'left:' ? -.1 : .1) * across;
        }
      } else {
        for (let link = part; link.parent; link = link.parent) {
          let length = 0;
          for (const { index: i } of link.joints) {
            offset[i] = J[0][i] * across + J[2][i] * forward;
            length += offset[i] ** 2;
          }
          if (length < .0001 * size ** 2) continue;
          const range = link.name.includes('humerus') ? 1.15 : link.name === 'chest' ? .26 : .48;
          for (const { index: i } of link.joints) offset[i] *= size * range / Math.sqrt(length);
          break;
        }
      }
      movement = { offset, start: state.time };
    }
    control.last = { name, type: type === 'move' ? 'Move' : 'Push', x, z, time: state.time };
    return true;
  }
  function randomize(seed, intensity) {
    sequence = disturbanceSequence(momentum.parts, disturb, seed, intensity);
  }
  function advance() {
    if (!state.fallen) sequence?.(dt);
    if (next && !state.travel?.active && !state.bracing && state.time >= ready) {
      const { gait, speed } = next;
      const profile = (runningShoes ? cushionedProfile : referenceProfile)(gait, speed, state.reference);
      state.travel = muscleGait(state, gait, speed, profile);
      next = loaded = null;
    }
    bend += Math.max(-.4 * dt, Math.min(.4 * dt, (state.crouch ? .4 : 0) - bend));
    target.set(neutral);
    target[1] -= (body.hip[1] - body.ankle[1]) * (Math.cos(.13) - Math.cos(.13 + bend));
    for (const side of ['left:', 'right:']) {
      target[model.byName[side + 'thigh'].joints[0].index] -= bend;
      target[model.byName[side + 'shin'].joints[0].index] += 2 * bend;
      target[model.byName[side + 'foot'].joints[0].index] -= bend;
    }
    if (movement) {
      const phase = (state.time - movement.start) / .86;
      if (phase >= 1) movement = null;
      else {
        const gain = Math.sin(Math.PI * phase) ** 2;
        for (const { index: i, min, max } of model.joints) {
          target[i] = Math.max(min, Math.min(max, target[i] + gain * movement.offset[i]));
        }
      }
    }
    if (state.goal) {
      const { joint, angle } = state.goal;
      target[joint.index] = Math.max(joint.min, Math.min(joint.max, angle));
    }
    const moving = state.travel?.active;
    step();
    if (moving && !state.travel.active) ready = state.time + .85;
    if (state.bracing) next = null;
    sample();
  }
  function restart() {
    reset();
    ready = .3;
    state.goal = control.last = movement = sequence = null;
    next = loaded = null;
    state.steps = 0;
    state.trail = [];
    bend = 0;
    state.crouch = false;
    sample();
  }
  restart();
  return Object.assign(state, { step: advance, reset: restart, travelTo: travel, control, momentum, mass, feet,
    support: { points, pressure, hull }, scale: body.scale });
}
