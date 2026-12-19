import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { defaultTraffic } from '../src/training/right-of-way.mjs';
import { trafficCases } from '../src/training/traffic-scenes.mjs';
import { compareTraffic } from '../src/training/traffic-score.mjs';
import { blockSize, guardCases } from '../src/training/traffic-search.mjs';
import { trafficBatch } from './traffic-batch.mjs';
import { loadTraffic, saveReport } from './traffic-files.mjs';

const [path, count = '32', start = '19739', adapter] = process.argv.slice(2);
const total = Number(count), seed = Number(start);
if (!path || process.argv.length > 6 || !Number.isSafeInteger(total) || total < blockSize ||
    seed !== (seed >>> 0)) throw new Error('Usage: node tools/qualify-traffic.mjs checkpoint.json [cases >= 8] [seed] [host.mjs]');

const checkpoint = await loadTraffic(path);
const { policy, generation } = checkpoint;
let host = 'junction';
if (adapter) {
  const local = await import(pathToFileURL(adapter));
  if (typeof local.createScene !== 'function' || typeof local.id !== 'string' ||
      !/^[a-z0-9-]+$/.test(local.id) || local.id === host) throw new Error('Invalid shared host');
  host = local.id;
}
const dir = 'out/training/traffic-v2-' + checkpoint.seed;
await mkdir(dir, { recursive: true });
const output = dir + '/evaluation-' + host + '-g' + generation + '-' + seed + '.json';
const policies = [defaultTraffic, policy];

const cases = trafficCases(seed, total, true).map((scene, i) => adapter ?
  { kind: 'host', seed: scene.seed, gait: i % 2 ? 'run' : 'walk' } : scene);
const [baseline, candidate] = await trafficBatch(guardCases, policies);
const guards = compareTraffic(guardCases, baseline, candidate);
const skillsPassed = guards.reference === guardCases.length && guards.candidate === guardCases.length &&
  guards.safe && guards.flipsAfter <= guards.flipsBefore;
const report = { checkpoint, host, seed, total, reference: defaultTraffic, complete: false, eligible: false,
  skillsPassed, guards, skills: guardCases.map((scene, i) => ({ scene, before: baseline[i], after: candidate[i] })),
  trials: [] };
await saveReport(output, report);

const before = [], after = [];
for (let i = 0; i < total; i += blockSize) {
  const batch = cases.slice(i, i + blockSize);
  const [a, b] = await trafficBatch(batch, policies, adapter);
  before.push(...a);
  after.push(...b);
  report.trials.push(...batch.map((scene, j) => ({ scene, before: a[j], after: b[j] })));
  const summary = report.results = compareTraffic(cases.slice(0, before.length), before, after);
  report.complete = before.length === total;
  report.eligible = report.complete && skillsPassed && summary.eligible;
  await saveReport(output, report);
  console.log(before.length, '/', total, 'paired passes', summary.reference, 'to', summary.candidate,
    'lost', summary.lost.length, 'unsafe', summary.unsafe.length, 'absent', summary.absent,
    'order changes', summary.flipsBefore, 'to', summary.flipsAfter, 'cost change', summary.costChange.toFixed(3));
}
console.log(report.eligible ? 'Eligible for review' : 'Keep reference', output);
