import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { walkingFrames } from '../src/anatomy/walking.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { locomotion } from '../src/motion/locomotion.mjs';
import { stance } from '../src/motion/stance.mjs';
import { stepMetrics } from '../src/motion/step-metrics.mjs';
import { strideProfiles } from '../src/motion/muscle-gait.mjs';
import { walkCycle } from './walk-cycle.mjs';
import { capture } from './captures.mjs';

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
  const s = ref ? locomotion(body, hz) : stance(rig, hz, { runningShoes: type === 'long' });
  if (ref) s.steer(speed, 0, 0, gait);
  else {
    if (type === 'tracking' || type === 'long') s.reference = cycle;
    s.travelTo(gait);
  }
  const rows = [];
  const metrics = stepMetrics();
  let start, impulse = 0, flight = 0, peak = 0, loadedSteps = 0, flyingSteps = 0;
  // Integrate over the same 1/48 s window at both physics rates.
  const window = new Float64Array(hz / 48);
  let load = 0, impact = 0, singleTick = 0, previousStep;
  for (let tick = 0; tick < hz * 9; tick++) {
    s.step();
    assert(!s.fallen && !s.bracing);
    if (!ref) {
      metrics.sample(s);
      let normal = 0;
      for (const p of s.model.probes) {
        impulse += p.impulse[2];
        normal += p.impulse[1];
      }
      const index = tick % window.length;
      load += normal - window[index];
      window[index] = normal;
      assert(Math.abs(s.momentum.linear[2] - impulse) < 1e-7);
    }
    if (tick < hz * 3) continue;
    if (s.flight) flight++;
    if (!ref) {
      const weight = s.model.com.kg * s.gravity;
      impact = Math.max(impact, load * 48 / weight);
      singleTick = Math.max(singleTick, window[tick % window.length] * hz / weight);
      previousStep ??= s.steps;
      if (s.steps !== previousStep) {
        previousStep = s.steps;
        const { length, speed, cadence, knee, flight } = metrics.values;
        assert(Math.abs(length * cadence / 60 - speed) < 1e-8);
        peak = Math.max(peak, knee);
        if (flight >= .015) flyingSteps++;
        loadedSteps++;
      }
    }
    start ??= s.mass.z;
    if (tick % (hz / 120)) continue;
    rows.push(measure(ref ? walkingFrames(rig, s, cycle) : s.segmentFrames));
  }
  if (!ref) {
    assert(Math.abs((s.mass.z - start) / 6 - speed) < .035);
    assert(gait === 'walk' ? !flight : flight > .25 * hz);
    if (gait === 'run' && type === 'tracking') {
      console.log(hz, 'Hz, peak knee bend', (180 * peak / Math.PI).toFixed(1), 'degrees,',
        flyingSteps, 'of', loadedSteps, 'steps with flight, peak 1/48 s and single tick loads',
        impact.toFixed(2), singleTick.toFixed(2), 'body weights');
      assert(peak > 1.35 && loadedSteps >= 18 && flyingSteps >= .8 * loadedSteps && impact < 2.6);
      // Discrete impact peaks depend on dt. Keep separate regression
      // bounds alongside the common window, in body weights.
      assert(singleTick < (hz === 240 ? 3.3 : 5.5));
    }
    s.travelTo(null);
    for (let i = 0; i < 4 * hz; i++) s.step();
    assert(!s.bracing && !s.travel.active && Math.abs(s.mass.vz) < .01);
  }
  return average(rows);
}

function interrupt(gait, hz, test, runningShoes) {
  const s = stance(rig, hz, { runningShoes });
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

// The recorded runner moves at a different speed. Report the reference
// separately so a difference in pace cannot pass or fail the solver.
const recorded = await capture('02_03').catch(e => {
  if (e.code !== 'ENOENT') throw e;
});
if (recorded) {
  let peak = 0;
  for (let i = 0; i <= 160; i++) {
    const { lfemur, ltibia } = recorded.pose(i);
    const pitch = bone => Math.atan2(bone.end[2] - bone.start[2], bone.start[1] - bone.end[1]);
    peak = Math.max(peak, pitch(lfemur) - pitch(ltibia));
  }
  const speed = (recorded.rootAt(160)[2] - recorded.rootAt(0)[2]) * 120 / 160;
  console.log('CMU 02_03 first 161 frames,', speed.toFixed(2), 'm/s along +Z, peak left knee bend',
    (180 * peak / Math.PI).toFixed(1), 'degrees in the sagittal plane');
}

for (const gait of ['walk', 'run']) {
  const ref = sample(gait, 240, 'locomotion');
  for (const hz of [240, 480]) {
    const before = errors(ref, sample(gait, hz, 'baseline'));
    const after = errors(ref, sample(gait, hz, 'tracking'));
    const long = errors(ref, sample(gait, hz, 'long'));
    console.log(gait, hz, 'Hz, step ms, ankle and wrist mm, angles in degrees');
    for (const [name, row] of Object.entries({ before, after, long })) {
      console.log(name, Object.entries(row).map(([k, v]) => k + ' ' + v.toFixed(2)).join(', '));
    }
    // Longer steps deliberately change ankle separation. Keep the
    // compact reference gates below and compare the new cadence too.
    assert(long.stepMs < after.stepMs && long.wrist < (gait === 'walk' ? 25 : 180));
    assert(long.lean < 1.5 && long.nod < 1 && long.head < 3);
    for (const key of ['stepMs', 'wrist', 'trunk', 'lean', 'head', 'elbow', 'knee']) {
      assert(after[key] < before[key], [gait, hz, key].join(' '));
    }
    assert(after.wrist < (gait === 'walk' ? 25 : 180));
    if (gait === 'run') assert(after.knee < 35 && after.lean < 1.5);
    assert(after.ankle < (gait === 'walk' ? 55 : 90) && after.nod < 1);
    for (const test of ['ice', 'release', 'relax']) {
      interrupt(gait, hz, test, false);
      interrupt(gait, hz, test, true);
    }
  }
}
// Stop on opposite legs, including late in the swing after a lateral push.
for (const hz of [240, 480]) for (const runningShoes of [false, true]) {
  for (const [speed, stop, push] of [[1.55, 7.5, 0], [1.65, 5.08, 0], [1.65, 5.36, 0],
    [1.65, 7.8, -3], [1.65, 7.8, 3], [1.7, 7.5, 0]]) {
    const s = stance(rig, hz, { runningShoes });
    s.reference = null;
    s.travelTo('run', speed);
    for (let i = 0; i < Math.round(stop * hz); i++) {
      if (push && i === 3 * hz) s.push('chest', push, 0);
      s.step();
    }
    assert(s.travel.active && !s.bracing);
    s.travelTo(null);
    for (let i = 0; i < 3.5 * hz; i++) s.step();
    assert(!s.bracing && !s.travel.active && Math.hypot(s.mass.vx, s.mass.vz) < .02,
      [hz, speed, stop, push].join(' '));
  }
  for (const gait of ['walk', 'run']) {
    const s = stance(rig, hz, { runningShoes });
    s.reference = cycle;
    s.travelTo(gait);
    for (let i = 0; i < Math.round(3.8 * hz); i++) s.step();
    s.travelTo(null);
    for (let i = 0; i < 4 * hz && s.travel.active; i++) s.step();
    assert(!s.bracing && !s.travel.active && Math.abs(s.feet[0].z - s.feet[1].z) < .015);
    const steps = s.steps;
    s.travelTo('run');
    s.step();
    assert.equal(s.mode, 'Preparing');
    for (let i = 0; i < 8 * hz; i++) s.step();
    assert(!s.bracing && s.travel.active && s.steps - steps >= 18);
  }
}
console.log('Reference tracking, braking, lateral pushes, loss of traction and loss of muscle drive passed');
