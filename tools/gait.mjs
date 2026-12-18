import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { walkingFrames } from '../src/anatomy/walking.mjs';
import { locomotion } from '../src/motion/locomotion.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { retargetCmu } from '../src/motion/retarget.mjs';
import { walkCycle } from './walk-cycle.mjs';
import { capture } from './captures.mjs';

const dimensions = JSON.parse(await readFile('examples/lift.json')).body;
const body = buildBody(dimensions), rig = buildRig(body);
const download = process.argv.includes('--download');
if (download) await capture('02_01', true);
const cycle = await walkCycle(dimensions);
const mean = values => values.reduce((sum, v) => sum + v, 0) / values.length;
const trials = [['02_02', 0, 297], ['07_01', 0, 315], ['07_04', 0, 448], ['81_04', 420, 740]];
const independent = [['08_01', 0, 276], ['08_04', 0, 483]];

function sample(frames, yaw) {
  const sine = Math.sin(yaw), cosine = Math.cos(yaw);
  const ahead = p => p[0] * sine + p[2] * cosine;
  const across = p => p[0] * cosine - p[2] * sine;
  const angle = (a, b) => Math.atan2(ahead(b) - ahead(a), a[1] - b[1]);
  const [left, right] = ['left:', 'right:'].map(key => {
    const hip = transform(frames[key + 'pelvis'], body.hip);
    const knee = transform(frames[key + 'thigh'], body.knee);
    const ankle = transform(frames[key + 'shin'], body.ankle);
    const wrist = transform(frames[key + 'hand'], [0, -body.forearmM, 0]);
    const foot = frames[key + 'foot'];
    return { ankle, reach: ahead(wrist), bend: angle(hip, knee) - angle(knee, ankle),
      pitch: Math.atan2(-foot[6], sine * foot[2] + cosine * foot[10]) };
  });
  return { lead: ahead(left.ankle) - ahead(right.ankle), width: across(left.ankle) - across(right.ankle),
    travel: ahead(transform(frames.pelvis, [0, body.hip[1], 0])),
    arms: left.reach - right.reach, knees: left.bend - right.bend, feet: left.pitch - right.pitch,
    chest: Math.asin(frames.chest[4]), head: Math.asin(frames.head[4]) };
}

// Align by maximum ankle separation along travel, independent of the controller's contact flags.
function strides(rows) {
  const peaks = [];
  for (let i = 4; i < rows.length - 4; i++) {
    const distance = Math.abs(rows[i].lead);
    if (distance < 0.3 || rows.slice(i - 4, i + 5).some(row => Math.abs(row.lead) > distance)) continue;
    const previous = peaks.at(-1);
    if (previous != null && rows[previous].lead * rows[i].lead > 0) {
      if (Math.abs(rows[previous].lead) < distance) peaks[peaks.length - 1] = i;
    } else peaks.push(i);
  }
  assert(peaks.length >= 3, 'Expected alternating steps');
  const duration = (peaks.at(-1) - peaks[0]) / (peaks.length - 1) / 120;
  const speed = (rows[peaks.at(-1)].travel - rows[peaks[0]].travel) / (peaks.at(-1) - peaks[0]) * 120;
  const width = mean(peaks.map(i => rows[i].width));
  const channels = {};
  for (const name of ['lead', 'arms', 'knees', 'feet', 'chest', 'head']) {
    const offset = mean(rows.slice(peaks[0], peaks.at(-1)).map(row => row[name]));
    channels[name] = Array.from({ length: 32 }, (_, phase) => mean(peaks.slice(1).map((end, index) => {
      const start = peaks[index], t = start + (end - start) * phase / 32, k = Math.floor(t);
      const value = rows[k][name] + (rows[k + 1][name] - rows[k][name]) * (t - k);
      return Math.sign(rows[start].lead) * (value - offset);
    })));
  }
  return { speed, duration, width, channels, count: peaks.length - 1 };
}

function simulate(speed) {
  const state = locomotion(body), rows = [];
  state.steer(speed);
  for (let i = 0; i < 1440; i++) {
    state.step();
    if (i >= 480 && i % 2 === 0) rows.push(sample(walkingFrames(rig, state, cycle), 0));
  }
  assert(!state.fallen);
  return strides(rows);
}

async function compare(id, start, end) {
  const clip = await capture(id, download), map = retargetCmu(rig, clip);
  const a = clip.rootAt(start), b = clip.rootAt(end);
  const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
  const ref = strides(Array.from({ length: end - start + 1 }, (_, i) => sample(map(clip.pose(start + i)), yaw)));
  const sim = simulate(Math.min(1.4, ref.speed));
  if (process.argv.includes('--detail')) {
    for (const source of [ref, sim]) {
      for (const name of ['lead', 'arms', 'knees', 'feet']) {
        const distance = name === 'lead' || name === 'arms';
        console.log(name, distance ? 'mm' : 'deg', source.channels[name].filter((_, i) => i % 2 === 0)
          .map(v => Math.round(v * (distance ? 1000 : 180 / Math.PI))).join(' '));
      }
    }
  }
  const errors = {};
  for (const [name, values] of Object.entries(ref.channels)) {
    const rms = Math.sqrt(mean(values.map((v, i) => (v - sim.channels[name][i]) ** 2)));
    errors[name] = rms * (['lead', 'arms'].includes(name) ? 1000 : 180 / Math.PI);
  }
  console.log(id, ref.count, 'steps, reference / simulated (m/s, ms, mm)',
    ...[ref, sim].map(v => [v.speed.toFixed(2), Math.round(v.duration * 1000), Math.round(v.width * 1000)].join(' ')),
    'RMS', Object.entries(errors).map(([k, v]) => k + ' ' + v.toFixed(1)).join(', '));
  return { id, ms: Math.abs(ref.duration - sim.duration) * 1000, mm: Math.abs(ref.width - sim.width) * 1000, ...errors };
}

async function snapshot(path) {
  assert(cycle && path);
  const state = locomotion(body), samples = [];
  state.steer(1);
  while (state.steps < 4 && state.time < 5) state.step();
  assert.equal(state.steps, 4);
  for (let frame = 0; frame < 90; frame++) {
    samples.push({ mass: { ...state.mass }, feet: state.feet.map(foot => ({ ...foot })),
      frames: walkingFrames(rig, state, cycle) });
    for (let i = 0; i < 8; i++) state.step();
  }
  await writeFile(path, JSON.stringify(samples, (_, v) => ArrayBuffer.isView(v) ? Array.from(v) : v), { flag: 'wx' });
}

async function report(group, label) {
  console.log(label);
  const results = [];
  for (const trial of group) {
    try {
      results.push(await compare(...trial));
    } catch (error) {
      if (error.code !== 'ENOENT' || download) throw error;
      console.log(trial[0], 'uncached, use --download to include');
    }
  }
  if (!results.length) return;
  const averages = Object.fromEntries(Object.keys(results[0]).slice(1).map(k => [k, mean(results.map(r => r[k]))]));
  console.log('Mean absolute timing and width errors, then phase RMS (mm or degrees)',
    Object.entries(averages).map(([k, v]) => k + ' ' + v.toFixed(2)).join(', '));
  if (results.length === group.length) return averages;
}

if (process.argv[2] === '--snapshot') await snapshot(process.argv[3]);
else {
  const fit = await report(trials, 'Calibration');
  await report(independent, 'Separate performer');
  if (cycle && fit && !process.argv.includes('--report-only')) {
    assert(fit.ms < 65 && fit.mm < 20 && fit.lead < 95 && fit.arms < 105);
    assert(fit.knees < 20 && fit.feet < 28 && fit.chest < 1 && fit.head < 1.6);
  }
}
