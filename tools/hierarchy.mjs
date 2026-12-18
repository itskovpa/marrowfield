import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { recoveryController } from '../src/motion/recovery.mjs';

const rig = buildRig(buildBody(JSON.parse(await readFile('examples/lift.json')).body));
const create = (hz = 240) => recoveryController(rig, null, {}, hz);
const near = (a, b, tol = 1e-6) => assert(Math.abs(a - b) < tol, a + ' expected near ' + b);
const run = (s, n) => { for (let i = 0; i < n; i++) s.step(); };

function replay(seed) {
  const s = create(), trace = [];
  s.steer(2.7);
  s.control.randomize(seed);
  let prev;
  for (let i = 0; i < 1440; i++) {
    s.step();
    const event = s.control.last;
    if (event && prev !== event) trace.push({ ...event, mode: s.mode, position: [...s.momentum.center] });
    prev = event;
    assert(Number.isFinite(s.momentum.angular[1]));
  }
  assert(trace.length > 1);
  s.reset();
  run(s, 480);
  assert(!s.control.last && !s.control.joints.drives.size);
  return trace;
}
const original = replay(1337);
assert.deepEqual(original, replay(1337));
assert.notDeepEqual(original, replay(17));
assert.throws(() => create().control.disturb('unknown', 'push', 1, 0), RangeError);

// Compare the actual segment paths to a matching undisturbed gait. An
// accepted command alone cannot establish that the rig moved.
const reference = create();
reference.steer(2.7);
run(reference, 504);
const paths = Array.from({ length: 240 }, () => {
  reference.step();
  return reference.momentum.parts.map(p => p.position.slice());
});
for (const [j, part] of reference.momentum.parts.entries()) {
  const s = create();
  s.steer(2.7);
  run(s, 504);
  s.control.disturb(part.name, 'move', .6, .8);
  let excursion = 0;
  for (const row of paths) {
    s.step();
    const position = s.momentum.parts[j].position;
    excursion = Math.max(excursion, Math.hypot(...position.map((v, k) => v - row[j][k])));
  }
  assert(!s.fallen && excursion > .02, part.name + ' did not respond');
}

for (const hz of [240, 480]) {
  for (const speed of [.9, 2.7]) {
    const s = create(hz);
    for (const anticipate of [true, false]) {
      s.reset();
      s.control.anticipate = anticipate;
      const hurdle = s.control.field.add('hurdle', 3.55);
      s.steer(speed);
      let jumped = false;
      for (let i = 0; i < hz * (speed === .9 ? 6 : 3); i++) {
        s.step();
        if (s.running?.jumping) jumped = true;
        if (!anticipate && hurdle.hits) break;
      }
      if (anticipate) {
        assert(!s.fallen && s.mass.z > hurdle.z && !hurdle.hits);
        assert.equal(jumped, speed > 1);
      } else {
        assert(hurdle.hits && hurdle.vz > 0);
      }
    }
    s.reset();
    s.control.anticipate = true;
    const block = s.control.field.add('block', 3.55);
    s.steer(speed);
    run(s, hz * 6);
    assert(s.control.blocked && s.mode === 'Standing' && !block.hits);
    const stopped = s.mass.z;
    s.control.field.clear();
    run(s, 2 * hz);
    assert(s.mass.z > stopped + .5);
    s.reset();
    s.control.balance.strength = 0;
    s.steer(speed);
    run(s, hz * 2);
    s.control.disturb('chest', 'move', 1, 0);
    run(s, hz * 1.7);
    assert(s.fallen);
    s.reset();
    s.control.balance.strength = 1;
    s.steer(speed);
    run(s, hz * 2);
    s.control.disturb('chest', 'move', 1, 0);
    run(s, Math.round(hz * .19));
    assert(Math.abs(s.control.balance.x) > .02 && Math.abs(s.mass.roll) > .001);
    run(s, 2 * hz);
    assert(!s.fallen && Math.abs(s.mass.roll) < .01);
    s.control.disturb('head', 'push', 65, 0);
    run(s, hz);
    assert(s.fallen);
  }
  const impact = create(hz);
  impact.control.anticipate = false;
  const block = impact.control.field.add('block', 3.55);
  impact.steer(2.7);
  for (let i = 0; i < 3 * hz; i++) {
    impact.step();
    assert(Math.abs(block.vz) < 4, 'brace handoff launched the block');
    if (impact.fallen) for (const part of impact.momentum.parts) {
      if (part.position[1] < block.height + .04) {
        assert(part.position[2] < block.z - block.depth / 2 - .05, 'brace crossed block face');
      }
    }
  }
  assert(impact.fallen && block.hits && block.z > 3.6);

  for (const type of ['push', 'move']) {
    const s = create(hz);
    s.steer(2.7);
    assert(s.jump());
    for (let i = 0; i < 3 * hz && !(s.running?.jumping && s.running.airTick === .075 * hz); i++) s.step();
    assert(s.running?.jumping && s.running.airborne);
    const p = s.momentum, part = p.parts.find(part => part.name === 'left:hand');
    const before = p.linear.slice(), angular = p.angular.slice(), j = type === 'push' ? 8 : 0;
    const torque = [0, (part.position[2] - p.center[2]) * j, -(part.position[1] - p.center[1]) * j];
    s.control.disturb(part.name, type, j || 1, 0);
    let elapsed = 0;
    while (s.running.airTick < s.running.airTicks) {
      s.step();
      elapsed += s.dt;
      for (let k = 0; k < 3; k++) {
        near(p.linear[k], before[k] + [j, -p.kg * s.gravity * elapsed, 0][k]);
        near(p.angular[k], angular[k] + torque[k]);
      }
    }
    s.step();
    assert(Math.max(...p.parts.map(part => Math.hypot(...part.velocity))) < 14, 'landing snap');
  }
  console.log(hz + ' Hz, obstacle preview, contacts, braking, balance limits and disturbed flights passed');
}
console.log('Seeded disturbances repeat on the fixed clock');
