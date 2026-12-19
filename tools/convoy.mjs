import assert from 'node:assert/strict';
import { trafficBatch } from './traffic-batch.mjs';
import { convoy } from '../src/training/convoy.mjs';
import { defaultTraffic } from '../src/training/right-of-way.mjs';
import { randomStream } from '../src/training/traffic-scenes.mjs';

const cases = [];
for (const seed of [4, 1602]) {
  const scene = convoy(seed);
  scene.tick(0);
  assert.equal(scene.boxes.length, 0);
  scene.tick(3);
  const [box] = scene.boxes;
  assert.equal(Math.sign(box.x), seed === 4 ? -1 : 1);
  const room = scene.routes[1].distance - box.z - box.depth / 2 - .4;
  assert(room > 2.6 && room < 2.7);
  assert(scene.world.blocked(box.x, 0, box.z, .35));
  assert(!scene.world.blocked(-Math.sign(box.x) * .94, 0, box.z, .4));
  for (const gait of ['walk', 'run']) cases.push({ kind: 'convoy', seed, gait });
  // The actual minimum is 2 * .94 + .55 = 2.43 m. The 10 cm probe
  // spacing must not decide whether a path is admitted.
  for (const exit of [2.4, 2.44]) {
    cases.push({ kind: 'convoy', seed, gait: 'walk', setback: 1.6 + room - exit, wait: exit < 2.43 });
  }
}
cases.push({ kind: 'convoy', seed: 4, gait: 'walk', setback: 2.5, wait: true });
if (process.argv.includes('--sweep')) {
  const next = randomStream(18704);
  for (let i = 0; i < 48; i++) cases.push({ kind: 'convoy', seed: next(), gait: i % 2 ? 'run' : 'walk' });
}
const [rows] = await trafficBatch(cases, [defaultTraffic]);
let closest = Infinity;
for (const [i, row] of rows.entries()) {
  for (const trial of row.results) {
    closest = Math.min(closest, trial.separation);
    const [lead, rear] = trial.runners;
    assert(lead.arrival && lead.error < .08 && trial.separation > .9);
    if (cases[i].wait) {
      assert.equal(trial.status, 'timeout');
      assert.equal(trial.failure.id, 'rear');
      assert(!rear.arrival && rear.actions.includes('wait') && !rear.actions.includes('bypass'));
    } else {
      assert(trial.passed, JSON.stringify({ scene: cases[i], trial }));
      assert(lead.actions.includes('bypass') && rear.actions.includes('bypass'));
    }
  }
}
console.log(rows.length, 'convoys checked at both rates, closest', closest.toFixed(3), 'm');
