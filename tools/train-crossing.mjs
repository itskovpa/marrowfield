import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { clearLane } from '../src/training/course.mjs';
import { crossingTrial, fitCrossing } from '../src/training/crossing.mjs';

const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);
const flat = { height: () => 0, blocked: () => false };
function routes(d) {
  const base = { y: 0, distance: 7, brakeM: 1.16, gait: 'run' };
  return [
    { ...base, x: -d, z: 0, yaw: Math.PI / 2 },
    { ...base, x: d, z: 1.05, yaw: -Math.PI / 2 },
    { ...base, x: 0, z: -3, distance: 4.4 },
  ];
}
function trial(gap, d, hz = 240) {
  const scene = crossingTrial(body, flat, routes(d), gap, hz);
  return scene.advance(12 * hz);
}
const lane = routes(3)[0];
assert(clearLane(body, flat, lane));
assert(!clearLane(body, { ...flat, blocked: x => x >= 4 }, lane));
assert(!clearLane(body, { ...flat, height: x => x > 0 ? undefined : 0 }, lane));

const { trials, best } = fitCrossing(gap => [trial(gap, 3), trial(gap, 2.52)]);
for (const t of trials) console.log(t.gapM, 'm', t.scenes.map(s => s.status), t.time.toFixed(2), 'actor seconds');
assert.equal(trials[0].scenes[0].status, 'overlap');
assert(best && best.gapM > 0);
assert.equal(fitCrossing(() => trials[0].scenes, [0]).best, undefined);
const holdout = trial(best.gapM, 3.35, 480);
assert.equal(holdout.status, 'stopped');
assert(holdout.separation >= .8 && holdout.runners.every(r => Math.abs(r.remaining) < .05));
console.log('Selected', best.gapM, 'm, held-out clearance between centers', holdout.separation.toFixed(3), 'm');

await mkdir('out/training', { recursive: true });
await writeFile('out/training/crossing.json', JSON.stringify({ gapM: best.gapM, trials, holdout }, null, 2));
