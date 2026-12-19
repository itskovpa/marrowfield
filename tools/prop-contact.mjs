import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { muscleBalance } from '../src/motion/muscle-balance.mjs';
import { muscleGait } from '../src/motion/muscle-gait.mjs';
import { solidSphere } from '../src/physics/sphere.mjs';
import { sphereContacts } from '../src/physics/sphere-contact.mjs';

const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);
const near = (a, b, tol = 1e-8) => assert(Math.abs(a - b) < tol, a + ' expected near ' + b);
const magnitude = a => Math.hypot(...a);
function cone(impulse, normal, mu) {
  const [x, y, z] = impulse;
  const load = x * normal[0] + y * normal[1] + z * normal[2];
  const tangent = Math.hypot(x - load * normal[0], y - load * normal[1], z - load * normal[2]);
  assert(load >= -1e-10 && tangent <= load * mu + 1e-9);
  return load;
}
function bodyMomentum(model) {
  const sum = [0, 0, 0];
  for (const link of model.links) {
    for (let k = 0; k < 3; k++) sum[k] += link.kg * link.site.velocity[k];
  }
  return sum;
}

// Sum observed velocities before and after each tick. The two floor
// reactions and gravity are the only external impulses in these scenes.
function auditedStep(s) {
  const { model, dt, contacts: field } = s;
  const { prop, fromBody, fromFloor } = field;
  const before = bodyMomentum(model);
  const position = prop.position.slice(), velocity = prop.velocity.slice(), spin = prop.spin.slice();
  s.step();
  const after = bodyMomentum(model), floor = [0, 0, 0], vertical = [0, 1, 0];
  let overlap = 0;
  for (const p of model.probes) {
    cone(p.impulse, vertical, s.friction);
    for (let k = 0; k < 3; k++) floor[k] += p.impulse[k];
    const distance = Math.hypot(...prop.position.map((x, k) => x - p.position[k]));
    overlap = Math.max(overlap, prop.radius + p.radius - distance);
    assert(overlap < .001, p.link.name + ' overlapped by more than 1 mm');
  }
  assert(prop.position[1] > prop.radius - .001);
  cone(fromFloor, vertical, s.friction);
  const moment = [-prop.radius * fromFloor[2], 0, prop.radius * fromFloor[0]];
  for (const c of field.contacts) {
    near(magnitude(c.normal), 1);
    near(cone(c.impulse, c.normal, c.friction), c.normalImpulse);
    for (let k = 0; k < 3; k++) {
      const i = (k + 1) % 3, j = (k + 2) % 3;
      moment[k] += (c.point[i] - position[i]) * c.impulse[j] - (c.point[j] - position[j]) * c.impulse[i];
    }
  }
  for (let k = 0; k < 3; k++) {
    const gravity = k === 1 ? -dt * s.gravity : 0;
    const reaction = after[k] - before[k] - floor[k] - model.com.kg * gravity;
    const received = prop.kg * (prop.velocity[k] - velocity[k] - gravity) - fromFloor[k];
    near(reaction, -received);
    near(received, fromBody[k]);
    near(prop.inertia * (prop.spin[k] - spin[k]), moment[k]);
    near(prop.position[k] - position[k], dt * prop.velocity[k]);
  }
  return overlap;
}

function trial(kind, hz, side = 1) {
  const s = muscleBalance(body, hz), { model } = s;
  for (let i = 0; i < hz / 2; i++) s.step();
  const walking = ['walk', 'run', 'release'].includes(kind);
  if (walking) s.travel = muscleGait(s, kind === 'run' ? 'run' : 'walk');
  const x = { miss: 1, glance: .15, chest: 0, hand: .34 }[kind];
  const prop = solidSphere(walking ?
    { kg: .7, radius: .12, position: [.098, .12, 1.5] } :
    { kg: 2, radius: .115, position: [side * x, kind === 'hand' ? .82 : 1.26, .5], velocity: [0, 0, -3] });
  const field = s.contacts = sphereContacts(prop);
  let first, time, peakSpin = 0, released = false;
  const impulse = [0, 0, 0];
  const seconds = walking ? kind === 'run' ? 2.2 : 3.5 : .35;
  for (let tick = 0; tick < Math.round(hz * seconds); tick++) {
    if (kind === 'release' && first) {
      s.friction = 0;
      released = true;
    }
    auditedStep(s);
    peakSpin = Math.max(peakSpin, magnitude(prop.spin));
    for (let k = 0; k < 3; k++) impulse[k] += field.fromBody[k];
    if (!first && magnitude(field.fromBody) > 1e-8) {
      first = field.contacts.find(c => c.normalImpulse > 0).probe.link.name;
      time = tick / hz;
    }
  }
  if (kind === 'miss') {
    assert(!first);
    near(magnitude(impulse), 0);
    const alone = muscleBalance(body, hz);
    for (let i = 0; i < hz / 2 + Math.round(hz * seconds); i++) alone.step();
    assert.deepEqual(model.q, alone.model.q);
    assert.deepEqual(model.v, alone.model.v);
  } else {
    assert.equal(first, walking ? 'left:foot' : kind === 'hand' ? (side > 0 ? 'left:hand' : 'right:hand') : 'chest');
    assert(impulse[2] > 1 && peakSpin > 1);
    if (kind === 'glance' || kind === 'hand') assert(impulse[0] * side > .2);
    if (walking) assert(prop.position[2] > 2);
    if (kind === 'release') assert(released && s.bracing);
    else assert(!s.bracing && !s.fallen);
  }
  s.reset();
  near(magnitude(field.fromBody), 0);
  near(magnitude(field.fromFloor), 0);
  near(prop.position[2], walking ? 1.5 : .5);
  assert(!field.contacts.length && !s.travel);
  return { time, impulse, peakSpin };
}

for (const kind of ['miss', 'chest', 'glance', 'hand', 'walk', 'run', 'release']) {
  for (const side of ['glance', 'hand'].includes(kind) ? [1, -1] : [1]) {
    const a = trial(kind, 240, side), b = trial(kind, 480, side);
    if (kind === 'miss') continue;
    near(a.time, b.time, 1 / 240 + 1e-8);
    near(magnitude(a.impulse.map((x, k) => x - b.impulse[k])), 0, .2);
    console.log(kind, side, 'forward impulse at 240/480 Hz', a.impulse[2].toFixed(3), b.impulse[2].toFixed(3), 'N·s');
  }
}
// Remove hand friction 125 ms after launch while the sphere is still
// pressing into the hand. The dry floor never touches the sphere.
function handSlip(hz, side, slipTicks) {
  const s = muscleBalance(body, hz), grip = s.friction;
  for (let i = 0; i < hz / 2; i++) s.step();
  const prop = solidSphere({ kg: 2, radius: .115, position: [side * .34, .82, .5], velocity: [0, 0, -3] });
  const field = s.contacts = sphereContacts(prop);
  for (let i = 0; i < hz / 8; i++) auditedStep(s);
  const spin = prop.spin.slice();
  assert(magnitude(spin) > 1 && magnitude(field.fromBody) > 0);
  if (slipTicks) field.friction = 0;
  let load = 0;
  for (let i = 0; i < hz / 8; i++) {
    if (i === slipTicks) field.friction = .5;
    auditedStep(s);
    near(magnitude(field.fromFloor), 0);
    near(s.friction, grip);
    if (i < slipTicks) for (let k = 0; k < 3; k++) near(prop.spin[k], spin[k]);
    for (const c of field.contacts) if (c.normalImpulse > 0) {
      assert.equal(c.probe.link.name, side > 0 ? 'left:hand' : 'right:hand');
      load += cone(c.impulse, c.normal, i < slipTicks ? 0 : .5);
    }
  }
  assert(load > .2);
  near(magnitude(field.fromBody), 0);
  const finalSpin = magnitude(prop.spin);
  s.reset();
  near(field.friction, .5);
  return finalSpin;
}
for (const hz of [240, 480]) for (const side of [1, -1]) {
  const dry = handSlip(hz, side, 0), slip = handSlip(hz, side, hz / 8), restored = handSlip(hz, side, hz / 40);
  assert(dry > slip + 2 && restored > slip && restored < dry);
  console.log(hz, 'Hz hand', side, 'spin with grip / after slip / restored after 25 ms',
    dry.toFixed(3), slip.toFixed(3), restored.toFixed(3), 'rad/s');
}
console.log('Segment momentum, surface torque, unilateral force, friction cones, loss of grip and misses passed.');

// Separate solver invariants from trajectory agreement. Two falls may
// make different secondary contacts after the first impact.
function stress(kind, x, kg, grip, hz) {
  const s = muscleBalance(body, hz);
  for (let i = 0; i < .4 * hz; i++) s.step();
  const travel = kind === 'walk' || kind === 'run', low = travel || kind === 'foot';
  if (travel) s.travel = muscleGait(s, kind);
  const radius = kind === 'arm' ? .08 : .12;
  const prop = solidSphere({ kg, radius, position: [x, low ? radius : kind === 'arm' ? .8 : 1.26, travel ? 1.5 : .6],
    velocity: [0, 0, travel ? 0 : kind === 'arm' ? -5 : -7] });
  const field = s.contacts = sphereContacts(prop, .55);
  const seconds = kind === 'walk' ? 3.3 : kind === 'run' ? 2.5 : 1;
  let overlap = 0, first = -1;
  const net = [0, 0, 0], onset = [0, 0, 0];
  for (let i = 0; i < seconds * hz; i++) {
    if (!travel || i > (kind === 'walk' ? 2.4 : 1.65) * hz) s.friction = grip;
    overlap = Math.max(overlap, auditedStep(s));
    if (first < 0 && magnitude(field.fromBody) > 1e-8) first = i;
    for (let k = 0; k < 3; k++) {
      net[k] += field.fromBody[k];
      // Compare equal durations from first touch, including any
      // split impulse at the end of the first solver tick.
      if (first >= 0 && i - first < hz / 20) onset[k] += field.fromBody[k];
    }
  }
  return { overlap, touched: first >= 0, onset, net, braced: s.bracing };
}
if (process.argv.includes('--sweep')) {
  for (const kind of ['chest', 'arm', 'foot', 'walk', 'run']) {
    const offsets = kind === 'chest' ? [0, .12, .19, .25, .32, .4] : [0, .05, .1, .15, .2, .26];
    let pairs = 0, overlap = 0, braced = 0, hits = 0, early = 0, worst = 0;
    for (const x of offsets) for (const kg of [.2, .7, 3, 12]) for (const grip of [0, .85]) {
      const a = stress(kind, x, kg, grip, 240), b = stress(kind, x, kg, grip, 480);
      assert.equal(a.touched, b.touched);
      assert.equal(a.braced, b.braced);
      pairs++;
      if (a.braced) braced++;
      if (a.touched) hits++;
      early = Math.max(early, magnitude(a.onset.map((v, k) => v - b.onset[k])));
      worst = Math.max(worst, magnitude(a.net.map((v, k) => v - b.net[k])));
      overlap = Math.max(overlap, a.overlap, b.overlap);
    }
    console.log(kind, pairs, 'pairs,', hits, 'hits,', braced, 'braced, max overlap', (1000 * overlap).toFixed(3),
      'mm, largest impulse difference over first 50 ms', early.toFixed(3), 'N·s, including falls', worst.toFixed(3), 'N·s');
  }
}
