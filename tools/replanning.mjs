import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { changingGate } from '../src/training/gates.mjs';
import { trainedBypass } from '../src/training/corridor.mjs';
import { navigator } from '../src/training/navigation.mjs';

const full = process.argv.includes('--full');
const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);

function journey(kind, side, gait, hz) {
  const scene = changingGate(kind, side, gait);
  const a = navigator(body, scene.world, { ...scene.lane, hz }, trainedBypass);
  const { model } = a.state, r = a.result;
  let jx = 0, jz = 0, hold = 0, peak = 0;
  for (let i = 0; r.status === 'moving'; i++) {
    if (i % (hz / 30) === 0) scene.tick(r.time);
    const x = r.x, z = r.z;
    a.advance();
    for (const p of model.probes) {
      jx += p.impulse[0];
      jz += p.impulse[2];
    }
    const [vx, , vz] = model.com.velocity;
    assert(Math.abs(jx - model.com.kg * vx) < 1e-6);
    assert(Math.abs(jz - model.com.kg * vz) < 1e-6);
    assert(Math.hypot(x - r.x, z - r.z) * hz < 3, 'Unexpected position jump');
    if (!a.state.travel && r.time > 5 && Math.hypot(vx, vz) < .02) hold += 1 / hz;
    if (Math.abs(r.across) > Math.abs(peak)) peak = r.across;
    if (kind === 'close' && gait === 'walk' && r.time > 9 && r.time < 10) {
      assert(r.across * side > .35, 'Lost offset during off-center hold');
    }
  }
  const route = a.actions.filter(cmd => cmd.type === 'bypass');
  assert.equal(route[0]?.side, side);
  assert(a.actions.some(cmd => cmd.type === 'wait'));
  if (kind === 'sealed') {
    assert.equal(r.status, 'timeout');
    assert(hold > 10 && r.remaining > 5);
  } else {
    assert.equal(r.status, 'stopped');
    assert(Math.hypot(r.across, r.remaining) < .05);
    if (kind === 'switch') {
      assert.equal(route.at(-1).side, -side);
      assert(peak * side < -.85);
    }
    if (kind === 'late') assert(a.actions.some(cmd => cmd.type === 'return'));
    if (kind === 'close') assert(hold > 1);
  }
  return r;
}

const kinds = ['switch', 'cross', 'close', 'late', 'sealed'];
let runs = 0;
for (const [index, kind] of kinds.entries()) {
  const sides = full ? [1, -1] : [index % 2 ? -1 : 1];
  const gaits = full ? ['walk', 'run'] : [index % 2 ? 'run' : 'walk'];
  for (const side of sides) for (const gait of gaits) {
    const first = journey(kind, side, gait, 240);
    runs++;
    if (full || kind === 'close') {
      const second = journey(kind, side, gait, 480);
      assert(Math.abs(first.remaining - second.remaining) < .05);
      runs++;
    }
  }
  console.log(kind, 'passed');
}
console.log(runs, 'replanning trials, external impulses and continuity passed');
