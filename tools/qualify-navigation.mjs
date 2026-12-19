import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { trainedBypass } from '../src/training/corridor.mjs';
import { qualifyRoutes } from '../src/training/qualification.mjs';
import { navigationHost, runCandidates } from './navigation-batch.mjs';

const [path, count = '8', start = '1723', adapter] = process.argv.slice(2);
const total = Number(count), seed = Number(start);
if (!path || !Number.isSafeInteger(total) || total < 2 || seed !== (seed >>> 0)) {
  throw new Error('Usage: node tools/qualify-navigation.mjs checkpoint.json [trips] [seed] [local-host.mjs]');
}
const { version, policy, generation } = JSON.parse(await readFile(path, 'utf8'));
if (version !== 1 || !Number.isSafeInteger(generation) || generation < 1 ||
    !Number.isFinite(policy?.offset) || !Number.isFinite(policy?.span) ||
    policy.offset <= 0 || policy.offset > 1.5 || policy.span < 1 || policy.span > 4) {
  throw new Error('Expected a navigation checkpoint');
}
const { id } = await navigationHost(adapter);
const output = 'out/training/qualification-' + id + '-' + seed + '-g' + generation + '.json';
await mkdir('out/training', { recursive: true });

async function compare(host, scenes) {
  const [reference, candidate] = await runCandidates(host, scenes, [trainedBypass, policy]);
  return scenes.map((scene, i) => ({ scene, before: reference.results[i], after: candidate.results[i] }));
}

// These public fixtures always run locally, even for an external host.
// Do not feed the evaluation layouts back into the candidate search.
const gates = await compare(null, [
  { gate: 'switch', side: 1, gait: 'walk' },
  { gate: 'redirect', side: -1, gait: 'run' },
  { gate: 'cross', side: -1, gait: 'run' },
  { gate: 'close', side: -1, gait: 'walk', hz: 480 },
  { gate: 'late', side: 1, gait: 'run' },
]);
let bits = seed;
const trips = [];
const gateReport = qualifyRoutes(gates);
while (trips.length < total) {
  const scenes = Array.from({ length: Math.min(20, total - trips.length) }, (_, i) => {
    bits = (Math.imul(bits, 1664525) + 1013904223) >>> 0;
    return { seed: bits, gait: (trips.length + i) % 2 ? 'run' : 'walk' };
  });
  trips.push(...await compare(adapter, scenes));
  const results = qualifyRoutes(trips);
  const complete = trips.length === total;
  const eligible = complete && gateReport.candidate === gates.length && results.eligible;
  const report = { host: id, seed, total, generation, policy, reference: trainedBypass,
    complete, eligible, gateReport, results, gates, trips };
  await writeFile(output + '.tmp', JSON.stringify(report, null, 2));
  await rename(output + '.tmp', output);
  console.log(trips.length, '/', total, 'reference', results.reference, 'candidate', results.candidate,
    'lost', results.lost.length, 'missing', results.absent);
  if (complete) console.log(eligible ? 'Eligible for review' : 'Keep reference', output);
}
