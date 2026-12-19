import { mkdir } from 'node:fs/promises';
import { generationPlan, initialTraffic, selectTraffic } from '../src/training/traffic-search.mjs';
import { trainBatch } from './traffic-batch.mjs';
import { loadTraffic, saveReport } from './traffic-files.mjs';

const [count = '1', start = '7321'] = process.argv.slice(2);
const generations = Number(count), seed = Number(start);
if (process.argv.length > 4 || !Number.isSafeInteger(generations) || generations < 1 || seed !== (seed >>> 0)) {
  throw new Error('Usage: node tools/train-traffic.mjs [generations] [seed]');
}
const dir = 'out/training/traffic-v2-' + seed, path = dir + '/latest.json';
await mkdir(dir, { recursive: true });
let saved = initialTraffic(seed);
try {
  saved = await loadTraffic(path);
  if (saved.seed !== seed) throw new Error('Checkpoint seed mismatch');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

for (let i = 0; i < generations; i++) {
  const plan = generationPlan(saved);
  const { generation, cases, policies } = plan;
  console.log('Generation', generation, cases.length, 'layouts at both rates,', policies.length, 'policies');
  const { rows, runs } = await trainBatch(cases, policies);
  const { winner, scores } = selectTraffic(cases, rows);
  const score = scores[winner];
  saved = { ...saved, generation, policy: policies[winner] };
  await saveReport(dir + '/generation-' + generation + '.json', { ...saved, ...plan, rows, runs, scores, winner });
  await saveReport(path, saved);
  console.log(path, 'winner', winner, 'passes', score.reference, 'to', score.candidate,
    'order changes', score.flipsBefore, 'to', score.flipsAfter, 'cost change', score.costChange.toFixed(3), saved.policy);
}
