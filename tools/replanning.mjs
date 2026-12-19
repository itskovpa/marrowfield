import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { changingGate } from '../src/training/gates.mjs';
import { trainedBypass } from '../src/training/corridor.mjs';
import { navigator } from '../src/training/navigation.mjs';

const full = process.argv.includes('--full');
const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);

// Independently check the articulated probes against the rendered
// axis-aligned gates. The planner uses only a single clearance radius.
function clearance(probe, x0, z0, boxes) {
  const [x, y, z] = probe.position;
  let gap = 1.55 - Math.abs(x - x0);
  for (const box of boxes) {
    const dx = Math.max(0, Math.abs(x - x0 - box.x) - box.width / 2);
    const dy = Math.max(0, -y, y - box.height);
    const dz = Math.max(0, Math.abs(z - z0 - box.z) - box.depth / 2);
    gap = Math.min(gap, Math.hypot(dx, dy, dz));
  }
  return gap - probe.radius;
}

function journey(kind, side, gait, hz) {
  const scene = changingGate(kind, side, gait);
  const a = navigator(body, scene.world, { ...scene.lane, hz }, trainedBypass);
  const { model } = a.state, r = a.result;
  const [x0, , z0] = model.com.position;
  let jx = 0, jz = 0, hold = 0, peak = 0;
  for (let i = 0; r.status === 'moving'; i++) {
    if (i % (hz / 30) === 0) scene.tick(r.time);
    const x = r.x, z = r.z;
    a.advance();
    for (const p of model.probes) {
      assert(clearance(p, x0, z0, scene.boxes) > .05, p.link.name);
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
    if (kind === 'switch' || kind === 'redirect') {
      assert.equal(route.at(-1).side, -side);
      assert(peak * side < -.85);
      if (kind === 'redirect') {
        const align = a.actions.filter(cmd => cmd.type === 'align');
        assert.equal(align.length, 1);
        assert.equal(align[0].side, -side);
        assert(align[0].progress > route[0].progress);
      }
    }
    if (kind === 'late') assert(a.actions.some(cmd => cmd.type === 'return'));
    if (kind === 'close') assert(hold > 1);
  }
  return r;
}

// A manual switch forces an alignment. A second obstruction then
// interrupts the lateral steps, leaving room to finish one more pair.
function interruptedCrossing(side, hz) {
  const scene = changingGate('switch', side, 'walk', Infinity);
  const { blocked } = scene.world;
  let closed = false, switched = false, quiet = 0;
  scene.world.blocked = (x, y, z, r, h) => blocked(x, y, z, r, h) ||
    (closed && Math.abs(side * x + .8) < r + .15 && Math.abs(z - 3.72) < r + .15);
  const a = navigator(body, scene.world, { ...scene.lane, hz }, trainedBypass);
  const r = a.result;
  assert(!scene.switchSide(1));
  while (r.status === 'moving') {
    scene.tick(r.time);
    if (!switched && r.time >= 5.25) {
      switched = scene.switchSide(r.time);
      assert(switched && !scene.switchSide(r.time));
    }
    closed = r.time >= 9.3 && r.time < 11.75;
    a.advance(hz / 30);
    if (closed) {
      assert(r.across * side > .18);
      if (!a.state.travel && Math.hypot(...a.state.model.com.velocity) < .02) quiet++;
    }
  }
  assert(quiet >= 15);
  assert.equal(a.actions.filter(cmd => cmd.type === 'align').length, 2);
  assert.equal(r.status, 'stopped');
  assert(Math.hypot(r.across, r.remaining) < .05);
}

const kinds = ['switch', 'cross', 'close', 'late', 'sealed', 'redirect'];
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
for (const side of full ? [1, -1] : [1]) {
  for (const hz of full ? [240, 480] : [240]) {
    interruptedCrossing(side, hz);
    runs++;
  }
}
console.log(runs, 'replanning trials, interrupted sidesteps, external impulses and continuity passed');
