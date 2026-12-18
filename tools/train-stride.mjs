import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { strideProfiles } from '../src/motion/muscle-gait.mjs';
import { evaluateStride } from '../src/training/stride.mjs';

const bounds = {
  period: [.25, .6], transfer: [-.2, .14], height: [.81, .88], lift: [.04, .15],
  amp: [0, .04], lead: [-.03, .055], wait: [0, .12], width: [.04, .1],
  gain: [1.9, 4.5], roll: [0, .6], arms: [.08, .45],
};
function mutate(parent, scale, random) {
  const child = { ...parent };
  for (const [key, [min, max]] of Object.entries(bounds)) {
    const delta = (random() + random() + random() - 1.5) * (max - min) * scale;
    child[key] = Math.max(min, Math.min(max, parent[key] + delta));
  }
  child.wait = Math.min(child.wait, child.period - child.transfer - .1);
  return child;
}

async function train() {
  const [gait = 'run', count = '3', start = '311', resume] = process.argv.slice(2);
  const generations = Number(count);
  if (!['walk', 'run'].includes(gait) || !Number.isSafeInteger(generations) || generations < 1 ||
      !Number.isInteger(+start)) throw new Error('Usage: node tools/train-stride.mjs [walk|run] [generations] [seed] [checkpoint]');
  const saved = resume && JSON.parse(await readFile(resume, 'utf8'));
  if (saved && saved.gait !== gait) throw new Error('Checkpoint gait mismatch');
  let seed = saved ? saved.seed : Number(start) >>> 0;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  let elites = saved ? saved.elites : [strideProfiles[gait]];
  const output = 'out/training/' + gait + '-' + seed;
  await mkdir(output, { recursive: true });
  const body = JSON.parse(await readFile('examples/lift.json')).body;
  const workers = Array.from({ length: Math.min(8, availableParallelism()) }, () =>
    new Worker(new URL(import.meta.url), { workerData: { body, gait } }));
  try {
    for (let g = 0; g < generations; g++) {
      const generation = (saved?.generation ?? 0) + g + 1;
      const candidates = elites.slice();
      while (candidates.length < 24) {
        const parent = elites[Math.floor(random() * elites.length)];
        candidates.push(mutate(parent, Math.max(.005, .045 * .9 ** generation), random));
      }
      // Preserve candidate order for ties, independent of worker completion order.
      const results = [];
      let cursor = 0;
      await Promise.all(workers.map(async worker => {
        while (cursor < candidates.length) {
          const index = cursor++;
          worker.postMessage(candidates[index]);
          [results[index]] = await once(worker, 'message');
        }
      }));
      results.sort((a, b) => b.score - a.score);
      elites = results.slice(0, 4).map(r => r.profile);
      const winner = results[0];
      const path = output + '/generation-' + generation + '.json';
      await writeFile(path, JSON.stringify({ gait, generation, seed, elites, winner }, null, 2));
      console.log(path, 'qualified', results.filter(r => r.passed).length, '/', results.length, 'best', winner.score.toFixed(3));
    }
  } finally {
    await Promise.all(workers.map(worker => worker.terminate()));
  }
}

if (isMainThread) await train();
else {
  const body = buildBody(workerData.body);
  parentPort.on('message', profile => {
    const trials = [evaluateStride(body, workerData.gait, profile)];
    if (trials[0].completed) trials.push(evaluateStride(body, workerData.gait, profile, { hz: 480 }));
    const passed = trials.length === 2 && trials.every(t => t.completed);
    const score = Math.min(...trials.map(t => t.score)) + (passed ? 10 : 0);
    parentPort.postMessage({ profile, trials, score, passed });
  });
}
