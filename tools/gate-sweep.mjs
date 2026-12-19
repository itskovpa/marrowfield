import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { trainedBypass } from '../src/training/corridor.mjs';
import { runCandidates } from './navigation-batch.mjs';

const hz = Number(process.argv[2] ?? 240);
const between = process.argv.includes('--between');
if (hz !== 240 && hz !== 480) throw new RangeError('Choose 240 or 480 Hz');
const scenes = [];
for (const gait of ['walk', 'run']) {
  for (const gate of ['switch', 'close']) {
    for (const side of [1, -1]) {
      for (let i = 0; i < 16; i++) {
        const changeAt = (between ? 3.125 : 3.25) + .25 * i + (gait === 'walk' ? 0 : 3.8);
        scenes.push({ gait, gate, side, changeAt, hz });
      }
    }
  }
}

const [{ results }] = await runCandidates(null, scenes, [trainedBypass]);
const rows = scenes.map((scene, i) => ({ ...scene, ...results[i] }));
await mkdir('out/qa', { recursive: true });
const suffix = between ? '-between' : '';
await writeFile('out/qa/gate-sweep-' + hz + suffix + '.json', JSON.stringify(rows, null, 2));
let passed = 0;
for (let i = 0; i < rows.length; i += 16) {
  const { gait, gate, side } = rows[i];
  const set = rows.slice(i, i + 16);
  console.log(gait, gate, side, set.map(r => r.passed ? '+' : r.status[0]).join(''));
  for (const row of set) {
    if (row.passed) passed++;
    else {
      // These windows exercise a block inside stopping distance and
      // a safe restart that misses the 30 second deadline, respectively.
      const lateWalk = gait === 'walk' && row.changeAt >= 6.875;
      const lateRun = gait === 'run' && gate === 'switch' && row.changeAt >= 10;
      assert((lateWalk && row.status === 'blocked') || (lateRun && row.status === 'timeout'), JSON.stringify(row));
    }
  }
}
console.log(passed, 'of', rows.length, 'finished at', hz, 'Hz');
