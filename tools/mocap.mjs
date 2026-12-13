import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { spinePivot } from '../src/anatomy/spine.mjs';
import { compose, rotate, transform } from '../src/geometry/frame.mjs';
import { bakePerformance, encodePerformance } from '../src/io/performance.mjs';
import { retargetCmu } from '../src/motion/retarget.mjs';
import { capture, collection } from './captures.mjs';
import { modelCredits } from './credits.mjs';
import { checkPerformance } from './performance-check.mjs';

const body = buildBody(JSON.parse(await readFile('examples/lift.json', 'utf8')).body);
const rig = buildRig(body), skin = buildSkin(rig);
const delta = (first, second) => first.map((value, axis) => value - second[axis]);
const unit = vector => vector.map(value => value / Math.hypot(...vector));
const credits = 'The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.';

function checkSpine(source, frames, correction) {
  let parent = frames.pelvis;
  for (const [region, count] of [['L', 5], ['C', 7]]) {
    for (let number = count; number > 0; number--) {
      const joint = region + number, child = frames[joint];
      const pivot = spinePivot(region, number, body.scale / 1000);
      assert(Math.hypot(...delta(transform(parent, pivot), transform(child, pivot))) < 1e-9, `${joint} detached`);
      parent = child;
    }
  }
  const head = compose(source.head.frame, correction);
  for (const [actual, expected] of [[frames.chest, source.thorax.frame], [frames.head, head]]) {
    for (let index = 0; index < 12; index++) {
      if (index % 4 !== 3) assert(Math.abs(actual[index] - expected[index]) < 1e-9, 'Axial orientation mismatch');
    }
  }
}

const selected = process.argv.slice(2).filter(arg => arg !== '--download');
if (selected.some(item => !collection.some(([name]) => name === item))) throw new Error('Unknown motion name');
for (const [name, id] of collection) {
  if (selected.length && !selected.includes(name)) continue;
  const clip = await capture(id, process.argv.includes('--download'));
  const last = clip.count - 1;
  const map = retargetCmu(rig, clip);
  const correction = rotate([1, 0, 0], clip.headPitchRad), pitches = [];
  const poses = [], errors = { wrist: [], ankle: [] };
  let worst = 0;
  for (let index = 0; index <= last; index++) {
    const source = clip.pose(index), frames = map(source);
    checkSpine(source, frames, correction);
    pitches.push(-Math.asin(Math.max(-1, Math.min(1, frames.head[6]))) * 180 / Math.PI);
    if (index % 2 === 0 || index === last) poses.push(frames);
    for (const side of ['left', 'right']) {
      const joint = (name, point) => transform(frames[`${side}:${name}`], point);
      const shoulder = joint('girdle', body.shoulder), elbow = joint('humerus', [0, 0, 0]);
      const socket = body.shoulder.map((value, axis) => value - body.elbow[axis]);
      assert(Math.hypot(...delta(shoulder, joint('humerus', socket))) < 1e-9, 'Shoulder detached');
      const wrist = joint('hand', [0, -body.forearmM, 0]);
      const hip = joint('pelvis', body.hip), knee = joint('thigh', body.knee), ankle = joint('foot', body.ankle);
      const bone = name => source[side[0] + name];
      for (const [segment, start, end] of [['humerus', shoulder, elbow], ['radius', elbow, wrist],
        ['femur', hip, knee], ['tibia', knee, ankle]]) {
        const reference = bone(segment);
        const chord = Math.hypot(...delta(unit(delta(end, start)), unit(delta(reference.end, reference.start))));
        worst = Math.max(worst, 360 / Math.PI * Math.asin(chord / 2));
      }
      for (const [key, point, segment] of [['wrist', wrist, 'wrist'], ['ankle', ankle, 'tibia']]) {
        errors[key].push(1000 * Math.hypot(...delta(delta(point, hip), delta(bone(segment).end, bone('femur').start))));
      }
    }
  }
  console.log(`${name} ${id}: ${last + 1} source frames, peak segment angle error ${worst.toFixed(5)} degrees`);
  assert(worst < 0.01);
  if (name === 'walk' || name === 'run') {
    const median = pitches.sort((first, second) => first - second)[Math.floor(pitches.length / 2)];
    console.log(`Median head pitch ${median.toFixed(1)} degrees (positive down)`);
    assert(Math.abs(median) < 8, 'Locomotion head pitch outside the neutral preview range');
  }
  for (const [key, values] of Object.entries(errors)) {
    const rms = Math.sqrt(values.reduce((sum, value) => sum + value ** 2, 0) / values.length);
    console.log(`Hip-relative ${key} RMS ${rms.toFixed(1)} mm, max ${Math.max(...values).toFixed(1)} mm`);
  }
  const times = Float32Array.from(poses, (_, index) => Math.min(index * 2, last) / 120);
  const sample = index => skin.deform(poses[index]);
  const performance = bakePerformance(skin, times, sample);
  const { shapes, residualM } = performance.corrections;
  console.log(`${shapes.length} shape corrections, peak local residual ${(1000 * residualM).toFixed(3)} mm`);
  const bytes = encodePerformance(name, performance, [], `${modelCredits(body)} CMU ${id}. ${credits}`);
  checkPerformance(bytes, times, sample);
  await writeFile(`out/mocap/${name}.glb`, bytes);
}
