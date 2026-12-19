import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { episodes } from './episode-pool.mjs';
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

export async function runCandidates(adapter, scenes, policies) {
  const tasks = policies.flatMap(policy => scenes.map(scene => ({ ...scene, policy })));
  const results = await episodes(new URL(import.meta.url), { adapter }, tasks);
  return policies.map((policy, i) => ({ policy, results: results.slice(i * scenes.length, (i + 1) * scenes.length) }));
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
