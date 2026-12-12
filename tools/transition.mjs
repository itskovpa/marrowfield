import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { bakePerformance, encodePerformance } from '../src/io/performance.mjs';
import { elbowResponse } from '../src/motion/elbow-response.mjs';
import { retargetCmu } from '../src/motion/retarget.mjs';
import { strideTransition } from '../src/motion/transition.mjs';
import { capture } from './captures.mjs';
import { modelCredits } from './credits.mjs';
import { checkPerformance } from './performance-check.mjs';

const walk = await capture('02_01'), run = await capture('02_03');
const clip = strideTransition(walk, run, 174, 304, 20, 106);
const body = buildBody(JSON.parse(await readFile('examples/lift.json', 'utf8')).body);
const rig = buildRig(body), skin = buildSkin(rig), map = retargetCmu(rig, clip);
const baseline = [], loaded = [];
const wrist = frames => transform(frames['left:hand'], [0, -body.forearmM, 0]);
const distance = (first, second) => Math.hypot(...first.map((value, axis) => value - second[axis]));
const coarse = elbowResponse(rig, 'left'), fine = elbowResponse(rig, 'left');
let speedChange = 0, priorSpeed, displacement = 0, refinement = 0, travelled = 0;
for (let index = 0; index < clip.count; index++) {
  const pose = clip.pose(index), frames = map(pose);
  if (index <= clip.start) assert.deepEqual(pose, walk.pose(index));
  if (index >= clip.end) {
    const reference = run.pose(106 + index - clip.end);
    for (const key of Object.keys(pose)) assert.deepEqual(pose[key].frame, reference[key].frame);
  }
  if (index) {
    const hip = transform(frames.pelvis, [0, body.hip[1], 0]);
    const last = transform(baseline.at(-1).pelvis, [0, body.hip[1], 0]);
    const speed = 120 * (hip[2] - last[2]);
    assert(hip[2] > last[2]);
    travelled += hip[2] - last[2];
    if (index === clip.start + 1 || index === clip.end + 1) speedChange = Math.max(speedChange, Math.abs(speed - priorSpeed));
    priorSpeed = speed;
    const torque = index > 174 && index <= 192 ? 16 : 0;
    for (let step = 0; step < 2; step++) coarse.advance(frames, torque, 1 / 240);
    for (let step = 0; step < 4; step++) fine.advance(frames, torque, 1 / 480);
  }
  const response = coarse.apply(frames);
  if (index <= 174 || index >= 300) assert.equal(response, frames);
  for (const key of Object.keys(frames)) {
    if (!['left:ulna', 'left:radius', 'left:hand'].includes(key)) assert.deepEqual(response[key], frames[key]);
  }
  const elbow = transform(frames['left:humerus'], [0, 0, 0]);
  assert(Math.abs(distance(elbow, wrist(response)) - body.forearmM) < 1e-8);
  displacement = Math.max(displacement, distance(wrist(response), wrist(frames)));
  refinement = Math.max(refinement, distance(wrist(response), wrist(fine.apply(frames))));
  baseline.push(frames);
  loaded.push(response);
}
console.log({ travelled, speedChange, displacement, refinement });
assert(displacement > 0.1 && refinement < 0.003 && speedChange < 0.15);
const times = Float32Array.from({ length: (clip.count + 1) / 2 }, (_, index) => index / 60);
for (const [name, poses] of [['transition', baseline], ['reaction', loaded]]) {
  const sample = index => skin.deform(poses[index * 2]);
  const credits = `${modelCredits(body, false)} CMU 02_01 and 02_03. The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.`;
  const bytes = encodePerformance(name, bakePerformance(skin, times, sample), [], credits);
  checkPerformance(bytes, times, sample);
  await writeFile(`out/mocap/${name}.glb`, bytes);
}
