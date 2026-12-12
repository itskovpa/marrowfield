import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { transform } from '../src/geometry/frame.mjs';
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

const selected = process.argv.slice(2).filter(arg => arg !== '--download');
if (selected.some(item => !collection.some(([name]) => name === item))) throw new Error('Unknown motion name');
for (const [name, id] of collection) {
  if (selected.length && !selected.includes(name)) continue;
  const clip = await capture(id, process.argv.includes('--download'));
  const last = clip.count - 1;
  const map = retargetCmu(rig, clip);
  const poses = [], errors = { wrist: [], ankle: [] };
  let worst = 0;
  for (let index = 0; index <= last; index++) {
    const source = clip.pose(index), frames = map(source);
    if (index % 2 === 0 || index === last) poses.push(frames);
    for (const side of ['left', 'right']) {
      const joint = (name, point) => transform(frames[`${side}:${name}`], point);
      const shoulder = joint('chest', body.shoulder), elbow = joint('humerus', [0, 0, 0]);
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
  for (const [key, values] of Object.entries(errors)) {
    const rms = Math.sqrt(values.reduce((sum, value) => sum + value ** 2, 0) / values.length);
    console.log(`Hip-relative ${key} RMS ${rms.toFixed(1)} mm, max ${Math.max(...values).toFixed(1)} mm`);
  }
  const times = Float32Array.from(poses, (_, index) => Math.min(index * 2, last) / 120);
  const sample = index => skin.deform(poses[index]);
  const bytes = encodePerformance(name, bakePerformance(skin, times, sample), [], `${modelCredits(body, false)} CMU ${id}. ${credits}`);
  checkPerformance(bytes, times, sample);
  await writeFile(`out/mocap/${name}.glb`, bytes);
}
