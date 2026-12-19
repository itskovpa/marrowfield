import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { defaultTraffic, guardedTraffic, yieldTo } from '../src/training/right-of-way.mjs';
import { trafficCases } from '../src/training/traffic-scenes.mjs';
import { compareTraffic } from '../src/training/traffic-score.mjs';
import { guardCases } from '../src/training/traffic-search.mjs';
import { trafficBatch } from './traffic-batch.mjs';
import { saveReport } from './traffic-files.mjs';

// A peer has moved 60 cm along our approach and intends to return.
// Reflect the crossing to check the signed projections in both directions.
for (const sign of [-1, 1]) {
  const moving = { across: 0, speed: .8, pace: .8, remaining: 7, heldBy: null };
  const self = { ...moving, rank: 1, id: 'a', fx: sign, fz: 0, x: -2 * sign, z: 0 };
  const peer = { ...moving, rank: 0, id: 'b', fx: 0, fz: 1, x: .6 * sign, z: -4,
    across: .6 * sign, plannedOffset: .94 * sign };
  const decide = change => yieldTo(self, [{ ...peer, ...change }], guardedTraffic);
  assert.equal(yieldTo(self, [peer], defaultTraffic), null);
  assert.equal(decide({}), 'b');
  assert.equal(decide({ plannedOffset: null }), null);
  assert.equal(decide({ waiting: true }), null);
  assert.equal(decide({ z: -12 }), null);
  assert.equal(decide({ z: 2 }), null);
  assert.equal(decide({ rank: 2 }), null);
}

const seed = Number(process.argv[2] ?? 71529);
if (seed !== (seed >>> 0)) throw new RangeError('Expected unsigned seed');
const fixed = [3231199606, 2412527122, 4250850658].map(seed => ({ kind: 'detour', seed }));
const sweep = process.argv.includes('--sweep');
const fresh = sweep ? trafficCases(seed, 48, true).map(({ seed }) => ({ kind: 'detour', seed })) : [];
const cases = [...fixed, ...(sweep ? guardCases : []), ...fresh];
const [before, after] = await trafficBatch(cases, [defaultTraffic, guardedTraffic]);
for (const [i, fixture] of fixed.entries()) {
  assert(after[i].passed, JSON.stringify(fixture));
  for (const r of after[i].results) assert.deepEqual(r.order, [['east', 'north']]);
  console.log(fixture.seed, 'minimum center distance (m)', ...[before[i], after[i]].map(pair =>
    Math.min(...pair.results.map(r => r.separation)).toFixed(3)));
}
if (sweep) {
  const guards = after.slice(fixed.length, fixed.length + guardCases.length);
  assert(guards.every(r => r.passed));
  const results = compareTraffic(fresh, before.slice(-fresh.length), after.slice(-fresh.length));
  await mkdir('out/qa', { recursive: true });
  await saveReport('out/qa/detour-guard-' + seed + '.json', { cases, before, after, results });
  console.log('Fresh paired passes', results.reference, 'to', results.candidate, 'of', fresh.length,
    'lost', results.lost.length, 'new hazards', results.unsafe.length, 'cost change', results.costChange.toFixed(2));
  assert(results.safe && results.flipsAfter <= results.flipsBefore);
}
