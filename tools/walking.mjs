import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { fallSurface, walkingFrames } from '../src/anatomy/walking.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { centroid } from '../src/physics/centroid.mjs';
import { locomotion } from '../src/motion/locomotion.mjs';
import { walkCycle } from './walk-cycle.mjs';

const dimensions = JSON.parse(await readFile('examples/lift.json', 'utf8')).body;
const body = buildBody(dimensions), rig = buildRig(body), skin = buildSkin(rig);
const cycle = await walkCycle(dimensions), collider = fallSurface(rig, cycle);
const delta = (first, last) => Math.hypot(...first.map((value, index) => value - last[index]));
const create = (hz = 240) => locomotion(body, hz, collider);
let worst = 0, drift = 0, maxFall = 0;
const pivots = new Set();

function inspect(state, recording = cycle) {
  const frames = walkingFrames(rig, state, recording);
  const { positions } = skin.deform(frames);
  let below = 0;
  for (let index = 1; index < positions.length; index += 3) below = Math.max(below, -positions[index]);
  if (state.fallen) {
    maxFall = Math.max(maxFall, below);
    return;
  }
  worst = Math.max(worst, below);
  for (const [index, foot] of state.feet.entries()) {
    const key = index ? 'right:' : 'left:';
    const hip = transform(frames[key + 'pelvis'], body.hip);
    const knee = transform(frames[key + 'thigh'], body.knee);
    const ankle = transform(frames[key + 'foot'], body.ankle);
    assert(delta(hip, transform(frames[key + 'thigh'], body.hip)) < 1e-8);
    assert(delta(knee, transform(frames[key + 'shin'], body.knee)) < 1e-8);
    assert(delta(ankle, transform(frames[key + 'shin'], body.ankle)) < 1e-8);
    assert(Math.abs(delta(hip, knee) - delta(body.hip, body.knee)) < 1e-8);
    assert(Math.abs(delta(knee, ankle) - delta(body.knee, body.ankle)) < 1e-8);
    if (!foot.planted) continue;
    if (foot.rock) {
      pivots.add(Math.sign(foot.rock));
      const contacts = state.support.points.filter(point => point.side === index);
      assert.equal(contacts.length, 2);
      for (const point of contacts) assert(point.along * foot.rock > 0);
    }
    const contact = transform(frames[key + 'foot'], [body.ankle[0], 0, foot.rock]);
    const expected = [foot.x + Math.sin(foot.yaw) * foot.rock, 0, foot.z + Math.cos(foot.yaw) * foot.rock];
    drift = Math.max(drift, delta(contact, expected));
  }
}

function tick(state) {
  const { mass, support, feet, dt, dynamics } = state;
  const before = feet.map(foot => [foot.x, foot.z, foot.yaw, foot.planted]);
  const { vx, vy, vz, wy, x, z } = mass;
  state.step();
  assert(Object.values(mass).every(Number.isFinite));
  if (state.fallen) return;
  let load = 0, fx = 0, fz = 0, yaw = 0, px = 0, pz = 0;
  for (const [index, foot] of feet.entries()) {
    const prior = before[index];
    if (foot.planted && prior[3]) {
      assert.equal(foot.x, prior[0]);
      assert.equal(foot.z, prior[1]);
      assert.equal(foot.yaw, prior[2]);
    }
  }
  for (const point of support.corners) {
    if (!feet[point.side].planted) assert.equal(point.normal, 0);
    if (!point.normal) continue;
    assert(point.normal > 0);
    assert(Math.hypot(point.fx, point.fz) <= state.friction * point.normal + 1e-8);
    load += point.normal;
    fx += point.fx;
    fz += point.fz;
    yaw += (point.z - z) * point.fx - (point.x - x) * point.fz;
    px += point.x * point.normal;
    pz += point.z * point.normal;
  }
  assert(load > 0 && Math.hypot(px / load - support.pressure.x, pz / load - support.pressure.z) < 1e-7);
  assert(Math.abs(mass.vx - vx - dt * fx / dynamics.kg) < 1e-8);
  assert(Math.abs(mass.vz - vz - dt * fz / dynamics.kg) < 1e-8);
  assert(Math.abs(mass.vy - vy - dt * (load / dynamics.kg - state.gravity)) < 1e-8);
  assert(Math.abs(mass.wy - wy - dt * yaw / dynamics.yawInertia) < 1e-8);
}

const free = centroid(body);
free.support.update([]);
free.advance(1 / 240, 9.81, 1, { height: 1 });
assert.equal(free.mass.vy, -9.81 / 240);
free.support.update([{ planted: true, x: 0, z: 0, yaw: 0, rock: 0.19 }]);
free.support.distribute(0.01, 0);
assert(Math.abs(free.support.pressure.x - 0.01) < 1e-8 && free.support.pressure.z === 0.19);
const idle = create();
for (let index = 0; index < 600; index++) tick(idle);
assert.equal(idle.steps, 0);
assert(Math.abs(idle.mass.vy) < 1e-6);
const ice = create();
ice.friction = 0;
ice.push(10, -5);
for (let index = 0; index < 48; index++) tick(ice);
assert(Math.abs(ice.mass.vx * ice.dynamics.kg - 10) < 1e-8);

function trial(hz, command, check) {
  const state = create(hz);
  state.steer(...command);
  const stance = new Set();
  for (let index = 0; index < 8 * hz; index++) {
    if (index === 5 * hz) state.steer(0);
    tick(state);
    assert(!state.fallen);
    if (check && index % 8 === 0) inspect(state);
    for (const [side, foot] of state.feet.entries()) if (!foot.planted) stance.add(side);
  }
  assert(stance.size === 2 && state.mode === 'Standing' && state.steps >= 8);
  assert(state.feet.every(foot => foot.planted && Math.abs(foot.pitch) < 1e-8));
  assert(Math.hypot(state.mass.vx, state.mass.vz) < 0.005);
  return state;
}
for (const command of [[1, 0, 0], [1.4, 0, 0], [-0.6, 0, 0], [0, 0, 0.22], [0, 0, -0.22], [0, 0.7, 0], [0.9, 0.7, 0], [0.9, 0.7, 0.22]]) {
  const first = trial(240, command, true), second = trial(480, command, false);
  const { x, z, yaw } = first.mass;
  assert(Math.hypot(x - second.mass.x, z - second.mass.z, yaw - second.mass.yaw) < 0.01);
  if (command[1]) assert(yaw > 2.5);
  else if (command[2]) assert(x * Math.sign(command[2]) > 1);
  else assert(z * Math.sign(command[0]) > 2);
  console.log(`Requested ${command.join(', ')}: ${first.steps} steps, final X ${x.toFixed(2)} m, Z ${z.toFixed(2)} m, yaw ${yaw.toFixed(2)} rad`);
}
assert(pivots.has(-1) && pivots.has(1), 'Expected both heel and toe support');
// Compare successive 60 Hz displacements, independent of orbit or rasterization.
for (const speed of [0.6, 0.9, 1, 1.1, 1.25, 1.4]) {
  const state = create();
  state.steer(speed);
  let prior, previous, hip = 0, knee = 0;
  for (let tick = 0; tick < 1400; tick++) {
    state.step();
    if (tick < 480 || tick % 4) continue;
    const pose = walkingFrames(rig, state, cycle);
    const next = [transform(pose.pelvis, [0, body.hip[1], 0])[1],
      ...['left:thigh', 'right:thigh'].map(key => transform(pose[key], body.knee)[2])];
    if (prior) {
      const change = next.map((value, i) => Math.abs(value - 2 * previous[i] + prior[i]));
      hip = Math.max(hip, change[0]);
      knee = Math.max(knee, change[1], change[2]);
    }
    prior = previous;
    previous = next;
  }
  console.log(speed, 'm/s, peak change in 60 Hz displacement (mm), hip and knees', (1000 * hip).toFixed(2), (1000 * knee).toFixed(2));
  assert(hip < (speed <= 1.1 ? 0.003 : 0.0045) && knee < 0.025);
}
for (let stop = 900; stop <= 1150; stop += 10) {
  const state = create();
  state.steer(0.9, 0.7, 0.22);
  for (let index = 0; index < stop + 800; index++) {
    if (index === stop) state.steer(0);
    state.step();
  }
  assert(!state.fallen && state.mode === 'Standing');
}
// Sweep a full stride. Braking and widening the stance before turning depend on support phase.
for (const speed of [0.35, 0.6, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4]) {
  for (const command of [[0], [speed, 0.7], [-0.6, 0.7, 0.22]]) {
    for (let change = 500; change < 800; change += 10) {
      const state = create();
      state.steer(speed);
      for (let index = 0; index < 2000; index++) {
        if (index === change) state.steer(...command);
        if (index === 1250) state.steer(0);
        state.step();
        const [left, right] = state.feet;
        assert(Math.hypot(left.x - right.x, left.z - right.z) > 0.105);
      }
      assert(!state.fallen && state.mode === 'Standing');
      if (command[1]) assert(state.mass.yaw > 0.6);
    }
  }
}
for (const [across, forward] of [[32, 0], [-32, 0], [0, 32], [0, -30], [23, 23], [-23, 23]]) {
  const state = create();
  state.push(across, forward);
  for (let index = 0; index < 960; index++) tick(state);
  assert(!state.fallen && state.catches === 1 && Math.hypot(state.mass.vx, state.mass.vz) < 0.005);
}
for (const [impulse, recover] of [[32, false], [70, true]]) {
  const state = create();
  state.recover = recover;
  state.push(impulse, 0);
  for (let index = 0; index < 960; index++) {
    tick(state);
    if (index % 4 === 0) inspect(state);
  }
  assert(state.fallen && state.mass.y < 0.4);
}
const moving = create();
const gentle = create();
gentle.steer(0.9, 0.18);
for (let index = 0; index < 2400; index++) tick(gentle);
assert(!gentle.fallen && Math.abs(gentle.mass.yaw - 9 * 0.18) < 0.1);
moving.steer(0.8);
for (let index = 0; index < 1800; index++) {
  if (index === 500) moving.push(-15, 0);
  if (index === 1180) moving.steer(0);
  tick(moving);
}
assert(!moving.fallen && moving.mass.x < -0.1);
const restart = create();
restart.push(32, 0);
for (let index = 0; index < 1200; index++) {
  if (index === 25) {
    assert.equal(restart.mode, 'Recovery step');
    restart.steer(0.75);
  }
  tick(restart);
  if (index % 12 === 0) inspect(restart, null);
}
assert(!restart.fallen && restart.catches === 1 && restart.mass.z > 2);
console.log(`Peak planted anchor drift ${(drift * 1000).toFixed(5)} mm, sampled skin below ground: walking ${(worst * 1000).toFixed(2)} mm, falls ${(maxFall * 1000).toFixed(2)} mm`);
assert(drift < 1e-7 && worst < 0.001 && maxFall < 0.001);

const live = create();
live.steer(0.9, 0.4);
const samples = [];
for (let frame = 0; frame < 900; frame++) {
  const start = performance.now();
  for (let index = 0; index < 4; index++) live.step();
  if (frame >= 100) samples.push(performance.now() - start);
}
assert(!live.fallen);
samples.sort((first, second) => first - second);
console.log(`4 physics ticks, excluding pose and drawing: median ${samples[400].toFixed(3)} ms, p95 ${samples[760].toFixed(3)} ms`);
