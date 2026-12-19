import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { changingGate } from '../src/training/gates.mjs';

// Pair today's fixture with the complete original solver and controller.
// Only the pinned project revision is loaded. No checkout or network access.
const revision = 'dd00602efef5de3c8438a3786d7408ed442e5705';
const source = new URL('../src/', import.meta.url).href;
const read = path => execFileSync('git', ['show', revision + ':' + path], { encoding: 'utf8' });
registerHooks({
  load(url, context, next) {
    if (!url.startsWith(source)) return next(url, context);
    return { format: 'module', source: read('src/' + url.slice(source.length)), shortCircuit: true };
  },
});
const { navigator } = await import('../src/training/navigation.mjs');
const { buildBody } = await import('../src/anatomy/body.mjs');
const body = buildBody(JSON.parse(read('examples/lift.json')).body);
const scene = changingGate('redirect');
const agent = navigator(body, scene.world, scene.lane, { offset: .94, span: 2.4 });
const { model } = agent.state, origin = [...model.com.position], frames = [];
for (;;) {
  const { time, status } = agent.result;
  frames.push({ time, q: [...model.q], rotation: [...model.rotation] });
  if (status !== 'moving') break;
  scene.tick(time);
  agent.advance(8);
}
assert.equal(agent.result.status, 'blocked');
assert(agent.result.time > 7.6 && agent.result.time < 8);
const file = 'out/qa/redirect-dd00602.json';
await mkdir('out/qa', { recursive: true });
await writeFile(file, JSON.stringify({ revision, origin, frames, status: agent.result.status }));
console.log(file, frames.length, 'frames, blocked at', agent.result.time, 's');
