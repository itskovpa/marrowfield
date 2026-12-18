import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { standingFrames } from '../src/anatomy/standing.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { balanceController } from '../src/motion/balance.mjs';
import { reachTiming } from './reach-timing.mjs';

const dimensions = JSON.parse(await readFile('examples/lift.json', 'utf8')).body;
const body = buildBody(dimensions), rig = buildRig(body);
const timing = await reachTiming(dimensions);
const skin = buildSkin(rig);
const weight = state => state.model.contacts.reduce((sum, site) => sum + site.normalNs, 0) / state.dt;
function run(state, seconds, inspect = false) {
  let lift = 0, slip = 0, penetration = 0, surface = 0;
  const { model } = state;
  for (let tick = 0; tick < Math.round(seconds / state.dt); tick++) {
    state.step();
    assert(model.position.every(Number.isFinite));
    if (inspect && tick % 4 === 3) {
      const { positions } = skin.deform(standingFrames(rig, state));
      for (let offset = 1; offset < positions.length; offset += 3) surface = Math.max(surface, -positions[offset]);
    }
    assert.equal(model.force[0], model.free[0]);
    assert.equal(model.force[1], model.free[1]);
    let moment = 0;
    for (let index = 2; index < model.force.length; index++) moment += model.force[index] - model.free[index];
    assert(Math.abs(moment) < 1e-8, 'Net motor torque on free body');
    for (const site of model.contacts) {
      assert(site.normalNs >= 0);
      assert(Math.abs(site.tangentNs) <= state.friction * site.normalNs + 1e-9);
      penetration = Math.max(penetration, site.radius - site.y);
    }
    lift = Math.max(lift, model.feet[0].y);
    slip = Math.max(slip, Math.abs(model.feet[1].z));
  }
  if (inspect) {
    console.log(`Sampled skin below floor: ${(surface * 1000).toFixed(1)} mm worst`);
    assert(surface < 0.01);
  }
  return { lift, slip, penetration };
}

function stand(hz = 240, profile = timing) {
  const state = balanceController(body, hz, profile);
  run(state, 0.5);
  assert(Math.abs(weight(state) - state.model.com.kg * state.gravity) < 0.1);
  assert(Math.abs(state.model.com.vz) < 1e-4);
  return state;
}
const free = stand();
free.model.position[1] += 0.5;
run(free, 0.2);
assert(Math.abs(free.model.com.vy + 0.2 * free.gravity) < 0.001 && weight(free) === 0);
const passive = stand();
passive.active = false;
run(passive, 2.5, true);
assert(passive.fallen && passive.model.com.y < 0.45);
const weak = stand();
weak.push(12);
run(weak, 2.5);
assert(!weak.fallen && weak.steps === 0 && Math.abs(weak.model.com.vz) < 0.005);
for (const [impulse, stepping] of [[32, false], [80, true]]) {
  const state = stand();
  state.stepping = stepping;
  state.push(impulse);
  run(state, 3.5, !stepping);
  assert(state.fallen && state.model.com.y < 0.45);
}
for (const impulse of [32, -30]) {
  const results = [240, 480].map(hz => {
    const state = stand(hz), { com } = state.model;
    const previous = com.vz;
    state.push(impulse);
    assert(Math.abs((com.vz - previous) * com.kg - impulse) < 1e-7);
    const { lift, slip, penetration } = run(state, 3.5, hz === 240 && impulse > 0);
    assert(!state.fallen && state.steps === 1 && com.y > 0.9 && Math.abs(com.vz) < 0.005);
    assert(lift > 0.035 && slip < 0.01 && penetration < 0.003);
    assert(state.model.feet[0].z * Math.sign(impulse) > 0.35);
    console.log(`${impulse} N·s at ${hz} Hz: one step, ${(lift * 1000).toFixed(1)} mm lift, ${(slip * 1000).toFixed(1)} mm stance drift`);
    return com;
  });
  assert(Math.hypot(results[0].z - results[1].z, results[0].y - results[1].y) < 0.002);
}
for (const side of ['left', 'right']) {
  for (const kg of [0, 4]) {
    const state = stand(), { model } = state;
    const neutral = model.position.slice();
    state.side = side;
    state.kg = kg;
    state.reaching = true;
    const { slip } = run(state, 2);
    assert(!state.fallen && slip < 0.004 && !state.steps);
    assert(Math.abs(weight(state) - (72.2 + kg) * state.gravity) < 0.1);
    const palm = transform(standingFrames(rig, state)[side + ':hand'], [0, -body.palmM, 0]);
    const error = Math.hypot(palm[2] - state.target.z, palm[1] - state.target.y);
    assert(error < (kg ? 0.015 : 0.002));
    for (const index of [0, 2, 3, 4, 5, 7, 9, 12]) assert(Math.abs(model.position[index] - neutral[index]) > 0.01);
    console.log(`${side} reach with ${kg} kg: ${(error * 1000).toFixed(1)} mm rendered palm error`);
    state.reaching = false;
    run(state, 2);
    assert(!state.fallen && Math.abs(model.position[3] - neutral[3]) < 0.001);
  }
}
const far = stand();
far.target = { z: 0.89, y: 1.75 };
far.reaching = true;
run(far, 2);
assert(far.model.hands[1].z < 0.85 && !far.fallen);
const belt = stand();
belt.belt = -0.36;
run(belt, 0.55);
belt.belt = 0;
run(belt, 3);
assert(!belt.fallen && belt.model.com.z < -0.1);
const ice = stand();
ice.friction = 0;
ice.push(12);
run(ice, 0.2);
assert(ice.model.com.vz > 0.15);
if (timing) {
  const recorded = stand(), baseline = stand(240, null);
  for (const state of [recorded, baseline]) {
    state.reaching = true;
    run(state, 0.48);
  }
  assert(Math.abs(recorded.model.position[8] - baseline.model.position[8]) > 0.1);
  console.log('CMU timing changes the forearm trajectory');
}
const profile = stand();
const costs = [];
for (let frame = 0; frame < 600; frame++) {
  profile.reaching = frame % 180 < 90;
  const start = performance.now();
  for (let tick = 0; tick < 4; tick++) profile.step();
  costs.push(performance.now() - start);
}
costs.sort((first, second) => first - second);
console.log(`4 physics ticks, no rendering: median ${costs[300].toFixed(3)} ms, p95 ${costs[570].toFixed(3)} ms`);
