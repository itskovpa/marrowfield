import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { stance } from '../src/motion/stance.mjs';
import { stepMetrics } from '../src/motion/step-metrics.mjs';
import { articulatedTree } from '../src/physics/articulated.mjs';
import { walkCycle } from './walk-cycle.mjs';

const dimensions = JSON.parse(await readFile('examples/lift.json')).body;
const rig = buildRig(buildBody(dimensions)), cycle = await walkCycle(dimensions);

// Isolate a single pad from muscle work. A 10 kg mass strikes it at
// 1 m/s without gravity. The pad may return only stored elastic energy.
function drop(hz) {
  const link = { center: [0, 0, 0], pivot: [0, 0, 0], kg: 10, spread: [.1, .1, .1], joints: [] };
  const pad = { stiffness: 150000, damping: 400 };
  const probe = { link, local: link.center, radius: 0, pad };
  const tree = articulatedTree([link], [probe]);
  tree.v[1] = -1;
  tree.locate();
  let energy = link.kg / 2;
  for (let tick = 0; tick < hz / 8; tick++) {
    tree.prepare(0);
    tree.advance(1 / hz, 0);
    const depth = Math.max(0, -probe.position[1]);
    const next = (link.kg * tree.v[1] ** 2 + pad.stiffness * depth ** 2) / 2;
    assert(next <= energy + 1e-10 && probe.impulse[1] >= 0);
    if (!tick) {
      const c = pad.damping + pad.stiffness / hz;
      assert(Math.abs(tree.v[1] + link.kg / (link.kg + c / hz)) < 1e-10);
    }
    energy = next;
  }
  assert(probe.position[1] > 0 && !probe.impulse[1] && energy < link.kg / 2);
}

function measure(gait, hz, runningShoes) {
  const running = gait === 'run';
  const s = stance(rig, hz, { runningShoes });
  s.reference = cycle;
  s.travelTo(gait);
  const { model, dt } = s, weight = model.com.kg * s.gravity;
  const window = new Float64Array(hz / 48);
  const contacts = [], metrics = stepMetrics();
  let impulse = 0, load = 0, peak = 0, sustained = 0, compression = 0, slip = 0, flight = 0;
  let previous, stepPeak = 0;
  for (let tick = 0; tick < hz * 9; tick++) {
    s.step();
    metrics.sample(s);
    assert(!s.bracing && !s.fallen);
    let normal = 0;
    for (const p of model.probes) {
      const [x, y, z] = p.impulse;
      impulse += z;
      assert(y >= 0 && Math.hypot(x, z) <= s.friction * y + 1e-10);
      normal += y;
      if (tick < hz * 3 || p.side == null) continue;
      compression = Math.max(compression, -p.position[1]);
      slip += y * Math.hypot(p.velocity[0], p.velocity[2]) / weight;
    }
    assert(Math.abs(s.momentum.linear[2] - impulse) < 1e-7);
    const i = tick % window.length;
    load += normal - window[i];
    window[i] = normal;
    previous ??= s.steps;
    const landed = s.steps !== previous;
    previous = s.steps;
    if (landed) {
      if (tick >= hz * 3) assert(Math.abs(metrics.values.peakN * dt - stepPeak) < 1e-8);
      stepPeak = 0;
    }
    stepPeak = Math.max(stepPeak, normal);
    if (tick < hz * 3) continue;
    sustained = Math.max(sustained, 48 * load / weight);
    peak = Math.max(peak, normal / (dt * weight));
    if (s.flight) {
      assert(running);
      flight += dt;
    }
    if (landed) {
      const { index, z, knee } = s.trail.at(-1);
      const frame = model.feet[index].frame;
      contacts.push({ index, z, tick, knee, pitch: Math.atan2(frame[9], frame[5]), flight });
      flight = 0;
    }
    const last = contacts.at(-1);
    if (!last) continue;
    if (tick - last.tick === hz / 24) {
      const frame = model.feet[last.index].frame;
      last.flat = Math.atan2(frame[9], frame[5]);
    }
    if (tick - last.tick === hz / 12) last.flexion = s.feet[last.index].knee - last.knee;
  }
  const first = contacts[0], last = contacts.at(-1), count = contacts.length - 1;
  assert(count >= (running ? 17 : 8));
  for (let i = 1; i < contacts.length; i++) {
    const contact = contacts[i], distance = contact.z - contacts[i - 1].z;
    assert(contact.index !== contacts[i - 1].index);
    if (runningShoes && running) {
      assert(distance > .5 && distance < .57 && contact.flight >= .02);
      if (contact.flexion != null) {
        assert(contact.pitch < -.07 && Math.abs(contact.flat) < .07);
        assert(contact.flexion > .19 && contact.flexion < .45);
      }
    } else if (runningShoes) assert(distance > .47 && distance < .55);
  }
  const length = (last.z - first.z) / count, period = (last.tick - first.tick) * dt / count;
  assert(Math.abs(length / period - (running ? 1.65 : .8)) < .01);
  const result = { stepCm: length * 100, cadence: 60 / period, peak, sustained,
    compressionMm: compression * 1000, slipMmPerS: slip * 1000 / 6 };
  console.log(gait, hz, runningShoes ? 'long' : 'previous',
    Object.entries(result).map(([k, v]) => k + ' ' + v.toFixed(2)).join(', '));
  s.travelTo(null);
  for (let i = 0; i < 4 * hz; i++) s.step();
  assert(!s.bracing && !s.travel.active && Math.hypot(s.mass.vx, s.mass.vz) < .02);
  return result;
}

for (const hz of [240, 480]) {
  drop(hz);
  const walk = measure('walk', hz, false), longer = measure('walk', hz, true);
  assert(longer.stepCm > 1.08 * walk.stepCm && longer.peak < .85 * walk.peak);
  assert(longer.compressionMm < 4 && longer.slipMmPerS < 5);
  const before = measure('run', hz, false), after = measure('run', hz, true);
  assert(after.stepCm > 1.15 * before.stepCm);
  assert(after.peak < .8 * before.peak && after.sustained < 1.9);
  assert(after.compressionMm < 8 && after.slipMmPerS < 17);
}
