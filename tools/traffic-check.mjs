import assert from 'node:assert/strict';
import { trafficCases, trafficScene } from '../src/training/traffic-scenes.mjs';
import { pairedScore, compareTraffic } from '../src/training/traffic-score.mjs';
import { generationPlan, guardCases, initialTraffic, readTraffic, selectTraffic } from '../src/training/traffic-search.mjs';
import { trafficBatch, trainBatch } from './traffic-batch.mjs';

const seed = 7321, start = initialTraffic(seed), first = generationPlan(start);
const saved = { ...start, generation: 1, policy: first.policies[1] };
const resumed = generationPlan(readTraffic(JSON.parse(JSON.stringify(saved))));
assert.deepEqual(resumed, generationPlan(saved));
assert.deepEqual(resumed.cases.slice(0, first.cases.length), first.cases);
assert.notDeepEqual(first.policies, resumed.policies);
assert.deepEqual(resumed.policies[0], saved.policy);
assert.throws(() => readTraffic(start));
assert.throws(() => readTraffic({ ...saved, policy: { ...saved.policy, margin: -1 } }));
assert.throws(() => readTraffic({ ...saved, format: 'old' }));
assert.throws(() => readTraffic({ ...saved, policy: { ...saved.policy, returnBuffer: 1.01 } }));
const refine = generationPlan({ ...saved, generation: 3 });
assert.deepEqual(refine.policies.map(p => p.returnBuffer ?? 0), [0, .25, .5, .75, 1]);
const later = generationPlan({ ...saved, generation: 4, policy: refine.policies[2] });
assert.equal(later.policies[2].returnBuffer, .5);
const seen = new Set(trafficCases(seed, 1024).map(s => s.seed));
assert(trafficCases(seed, 1024, true).every(s => !seen.has(s.seed)));
const standard = trafficScene({ kind: 'detour', seed });
for (const eastShift of [-.05, .05]) {
  const shifted = trafficScene({ kind: 'detour', seed, eastShift });
  assert.deepEqual(shifted.routes[0], standard.routes[0]);
  const a = standard.routes[1], b = shifted.routes[1];
  assert(Math.abs(a.x - b.x - eastShift) < 1e-10);
  assert(Math.abs(a.x + a.distance - b.x - b.distance) < 1e-10);
  for (const t of [0, 2, 2.5, 3, 10]) {
    standard.tick(t);
    shifted.tick(t);
    assert.deepEqual(shifted.boxes, standard.boxes);
  }
}
for (const scene of resumed.cases) {
  const { routes } = trafficScene(scene);
  assert(routes.length >= 2 && routes.every(r => r.distance > 1.16));
  assert.deepEqual(routes, trafficScene(scene).routes);
}

const row = (hz, status, elapsed, order = []) => ({ hz, status, elapsed, order, separation: 1,
  passed: status === 'stopped' });
function score(a, b = a, elapsed = 20) {
  return pairedScore([row(240, a, elapsed), row(480, b, elapsed)]);
}
const ok = score('stopped'), fast = score('stopped', 'stopped', 15);
const timeout = score('timeout'), miss = score('missed'), absent = score('no-start');
const fasterButUnstable = pairedScore([row(240, 'stopped', 9, [['a', 'b']]), row(480, 'stopped', 9, [['b', 'a']])]);
const cases = [{ kind: 'walk' }, { kind: 'run' }];
const compare = (a, b) => compareTraffic(cases, a, b);
assert.throws(() => pairedScore([row(240, 'stopped', 1)]));
assert.throws(() => compare([ok, ok], [ok]));
assert(!compare([ok, timeout], [miss, fast]).eligible, 'Equal totals hide a lost trip');
assert(!compare([ok, ok], [fast, score('stopped', 'timeout')]).eligible);
assert(!compare([ok, score('timeout', 'stopped')], [fast, timeout]).eligible, 'Protect a single rate');
assert(!compare([ok, timeout], [fast, score('fell')]).eligible);
assert(!compare([ok, timeout], [fast, score('overlap')]).eligible);
assert(!compare([ok, ok], [fast, fasterButUnstable]).eligible);
assert(!compare([absent, absent], [absent, absent]).eligible);
assert(!compare([ok, absent], [fast, ok]).eligible);
assert(!compare([ok, absent], [fast, score('no-start', 'timeout')]).eligible);
const moved = structuredClone(ok);
moved.results[1].start = 'different lane';
assert(!compare([ok, ok], [fast, moved]).eligible);
assert(compare([ok, absent], [fast, absent]).eligible);
assert(compare([ok, timeout], [ok, ok]).eligible);
const repeat = v => guardCases.map(() => v);
assert.equal(selectTraffic(guardCases, [repeat(ok), repeat(fast)]).winner, 1);
assert.equal(selectTraffic(guardCases, [repeat(ok), repeat(ok)]).winner, 0);
assert.throws(() => selectTraffic(guardCases, [repeat(miss), repeat(fast)]));
console.log('Traffic resume, seed separation, paired losses, missing starts, skill gates and tie breaking passed');

// A policy that differs only during one observation still needs its own
// trajectory. Compare complete reports to runs with no outcome reuse.
const benchmark = process.argv.includes('--benchmark');
const sample = benchmark ? first.cases :
  [{ kind: 'running' }, { kind: 'mixed' }];
const policies = benchmark ? first.policies : first.policies.slice(0, 3);
const t0 = performance.now();
const direct = await trafficBatch(sample, policies);
const t1 = performance.now();
const { rows, runs } = await trainBatch(sample, policies);
const t2 = performance.now();
assert.deepEqual(rows, direct);
const count = 2 * policies.length * sample.length;
assert(runs > 2 * sample.length && runs < count);
console.log(count, 'independent results matched', runs, 'simulations with decision reuse',
  ((t1 - t0) / 1000).toFixed(2), 'and', ((t2 - t1) / 1000).toFixed(2), 's');
