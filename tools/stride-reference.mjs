import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { walkingFrames } from '../src/anatomy/walking.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { locomotion } from '../src/motion/locomotion.mjs';
import { stance } from '../src/motion/stance.mjs';
import { strideProfiles } from '../src/motion/muscle-gait.mjs';
import { walkCycle } from './walk-cycle.mjs';

const dimensions = JSON.parse(await readFile('examples/lift.json')).body;
const body = buildBody(dimensions), rig = buildRig(body);
const cycle = await walkCycle(dimensions);
const pitch = f => Math.atan2(f[9], f[5]);
const yaw = f => Math.atan2(f[2], f[10]);

// Read actual segment transforms in both modes. Keep phase alignment
// independent of either controller's footfall clock or tracking targets.
function measure(f) {
  function difference(name, point) {
    return transform(f['left:' + name], point)[2] - transform(f['right:' + name], point)[2];
  }
  return {
    ankle: difference('shin', body.ankle), wrist: difference('hand', [0, -body.forearmM, 0]),
    trunk: yaw(f.chest), lean: pitch(f.chest), head: yaw(f.head), nod: pitch(f.head),
    elbow: pitch(f['left:humerus']) - pitch(f['left:ulna']),
    knee: pitch(f['left:shin']) - pitch(f['left:thigh']),
  };
}

function average(rows) {
  const edges = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1].ankle, b = rows[i].ankle;
    if (a < 0 && b >= 0) edges.push(i - b / (b - a));
  }
  assert(edges.length >= 3);
  const count = edges.length - 1;
  const samples = Array.from({ length: 48 }, (_, j) => {
    const row = {};
    for (let i = 0; i < count; i++) {
      const t = edges[i] + (edges[i + 1] - edges[i]) * j / 48, k = Math.floor(t);
      for (const key of Object.keys(rows[0])) {
        row[key] = (row[key] ?? 0) + (rows[k][key] + (t - k) * (rows[k + 1][key] - rows[k][key])) / count;
      }
    }
    return row;
  });
  // Sampled at 120 Hz, with two steps between same-direction crossings.
  return { samples, period: (edges.at(-1) - edges[0]) / (2 * 120 * count) };
}

function errors(ref, trial) {
  const out = { stepMs: 1000 * Math.abs(trial.period - ref.period) };
  for (const k of Object.keys(ref.samples[0])) {
    const scale = ['ankle', 'wrist'].includes(k) ? 1000 : 180 / Math.PI;
    const squared = ref.samples.reduce((sum, row, i) => sum + (row[k] - trial.samples[i][k]) ** 2, 0);
    out[k] = scale * Math.sqrt(squared / ref.samples.length);
  }
  return out;
}

function sample(gait, hz, type) {
  const speed = strideProfiles[gait].speed, ref = type === 'locomotion';
  const s = ref ? locomotion(body, hz) : stance(rig, hz);
  if (ref) s.steer(speed, 0, 0, gait);
  else {
    if (type === 'tracking') s.reference = cycle;
    s.travelTo(gait);
  }
  const rows = [];
  let start, impulse = 0, flight = 0;
  for (let tick = 0; tick < hz * 9; tick++) {
    s.step();
    assert(!s.fallen && !s.bracing);
    if (!ref) {
      for (const p of s.model.probes) impulse += p.impulse[2];
      assert(Math.abs(s.momentum.linear[2] - impulse) < 1e-7);
    }
    if (tick < hz * 3) continue;
    if (s.flight) flight++;
    start ??= s.mass.z;
    if (tick % (hz / 120)) continue;
    rows.push(measure(ref ? walkingFrames(rig, s, cycle) : s.segmentFrames));
  }
  if (!ref) {
    assert(Math.abs((s.mass.z - start) / 6 - speed) < .035);
    assert(gait === 'walk' ? !flight : flight > .25 * hz);
    s.travelTo(null);
    for (let i = 0; i < 4 * hz; i++) s.step();
    assert(!s.bracing && !s.travel.active && Math.abs(s.mass.vz) < .01);
  }
  return average(rows);
}

function interrupt(gait, hz, test) {
  const s = stance(rig, hz);
  s.reference = test === 'ice' ? null : cycle;
  if (test === 'ice') s.friction = 0;
  s.travelTo(gait);
  for (let i = 0; i < 3 * hz; i++) s.step();
  const momentum = s.momentum.linear[2];
  if (test === 'ice') assert(Math.abs(momentum) < 1e-7);
  else assert(!s.bracing && momentum > 30);
  if (test === 'relax') s.strength = 0;
  else s.friction = 0;
  for (let i = 0; i < 3 * hz; i++) {
    s.step();
    if (test !== 'relax') assert(Math.abs(s.momentum.linear[2] - momentum) < 1e-7);
  }
  assert(s.fallen && s.mass.y < .5, [gait, hz, test].join(' '));
}

for (const gait of ['walk', 'run']) {
  const ref = sample(gait, 240, 'locomotion');
  for (const hz of [240, 480]) {
    const before = errors(ref, sample(gait, hz, 'baseline'));
    const after = errors(ref, sample(gait, hz, 'tracking'));
    console.log(gait, hz, 'Hz, step ms, ankle and wrist mm, angles in degrees');
    for (const row of [before, after]) console.log(Object.entries(row).map(([k, v]) => k + ' ' + v.toFixed(2)).join(', '));
    for (const key of ['stepMs', 'wrist', 'trunk', 'lean', 'head', 'elbow', 'knee']) {
      assert(after[key] < before[key], [gait, hz, key].join(' '));
    }
    assert(after.wrist < (gait === 'walk' ? 25 : 205));
    assert(after.ankle < (gait === 'walk' ? 55 : 90) && after.nod < 1);
    for (const test of ['ice', 'release', 'relax']) interrupt(gait, hz, test);
  }
}
console.log('Reference tracking, braking, loss of traction and loss of muscle drive passed');
