import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { muscleBalance } from '../src/motion/muscle-balance.mjs';
import { muscleSidestep } from '../src/motion/muscle-gait.mjs';
import { trainedBypass } from '../src/training/corridor.mjs';
import { changingGate } from '../src/training/gates.mjs';
import { navigator } from '../src/training/navigation.mjs';

const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);

function stepAside(shift, hz, grip = .85, interrupt = Infinity) {
  const state = muscleBalance(body, hz), { model } = state;
  state.friction = grip;
  for (let i = 0; i < .3 * hz; i++) state.step();
  const start = model.com.position.slice();
  const weight = model.com.kg * state.gravity;
  let impulse = model.com.kg * model.com.velocity[0], slip = 0, leading = null;
  state.travel = muscleSidestep(state, shift);
  const duration = Math.abs(shift) > .6 ? 8 : 5;
  for (let i = 0; i < duration * hz; i++) {
    if (i === Math.round(interrupt * hz)) state.travel.stop();
    state.step();
    let load = 0;
    for (const p of model.probes) {
      impulse += p.impulse[0];
      if (p.side == null) continue;
      load += p.impulse[1] * hz;
      slip += p.impulse[1] * Math.hypot(p.velocity[0], p.velocity[2]) / weight;
    }
    assert(Math.abs(impulse - model.com.kg * model.com.velocity[0]) < 1e-6);
    if (!grip) continue;
    assert(!state.bracing && load > 0 && load < 2.2 * weight);
    const left = model.feet[0].site.position, right = model.feet[1].site.position;
    assert(left[0] - right[0] > .16);
    if (leading === null && Math.abs(left[1] - right[1]) > .015) leading = left[1] > right[1] ? 1 : -1;
  }
  const travel = model.com.position[0] - start[0];
  if (!grip) {
    assert(Math.abs(impulse) < 1e-6 && Math.abs(travel) < 1e-10 && state.fallen);
    return;
  }
  assert.equal(leading, Math.sign(shift));
  if (Number.isFinite(interrupt)) {
    // Both warnings allow stopping after pair two. At 0.8 s the
    // trailing foot is still finishing the first pair.
    assert(Math.abs(travel - 2 * shift / 8) < .003);
  } else assert(Math.abs(travel - shift) < .003);
  assert(Math.abs(model.com.position[2] - start[2]) < .01);
  assert(!state.travel.active && slip < Math.max(.004, Math.abs(shift) * .005));
}

// An independently moving clearance proxy overtakes from behind. Its
// identity and positions are observable. The controller never gets speed.
function pass(across, behind, observe, hz) {
  const actor = { id: 1, x: -behind, y: 0, z: -across };
  const actors = [actor];
  const lane = { x: 0, y: 0, z: 0, yaw: Math.PI / 2, gait: 'walk', distance: 8, brakeM: .94, hz };
  const world = {
    height: () => 0,
    traffic: observe ? () => actors : undefined,
    blocked: (x, y, z, radius) => Math.hypot(actor.x - x, actor.z - z) < radius + .35,
  };
  const agent = navigator(body, world, lane, trainedBypass);
  const { result } = agent;
  let minimum = Infinity;
  for (let i = 0; result.status === 'moving'; i++) {
    if (i % (hz / 30) === 0) actor.x = -behind + result.time * 1.75;
    agent.advance();
    minimum = Math.min(minimum, Math.hypot(actor.x - result.x, actor.z - result.z));
  }
  if (result.status === 'stopped') {
    // At least 1 cm spare in the short warning case, 2 cm otherwise.
    assert(minimum > (behind === 2 ? .71 : .72));
    assert(Math.abs(result.remaining) < .05 && Math.abs(result.across) < .01);
    assert.deepEqual(agent.actions.map(a => a.type), ['sidestep', 'return']);
    assert(Math.abs(agent.actions[0].time - .3) < 1e-8);
    assert.equal(agent.actions[0].side, -Math.sign(across));
  }
  return result.status;
}

// The forward lane stays reserved by another agent. A faster traveler
// approaches from behind during the hold and must clear the stationary
// walker before the walker is released.
function heldPass(hz, side) {
  const actor = { id: 1, x: side * .46, y: 0, z: -2.9 };
  const lane = { x: 0, y: 0, z: 0, distance: 4, brakeM: .94, hz };
  const world = {
    height: () => 0, traffic: () => [actor],
    blocked: (x, y, z, radius) => Math.hypot(actor.x - x, actor.z - z) < radius + .35,
  };
  const agent = navigator(body, world, lane, trainedBypass);
  const { result, state } = agent;
  let minimum = Infinity;
  for (let tick = 0; result.status === 'moving'; tick++) {
    if (tick % (hz / 30) === 0) actor.z = -2.9 + tick / hz * 1.84;
    const hold = tick < 4 * hz;
    agent.command(hold);
    state.step();
    agent.measure();
    if (hold) assert(Math.abs(result.progress) < .02);
    minimum = Math.min(minimum, Math.hypot(actor.x - result.x, actor.z - result.z));
  }
  assert.equal(result.status, 'stopped');
  assert(minimum > .7 && Math.hypot(result.remaining, result.across) < .08);
  assert.deepEqual(agent.actions.map(a => a.type), ['wait', 'sidestep', 'return']);
  assert.equal(agent.actions[1].side, -side);
  assert(agent.actions[2].time >= 4 - 1e-8);
}

// A target across the lane must not steer the mass once traction goes.
function loseGrip(side, hz) {
  const scene = changingGate('redirect', side);
  const agent = navigator(body, scene.world, { ...scene.lane, hz }, trainedBypass);
  const { state, result } = agent, { com } = state.model;
  for (let i = 0; i < 300; i++) {
    scene.tick(result.time);
    agent.advance(hz / 30);
  }
  const x = com.position[0], vx = com.velocity[0], start = result.time;
  assert(state.travel.sideStepM * side < 0 && vx * side < -.1);
  state.friction = 0;
  for (let i = 0; result.status === 'moving'; i++) {
    if (i % (hz / 30) === 0) scene.tick(result.time);
    agent.advance();
    assert(Math.abs(com.velocity[0] - vx) < 1e-8);
    assert(Math.abs(com.position[0] - x - vx * (result.time - start)) < 1e-8);
  }
  assert.equal(result.status, 'fell');
}

for (const hz of [240, 480]) {
  for (const side of [-1, 1]) heldPass(hz, side);
  for (const side of [1, -1]) loseGrip(side, hz);
  stepAside(.18, hz);
  stepAside(-.6, hz);
  stepAside(1.95, hz);
  stepAside(-1.95, hz, .85, .8);
  stepAside(1.95, hz, .85, 1);
  stepAside(.32, hz, 0);
  assert.equal(pass(.45, 3.6, true, hz), 'stopped');
  assert.equal(pass(.6, 2, true, hz), 'stopped');
  assert.equal(pass(-.27, 5.1, true, hz), 'stopped');
}
assert.equal(pass(.45, 3.6, false, 240), 'blocked');
assert.equal(pass(.15, .95, true, 240), 'blocked');
console.log('Outside foot leads, steady support, frictionless momentum, passing and late warning passed');
