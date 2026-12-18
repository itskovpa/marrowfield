import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { stance } from '../src/motion/stance.mjs';
import { strideProfiles } from '../src/motion/muscle-gait.mjs';
import { evaluateStride } from '../src/training/stride.mjs';
import { courseRunner } from '../src/training/course.mjs';

const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);
const rig = buildRig(body);
const near = (a, b, tol) => assert(Math.abs(a - b) < tol, a + ' expected near ' + b);
const run = (s, seconds) => { for (let i = 0; i < Math.round(seconds / s.dt); i++) s.step(); };

function journey(gait, hz) {
  const s = stance(rig, hz), { model, momentum } = s;
  s.travelTo(gait);
  let forward = 0, sideways = 0, braking = 0, propulsion = 0;
  let flight = 0, double = 0, gap = 0, longest = 0, start, swing = 0;
  for (let i = 0; i < 10 * hz; i++) {
    if (i === 3 * hz) start = s.mass.z;
    s.step();
    assert(!s.bracing && !s.fallen);
    for (const p of model.probes) {
      const [x, y, z] = p.impulse;
      assert(y >= 0 && Math.hypot(x, z) <= s.friction * y + 1e-8);
      forward += z;
      sideways += x;
      if (i >= 3 * hz) {
        braking -= Math.min(z, 0);
        propulsion += Math.max(z, 0);
      }
    }
    near(momentum.linear[2], forward, 1e-7);
    near(momentum.linear[0], sideways, 1e-7);
    if (i < 3 * hz) continue;
    assert(model.probes.every(p => p.side != null || p.impulse[1] === 0));
    if (s.feet.every(f => f.planted)) double++;
    if (s.flight) {
      gap++;
      flight++;
      longest = Math.max(longest, gap);
    } else gap = 0;
    swing = Math.max(swing, Math.abs(model.q[model.byName['left:humerus'].joints[1].index] -
      model.q[model.byName['right:humerus'].joints[1].index]));
  }
  const speed = (s.mass.z - start) / 7;
  near(speed, strideProfiles[gait].speed, .025);
  assert(braking > 5 && propulsion > 5 && swing > .15);
  assert(s.steps > 14 && s.trail.some(f => f.index) && s.trail.some(f => !f.index));
  if (gait === 'walk') assert(!flight && double > hz * .2);
  else assert(flight > hz * .6 && longest > hz * .025);
  const position = s.mass.z;
  s.travelTo(null);
  run(s, 3.5);
  assert(!s.bracing && !s.travel.active && s.feet.every(f => f.planted));
  assert(s.mass.z > position + .1);
  near(s.mass.vz, 0, .01);
  console.log(gait, hz, 'Hz', speed.toFixed(3), 'm/s, flight', (flight / hz).toFixed(3), 's over 7 s, stopped upright');
  return position;
}
for (const gait of ['walk', 'run']) {
  near(journey(gait, 240), journey(gait, 480), .03);
  for (const test of ['ice', 'release', 'relax']) {
    const s = stance(rig);
    if (test === 'ice') s.friction = 0;
    s.travelTo(gait);
    run(s, 3);
    const previous = s.momentum.linear[2];
    if (test === 'ice') near(previous, 0, 1e-7);
    else assert(previous > 30);
    if (test === 'relax') s.strength = 0;
    else s.friction = 0;
    run(s, 3);
    if (test !== 'relax') near(s.momentum.linear[2], previous, 1e-7);
    assert(s.fallen && s.mass.y < .5);
    s.reset();
    assert(!s.request && !s.travel && !s.steps && !s.trail.length);
  }
  const s = stance(rig);
  s.travelTo(gait);
  run(s, 5);
  const next = gait === 'walk' ? 'run' : 'walk';
  s.travelTo(next);
  run(s, 9);
  assert(!s.bracing && s.travel.active && s.travel.gait === next);
}
assert(evaluateStride(body, 'run', strideProfiles.run, { hz: 480, seconds: 9, push: -1 }).completed);
assert(!evaluateStride(body, 'run', strideProfiles.run, { friction: 0 }).completed);
const lane = { x: 2, y: 1, z: 3, yaw: Math.PI / 2, distance: 7, brakeM: 1.16, gait: 'run' };
const flat = { height: () => 1, blocked: () => false };
for (const distance of [5.5, 8, 9.5]) {
  const result = courseRunner(body, flat, { ...lane, distance }).advance(2400);
  assert.equal(result.status, 'stopped');
  near(result.remaining, 0, .05);
}
for (const [world, status] of [[flat, 'stopped'], [{ ...flat, blocked: x => x > 3 }, 'blocked'],
  [{ ...flat, height: x => x < 3 ? 1 : undefined }, 'uneven']]) {
  const runner = courseRunner(body, world, lane);
  const result = runner.advance(2400);
  assert.equal(result.status, status);
  if (status === 'stopped') near(result.x, lane.x + lane.distance, .05);
  else assert(result.progress < 1.3);
  const time = result.time;
  assert.equal(runner.advance().time, time);
}
console.log('Floor impulse, alternating loads, grip loss, relaxation, gait transitions and held-out push passed');
