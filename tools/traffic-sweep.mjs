import { mkdir } from 'node:fs/promises';
import { defaultTraffic } from '../src/training/right-of-way.mjs';
import { trafficCases } from '../src/training/traffic-scenes.mjs';
import { compareTraffic } from '../src/training/traffic-score.mjs';
import { trafficBatch } from './traffic-batch.mjs';
import { loadTraffic, saveReport } from './traffic-files.mjs';

const [path, start = '52673'] = process.argv.slice(2);
const seed = Number(start);
if (!path || process.argv.length > 4 || seed !== (seed >>> 0)) {
  throw new Error('Usage: node tools/traffic-sweep.mjs checkpoint.json [seed]');
}
const checkpoint = await loadTraffic(path);
const layouts = trafficCases(seed, 16, true);
const cases = layouts.flatMap(({ seed }) => [-.05, 0, .05].map(eastShift => ({ kind: 'detour', seed, eastShift })));
const [before, after] = await trafficBatch(cases, [defaultTraffic, checkpoint.policy]);
const results = compareTraffic(cases, before, after);
// Hold the joint destination, gate timing and bypass geometry fixed.
// A robust layout must pass all six combinations of start and clock.
const groups = layouts.map(({ seed }, i) => {
  const count = rows => rows.slice(3 * i, 3 * i + 3).filter(p => p.passed).length;
  return { seed, before: count(before), after: count(after) };
});
const robust = key => groups.filter(g => g[key] === 3).length;
const changed = key => groups.filter(g => g[key] === 1 || g[key] === 2).length;
const dir = 'out/training/traffic-v2-' + checkpoint.seed;
await mkdir(dir, { recursive: true });
const output = dir + '/detours-g' + checkpoint.generation + '-' + seed + '.json';
await saveReport(output, { checkpoint, seed, results, groups, cases, before, after });
console.log('Paired passes', results.reference, results.candidate, 'of', cases.length, 'lost', results.lost.length);
console.log('All three starts', robust('before'), robust('after'), 'of', groups.length,
  'sensitive layouts', changed('before'), changed('after'), output);
