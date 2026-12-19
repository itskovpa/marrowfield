import { readFile } from 'node:fs/promises';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import { buildBody } from '../src/anatomy/body.mjs';
import { yieldTo } from '../src/training/right-of-way.mjs';
import { trafficScene } from '../src/training/traffic-scenes.mjs';
import { pairedScore, trafficEpisode } from '../src/training/traffic-score.mjs';
import { episodes } from './episode-pool.mjs';

export async function trafficBatch(cases, policies, adapter) {
  const tasks = policies.flatMap(policy => cases.flatMap(scene =>
    [240, 480].map(hz => ({ scene, policy, hz }))));
  const results = await episodes(new URL(import.meta.url), { adapter }, tasks, adapter ? 3 : 7, adapter ? 2 : 80);
  return policies.map((policy, i) => cases.map((_, j) => {
    const start = 2 * (i * cases.length + j);
    return pairedScore(results.slice(start, start + 2));
  }));
}

// On deterministic public fixtures, identical commands imply the same
// trajectory. Reuse an outcome only after checking every decision by
// every actor. Diverging policies always run again from a fresh start.
function trainLayout(body, scene, policies, hz) {
  const results = [];
  let runs = 0;
  for (let i = 0; i < policies.length; i++) {
    if (results[i]) continue;
    const same = policies.map((_, j) => j > i && !results[j]);
    function decide(self, peers, policy) {
      const id = yieldTo(self, peers, policy);
      for (let j = i + 1; j < policies.length; j++) {
        if (same[j] && id !== yieldTo(self, peers, policies[j])) same[j] = false;
      }
      return id;
    }
    results[i] = trafficEpisode(body, trafficScene(scene), scene.kind, policies[i], hz, decide);
    for (let j = i + 1; j < policies.length; j++) if (same[j]) results[j] = results[i];
    runs++;
  }
  return { results, runs };
}

export async function trainBatch(cases, policies) {
  // Dispatch the longer three-person and high-rate trials first.
  const tasks = cases.flatMap((scene, i) => [240, 480].map((hz, j) => ({
    scene, policies, hz, slot: 2 * i + j, work: hz * (scene.kind.startsWith('three') ? 3 : 1),
  }))).sort((a, b) => b.work - a.work);
  const results = await episodes(new URL(import.meta.url), {}, tasks, 7, 80);
  const all = [];
  tasks.forEach(({ slot }, i) => { all[slot] = results[i]; });
  const rows = policies.map((_, i) => cases.map((scene, j) =>
    pairedScore([all[2 * j].results[i], all[2 * j + 1].results[i]])));
  return { rows, runs: all.reduce((n, r) => n + r.runs, 0) };
}

if (!isMainThread) {
  const host = workerData.adapter ? await import(pathToFileURL(workerData.adapter)) : null;
  const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);
  parentPort.on('message', ({ scene, policy, policies, hz }) => {
    if (policies) return parentPort.postMessage(trainLayout(body, scene, policies, hz));
    const world = host ? host.createScene(scene.seed, scene.gait) : trafficScene(scene);
    let result;
    try {
      result = trafficEpisode(body, world, scene.kind, policy, hz);
      if (host && world) {
        result.start = JSON.stringify(world.routes.map(r =>
          [r.id, r.priority, r.x, r.y, r.z, r.yaw, r.distance, r.gait, r.brakeM]));
      }
    } finally {
      world?.dispose?.();
    }
    parentPort.postMessage(result);
  });
}
