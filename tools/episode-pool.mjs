import { once } from 'node:events';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

// Preserve request order independently of completion order. Some hosts
// allocate outside the JS heap, so bound the number of worlds per worker.
export async function episodes(url, workerData, tasks, limit = 5, lifetime = 12) {
  const parallel = Math.min(limit, availableParallelism(), tasks.length);
  const results = [];
  let cursor = 0, failed;
  async function run() {
    while (cursor < tasks.length && !failed) {
      const worker = new Worker(url, { workerData });
      try {
        for (let turn = 0; turn < lifetime && cursor < tasks.length && !failed; turn++) {
          const index = cursor++;
          worker.postMessage(tasks[index]);
          [results[index]] = await once(worker, 'message');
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
  return results;
}
