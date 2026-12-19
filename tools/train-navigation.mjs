import { once } from 'node:events';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { buildBody } from '../src/anatomy/body.mjs';
import { corridor, initialBypass, navigateEpisode } from '../src/training/corridor.mjs';

const [count = '1', start = '311', adapter] = process.argv.slice(2);
const host = adapter ? await import(pathToFileURL(adapter)) : { id: 'corridor', createScene: corridor };

function proposals(policy, random) {
  const candidates = [policy];
  for (const [offset, span] of [[.72, 1.8], [.94, 2.4], [1.09, 2.9]]) {
    candidates.push({ offset, span });
  }
  for (let i = 0; i < 2; i++) {
    candidates.push({
      offset: Math.max(.65, Math.min(1.13, policy.offset + .36 * (random() - .5))),
      span: Math.max(1.55, Math.min(3, policy.span + 1.3 * (random() - .5))),
    });
  }
  return candidates.filter((p, i) => candidates.findIndex(q => p.span === q.span && p.offset === q.offset) === i);
}

async function train() {
  const seed = Number(start), generations = Number(count);
  if (!Number.isSafeInteger(generations) || generations < 1 || seed !== (seed >>> 0) ||
      typeof host.id !== 'string' || !/^[a-z0-9-]+$/.test(host.id) || typeof host.createScene !== 'function') {
    throw new Error('Usage: node tools/train-navigation.mjs [generations] [seed] [local-host.mjs]');
  }
  const dir = 'out/training/' + host.id + '-' + seed;
  await mkdir(dir, { recursive: true });
  const path = dir + '/latest.json';
  let saved = { version: 1, host: host.id, seed, bits: seed, generation: 0,
    policy: initialBypass, retained: [] };
  try {
    saved = JSON.parse(await readFile(path, 'utf8'));
    if (saved.version !== 1 || saved.host !== host.id || saved.seed !== seed) throw new Error('Incompatible checkpoint');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const workers = Array.from({ length: Math.min(5, availableParallelism()) }, () =>
    new Worker(new URL(import.meta.url), { argv: process.argv.slice(2) }));
  try {
    for (let g = 0; g < generations; g++) {
      const generation = saved.generation + 1;
      let bits = saved.bits;
      const random = () => ((bits = (Math.imul(bits, 1664525) + 1013904223) >>> 0) / 4294967296);
      const scenes = [...saved.retained];
      if (saved.retry) scenes.push(saved.retry);
      for (const gait of ['walk', 'run']) scenes.push({ seed: Math.floor(random() * 4294967296), gait });
      const candidates = proposals(saved.policy, random).map(policy => ({ policy, results: [] }));
      let cursor = 0;
      await Promise.all(workers.map(async worker => {
        while (cursor < scenes.length * candidates.length) {
          const index = cursor++, scene = index % scenes.length;
          const candidate = candidates[Math.floor(index / scenes.length)];
          worker.postMessage({ ...scenes[scene], policy: candidate.policy });
          [candidate.results[scene]] = await once(worker, 'message');
        }
      }));
      for (const c of candidates) {
        c.passed = c.results.filter(r => r.passed).length;
        c.cost = c.results.reduce((sum, r) => sum + r.cost, 0);
      }
      const baseline = candidates[0];
      // Protect previously passed tasks even if sacrificing one would improve the mean.
      const winner = candidates.filter(c => baseline.results.every((r, i) => !r.passed || c.results[i].passed))
        .sort((a, b) => b.passed - a.passed || a.cost - b.cost)[0];
      const retained = scenes.filter((scene, i) => winner.results[i].passed);
      // Bound the replay set to the first and most recent success for each gait.
      const memory = retained.filter((s, i) => i === retained.findIndex(t => t.gait === s.gait) ||
        i === retained.findLastIndex(t => t.gait === s.gait));
      const retry = scenes.findLast((s, i) => !winner.results[i].passed && winner.results[i].status !== 'no-start');
      saved = { version: 1, host: host.id, seed, bits, generation, policy: winner.policy, retained: memory, retry };
      const report = { ...saved, scenes, candidates };
      await writeFile(dir + '/generation-' + generation + '.json', JSON.stringify(report, null, 2));
      await writeFile(path + '.tmp', JSON.stringify(saved, null, 2));
      await rename(path + '.tmp', path);
      console.log(path, 'generation', generation, 'passes', baseline.passed, 'to', winner.passed, 'of', scenes.length, winner.policy);
    }
  } finally {
    await Promise.all(workers.map(worker => worker.terminate()));
  }
}

if (isMainThread) await train();
else {
  const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);
  parentPort.on('message', ({ seed, gait, policy }) => {
    const scene = host.createScene(seed, gait);
    parentPort.postMessage(scene ? navigateEpisode(body, scene, policy) :
      { status: 'no-start', cost: 1100, passed: false });
  });
}
