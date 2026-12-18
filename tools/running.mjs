import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { walkingFrames } from '../src/anatomy/walking.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { recoveryController } from '../src/motion/recovery.mjs';
import { locomotion } from '../src/motion/locomotion.mjs';
import { stepMetrics } from '../src/motion/step-metrics.mjs';

const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);
const rig = buildRig(body), skin = buildSkin(rig);
const create = hz => recoveryController(rig, null, {}, hz);
const near = (a, b, tol = 1e-8) => assert(Math.abs(a - b) <= tol, a + ' expected near ' + b);
const speed = m => Math.hypot(m.vx, m.vz);

for (const hz of [240, 480]) {
  for (const [gait, low, high] of [['walk', .1, 2.2], ['run', 1.5, 8]]) {
    const s = locomotion(body, hz), metrics = stepMetrics();
    let slower;
    for (const target of [low, 1.8, high, low]) {
      s.steer(target, 0, 0, gait);
      let air = false;
      const before = speed(s.mass);
      for (let i = 0; i < hz * 7; i++) {
        s.step();
        metrics.sample(s);
        assert(!s.fallen);
        if (!i) assert(Math.abs(speed(s.mass) - before) < .15);
        if (!s.support.points.length) air = true;
      }
      assert.equal(air, gait === 'run');
      const { cadence, speed: measured, contact } = metrics.values;
      near(measured, target, .12);
      assert(cadence > 0 && contact > 0);
      if (target === low) slower = { cadence, contact };
      if (target === high) {
        assert(cadence > slower.cadence && contact < slower.contact);
        if (gait === 'run') {
          assert(s.jump());
          for (let i = 0; !s.running.airborne || !s.running.jumping; i++) {
            s.step();
            assert(i < hz && !s.fallen);
          }
          const launch = speed(s.mass);
          s.steer(low, .7, 0, gait);
          for (let i = 0; i < .25 * hz; i++) {
            s.step();
            near(speed(s.mass), launch);
          }
        }
      }
    }
    s.steer(0);
    for (let i = 0; i < 3 * hz; i++) s.step();
    assert.equal(s.mode, 'Standing');
  }
}

function stride(hz, turn) {
  const s = create(hz), { mass, dt, dynamics, support } = s;
  s.standAt(1, -2, .4);
  assert(!s.jump());
  s.steer(2.7, turn);
  let launch, high = 0, flight = 0, recovered = false, previous, foot, contacts = 0;
  for (let i = 0; i < 8 * hz; i++) {
    if (i === 2 * hz) {
      assert(s.practice('jump'));
      assert(!s.jump());
    }
    if (i === 5 * hz) s.steer(0);
    const before = { ...mass };
    s.step();
    assert(!s.fallen);
    if (!s.running) continue;
    const { airborne, jumping } = s.running;
    const forces = [0, 0, 0];
    for (const p of support.points) {
      assert(p.normal >= 0 && Math.hypot(p.fx, p.fz) <= s.friction * p.normal + 1e-8);
      forces[0] += p.fx;
      forces[1] += p.normal;
      forces[2] += p.fz;
    }
    near(mass.vx - before.vx, dt * forces[0] / dynamics.kg);
    near(mass.vz - before.vz, dt * forces[2] / dynamics.kg);
    near(mass.vy - before.vy, dt * (forces[1] / dynamics.kg - s.gravity));
    assert.equal(s.feet.filter(f => f.planted).length, airborne ? 0 : 1);
    if (airborne) {
      assert.equal(support.points.length, 0);
      near(mass.x, before.x + before.vx * dt);
      near(mass.z, before.z + before.vz * dt);
      near(mass.y, before.y + (before.vy - .5 * s.gravity * dt) * dt);
      if (jumping) {
        launch ??= before;
        near(speed(mass), 2.7);
        high = Math.max(high, mass.y);
        flight += dt;
      }
    } else {
      const index = s.feet.findIndex(f => f.planted);
      if (index !== previous) {
        previous = index;
        foot = { ...s.feet[index] };
        contacts++;
      }
      if (!turn) {
        near(s.feet[index].x, foot.x);
        near(s.feet[index].z, foot.z);
      }
      if (launch && !recovered) {
        near(flight, .45);
        near(high - launch.y, s.gravity * flight ** 2 / 8);
        near(Math.hypot(before.x - launch.x, before.z - launch.z), 2.7 * flight);
        assert.equal(s.mode, 'Landing');
        recovered = true;
      }
    }
    if (i > hz && i < 5 * hz) assert(speed(mass) > 2.2);
  }
  assert(contacts >= 15 && recovered);
  assert.equal(s.mode, 'Standing');
  assert(s.feet.every(f => f.planted));
  near(speed(mass), 0);
  if (turn) assert(mass.yaw > 3);
  console.log(hz + ' Hz, turn', turn, 'rad/s, alternating contacts', contacts,
    'jump flight', flight.toFixed(3), 's, rise', (high - launch.y).toFixed(3), 'm');
  return mass;
}

function friction(hz, name) {
  // Repeat on the same controller so cached successful motion cannot
  // substitute for a fresh contact solve at the new friction setting.
  const s = create(hz);
  for (const grip of [.85, 0, .1, 'release']) {
    s.reset();
    s.standAt(1, -2, .7);
    s.friction = grip === 'release' ? .85 : grip;
    const start = { ...s.mass };
    assert(s.practice(name));
    let flight;
    for (let i = 0; i < hz * 4 && s.busy() && !s.fallen; i++) {
      s.step();
      const contact = s.aerial?.contact;
      if (contact) assert(Math.hypot(contact.ax, contact.az) <= s.friction * contact.normal + 1e-7);
      if (grip === 0) {
        near(s.mass.x, start.x);
        near(s.mass.z, start.z);
        near(speed(s.mass), 0);
      }
      if (s.aerial?.support === 'Airborne') {
        flight ??= { ...s.mass };
        if (grip === 'release') s.friction = 0;
        near(s.mass.vx, flight.vx);
        near(s.mass.vz, flight.vz);
      }
    }
    assert.equal(!!flight, grip === .85 || grip === 'release');
    if (grip === .85) assert.equal(s.mode, 'Standing');
    else {
      assert(s.lostGrip && s.fallen && !s.aerial && s.fall.response);
      if (grip === 'release') near(speed(s.mass), speed(flight));
      if (grip === .1) assert(speed(s.mass) > 0);
    }
  }
}

for (const turn of [0, .7]) {
  const a = stride(240, turn), b = stride(480, turn);
  near(a.x, b.x, turn ? .06 : .002);
  near(a.z, b.z, turn ? .06 : .002);
}
// Drop grip immediately before every tick across a whole stride, queued
// jump, loading, flight and landing. A flight already paid for may finish.
function releaseSweep(hz) {
  const rate = hz / 240;
  for (let release = 504 * rate; release < 858 * rate; release++) {
    const s = locomotion(body, hz);
    s.standAt(1, -2, .7);
    s.steer(2.7);
    for (let i = 0; i < release; i++) {
      if (i === 560 * rate) assert(s.jump());
      s.step();
    }
    assert(!s.fallen && s.running);
    const { mass, dt } = s, { vx, vz } = mass;
    s.friction = 0;
    assert(!s.jump());
    for (let i = 0; i <= .45 * hz && !s.fallen; i++) {
      const { x, y, z, vy } = mass;
      s.step();
      near(mass.vx, vx);
      near(mass.vz, vz);
      near(mass.x, x + vx * dt);
      near(mass.z, z + vz * dt);
      if (!s.fallen) {
        assert(s.running.airborne && !s.running.queued && !s.support.points.length);
        near(mass.vy, vy - s.gravity * dt);
        near(mass.y, y + (vy - .5 * s.gravity * dt) * dt);
      }
    }
    assert(s.fallen && s.lostGrip && !s.running && !s.jumpQueued);
  }
}

for (const hz of [240, 480]) {
  for (const name of ['frontFlip', 'backFlip']) friction(hz, name);
  releaseSweep(hz);
  for (const queued of [true, false]) {
    const s = create(hz);
    s.steer(2.7);
    if (queued) assert(s.jump());
    s.friction = 0;
    assert(!s.jump());
    for (let i = 0; i < hz; i++) {
      s.step();
      assert(!s.fallen && !s.running && !s.jumpQueued && !s.steps);
      near(speed(s.mass), 0);
      near(s.mass.y, s.dynamics.height);
    }
    assert(s.runBlocked);
    s.friction = .85;
    s.step();
    assert(!s.running && !s.jumpQueued);
    s.steer(2.7);
    s.step();
    assert(s.running && !s.runBlocked);
  }
  for (const command of ['hold', 'jump', 'stop', 'queued']) {
    const s = create(hz);
    s.steer(2.7);
    for (let i = 0; i < hz; i++) s.step();
    const { vx, vz } = s.mass;
    if (command === 'queued') assert(s.jump());
    s.friction = 0;
    if (command === 'stop') s.steer(0);
    if (command === 'jump') assert(!s.practice('jump'));
    s.autoRise = command === 'jump';
    const ticks = s.autoRise ? 2 * hz : hz / 4;
    for (let i = 0; i < ticks; i++) {
      s.step();
      near(s.mass.vx, vx);
      near(s.mass.vz, vz);
      assert(!s.running?.jumping && !s.actionFrames);
    }
    assert(s.lostGrip && s.fallen && s.fall.response);
  }
  for (const mu of [.05, .45]) {
    const s = locomotion(body, hz);
    s.steer(2.7);
    for (let i = 0; i < hz; i++) s.step();
    s.friction = mu;
    for (let i = 0; i < hz; i++) s.step();
    assert.equal(s.lostGrip, mu === .05);
  }
}
console.log('Zero grip blocks new strides and jumps, preserves flight and sliding, and prevents both travelling flips.');

// Pose and skin are checked separately from the point-mass physics.
for (const velocity of [2.7, 3.2]) {
  const s = create(240);
  s.steer(velocity);
  let prior, older, hip = 0, knee = 0, floor = 0;
  for (let i = 0; i < 1250; i++) {
    if (i === 560) assert(s.jump());
    s.step();
    if (i % 4) continue;
    const frames = walkingFrames(rig, s);
    const row = [transform(frames.pelvis, [0, body.hip[1], 0])[1]];
    for (const side of ['left:', 'right:']) {
      const p = transform(frames[side + 'shin'], body.knee);
      const q = transform(frames[side + 'thigh'], body.knee);
      assert(Math.hypot(...p.map((x, j) => x - q[j])) < 1e-6);
      row.push(p[2]);
    }
    if (older) {
      const change = row.map((v, j) => Math.abs(v - 2 * prior[j] + older[j]));
      hip = Math.max(hip, change[0]);
      knee = Math.max(knee, change[1], change[2]);
    }
    older = prior;
    prior = row;
    const vertices = skin.deform(frames).positions;
    for (let j = 1; j < vertices.length; j += 3) floor = Math.min(floor, vertices[j]);
  }
  console.log(velocity, 'm/s, 60 Hz hip and knee second differences, intrusion (mm)',
    ...[hip, knee, -floor].map(v => (v * 1000).toFixed(2)));
  assert(hip < .012 && knee < .045 && floor > -.001);
}

const s = create(240);
s.steer(1);
for (let i = 0; i < 540; i++) s.step();
s.steer(2.7);
assert(s.jump());
let jumped = false;
for (let i = 0; i < 800; i++) {
  s.step();
  if (s.running?.jumping) jumped = true;
}
assert(jumped && s.running && speed(s.mass) > 2);
s.steer(1);
for (let i = 0; i < 1100; i++) s.step();
assert.equal(s.mode, 'Walking');
