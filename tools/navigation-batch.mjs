import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { buildBody } from '../src/anatomy/body.mjs';
import { corridor, navigateEpisode } from '../src/training/corridor.mjs';
import { changingGate } from '../src/training/gates.mjs';

export async function navigationHost(adapter) {
  const host = adapter ? await import(pathToFileURL(adapter)) : { id: 'corridor', createScene: corridor };
  if (typeof host.id !== 'string' || !/^[a-z0-9-]+$/.test(host.id) || typeof host.createScene !== 'function') {
    throw new Error('Expected a navigation host with id and createScene');
  }
  return host;
}

// Some external worlds allocate memory outside the JS heap. Bound the
// number of worlds each worker owns, even across a long training run.
const lifetime = 12;
export async function runCandidates(adapter, scenes, policies) {
  const rows = policies.map(policy => ({ policy, results: [] }));
  const total = scenes.length * rows.length;
  const parallel = Math.min(5, availableParallelism(), total);
  let cursor = 0, failed;
  async function run() {
    while (cursor < total && !failed) {
      const worker = new Worker(new URL(import.meta.url), { workerData: { adapter } });
      try {
        for (let turn = 0; turn < lifetime && cursor < total && !failed; turn++) {
          const index = cursor++, i = index % scenes.length;
          const row = rows[Math.floor(index / scenes.length)];
          worker.postMessage({ ...scenes[i], policy: row.policy });
          [row.results[i]] = await once(worker, 'message');
        }
      } catch (error) {
        failed = error;
      } finally {
        await worker.terminate();
      }
    }
  }
  await Promise.all(Array.from({ length: parallel }, run));
  if (failed) throw failed;
  return rows;
}

if (!isMainThread) {
  const host = await navigationHost(workerData.adapter);
  const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);
  parentPort.on('message', ({ seed, gait, policy, gate, side, hz, changeAt }) => {
    const scene = gate ? changingGate(gate, side, gait, changeAt) : host.createScene(seed, gait);
    let result;
    try {
      result = scene ? navigateEpisode(body, scene, policy, hz) :
        { status: 'no-start', cost: 1100, passed: false };
    } finally {
      scene?.dispose?.();
    }
    parentPort.postMessage(result);
  });
}
