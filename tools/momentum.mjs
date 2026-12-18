import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { compose, rotate, transform } from '../src/geometry/frame.mjs';
import { recoveryController } from '../src/motion/recovery.mjs';
import { segmentMotion } from '../src/physics/segments.mjs';

const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);
const rig = buildRig(body);
const create = hz => recoveryController(rig, null, {}, hz);
const near = (x, y, eps = 1e-7) => assert(Math.abs(x - y) < eps, x + ' expected near ' + y);
const { segmentFrames: frames, dt, dynamics } = create(240);
const m = segmentMotion(body, dynamics.kg);
m.sample(frames);
assert.equal(m.parts.length, 15);
near(m.parts.reduce((sum, p) => sum + p.kg, 0), m.kg);
near(m.center[0], 0);
const shift = [2, -.5, 1.2];
const moved = Object.fromEntries(Object.entries(frames).map(([name, f]) => {
  const copy = f.slice();
  shift.forEach((v, j) => copy[4 * j + 3] += v * dt);
  return [name, copy];
}));
m.sample(moved, dt);
for (let j = 0; j < 3; j++) {
  for (const p of m.parts) near(p.velocity[j], shift[j]);
  near(m.linear[j], shift[j] * m.kg);
  near(m.angular[j], 0);
}

const hand = m.parts.find(p => p.name === 'left:hand');
const spin = rotate([0, 0, 1], .1, hand.position);
m.sample({ ...moved, [hand.name]: compose(spin, moved[hand.name]) }, dt);
near(Math.hypot(...m.linear), 0);
assert(hand.spin[2] > 0);
near(m.angular[2], hand.spin[2]);
const I = m.inertia.slice();
moved[hand.name][3] += .2;
m.sample(moved);
assert(m.inertia[8] > I[8]);

for (const hz of [240, 480]) {
  const state = create(hz);
  // A chest push delivers r cross J even when the inertia has off-diagonal terms.
  state.steer(2.7);
  for (let i = 0; i < hz; i++) state.step();
  const mass = state.mass, before = [mass.wx, mass.wy, mass.wz];
  state.push(12, 4, .25);
  const dw = [mass.wx, mass.wy, mass.wz].map((w, j) => w - before[j]);
  for (let j = 0; j < 3; j++) {
    near(dw.reduce((sum, w, k) => sum + w * state.momentum.inertia[3 * j + k], 0), [1, 0, -3][j]);
  }

  for (const key of [1.5, 8, 'jump', 'hopLeft', 'frontFlip', 'backFlip']) {
    const s = create(hz), running = typeof key === 'number';
    if (running) s.steer(key);
    else assert(s.practice(key));
    let prior, previousCenter, inverted = 0, count = 0, jumped = false;
    for (let i = 0; i < hz * 4; i++) {
      if (running && i === hz * 3) assert(s.jump());
      s.step();
      const p = s.momentum;
      for (let j = 0; j < 3; j++) {
        if (previousCenter) near(p.linear[j], p.kg * (p.center[j] - previousCenter[j]) * hz);
        near(p.angular[j], p.parts.reduce((sum, part) => sum + part.angular[j], 0));
      }
      previousCenter = p.center.slice();
      if (!s.running?.airborne && s.aerial?.support !== 'Airborne') {
        prior = null;
        if (!running && !s.busy()) break;
        continue;
      }
      if (s.running?.jumping) jumped = true;
      if (s.segmentFrames.pelvis[5] < -.9) inverted++;
      // A difference spanning release may still include a ground reaction.
      if (prior?.full) {
        for (let j = 0; j < 3; j++) near(p.angular[j], prior.angular[j]);
        for (let j = 0; j < 3; j++) {
          near(p.linear[j] - prior.linear[j], j === 1 ? -s.gravity * p.kg / hz : 0);
        }
        if (key === 'frontFlip') assert(p.angular[0] > 40);
        if (key === 'backFlip') assert(p.angular[0] < -40);
        count++;
      }
      prior = { angular: p.angular.slice(), linear: p.linear.slice(), full: !!prior };
    }
    assert(count > hz * .2 && !s.fallen);
    if (running) assert(jumped);
    if (String(key).endsWith('Flip')) assert(inverted > .03 * hz);
  }

  function trial(at, adaptive) {
    const s = create(hz);
    s.adaptive = adaptive;
    s.steer(2.7);
    let roll = 0, landing;
    for (let i = 0; i < at + hz; i++) {
      if (i === at) s.push(20, 0);
      s.step();
      if (s.fallen) return null;
      if (at === 558 * hz / 240 && i === 560 * hz / 240) near(s.mass.vx, 20 / s.momentum.kg);
      for (const point of s.support.points) {
        assert(Math.hypot(point.fx, point.fz) <= s.friction * point.normal + 1e-7);
      }
      if (i >= at) roll += s.mass.roll ** 2;
      if (s.steps === 7 && landing == null) {
        const ankle = transform(s.segmentFrames['right:foot'], body.ankle);
        const foot = s.feet[1];
        const anchor = transform(s.segmentFrames['right:foot'], [body.ankle[0], 0, foot.rock]);
        near(anchor[0], foot.x + foot.rock * Math.sin(foot.yaw));
        near(anchor[2], foot.z + foot.rock * Math.cos(foot.yaw));
        landing = ankle[0] - s.mass.x;
      }
    }
    return { roll, landing };
  }
  let control = 0, adaptive = 0, failures = 0;
  for (let tick = 504; tick < 588; tick += 6) {
    const off = trial(tick * hz / 240, false), on = trial(tick * hz / 240, true);
    assert(on);
    if (!off) { failures++; continue; }
    control += off.roll;
    adaptive += on.roll;
    if (tick === 552) assert(on.landing - off.landing > .01 && on.roll < off.roll);
  }
  assert(failures === 1 && adaptive < .97 * control);
  console.log(hz + ' Hz, 14 push timings, 1 fall with feedback off, 0 with it on, ' +
    (100 * (1 - Math.sqrt(adaptive / control))).toFixed(2) + '% less RMS roll in completed trials');

  for (const enabled of [false, true]) {
    const s = create(hz);
    s.adaptive = enabled;
    s.friction = 0;
    s.steer(2.7);
    s.step();
    assert(!s.running && !s.jump());
    s.friction = .3;
    s.steer(2.7, .7);
    for (let i = 0; i < 3 * hz; i++) s.step();
    assert.equal(!!s.running, enabled);
    if (!enabled) continue;
    assert(Math.hypot(s.mass.vx, s.mass.vz) > 2);
    const { vx, vz } = s.mass;
    s.friction = 0;
    for (let i = 0; i < hz; i++) {
      s.step();
      near(s.momentum.linear[0], vx * s.momentum.kg, 1e-4);
      near(s.momentum.linear[2], vz * s.momentum.kg, 1e-4);
    }
    assert(s.fallen);
  }
}
console.log('Segment translation, spin, impulse, flight, inversion, feedback and sliding passed');
