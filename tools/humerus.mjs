import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readSession } from '../examples/arm.mjs';
import { controls, radians } from '../examples/pose.mjs';
import { poseRig } from '../src/anatomy/pose.mjs';
import { attach } from '../src/geometry/attachment.mjs';
import { crossingPairs } from '../src/geometry/crossings.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { fiberTorque } from '../src/physics/fiber.mjs';

const delta = (first, second) => first.map((value, axis) => value - second[axis]);
const distance = (first, second) => Math.hypot(...delta(first, second));
const round = value => Number(value.toFixed(4));
const example = async name => readSession(JSON.parse(await readFile(new URL(`../examples/${name}.json`, import.meta.url), 'utf8')));
const original = await example('muscle'), fitted = await example('landmarks');

function measures(head, medial, lateral, radius) {
  const across = delta(lateral, medial);
  const up = delta(head, medial.map((value, axis) => (value + lateral[axis]) / 2));
  const length = Math.hypot(...up), width = Math.hypot(...across);
  const cosine = up.reduce((sum, value, axis) => sum + value * across[axis], 0) / (length * width);
  assert(length > 0 && width > 0 && radius > 0 && Math.abs(cosine) < 1);
  return { lengthPerRadius: length / radius, widthPerLength: width / length, inclinationDeg: Math.asin(cosine) / radians };
}

function inspect(session) {
  const { arm, rig } = session;
  const part = arm.parts.find(bone => bone.id === 'humerus');
  const site = name => part.landmarks.find(marker => marker.name === name).point;
  const head = site('Humeral head'), medial = site('Medial epicondyle'), lateral = site('Lateral epicondyle');
  const radius = 0.023 * rig.body.scale;
  for (const point of [medial, lateral, [head[0], head[1] + radius, head[2]]]) {
    assert(distance(attach(part, point).point, point) < 1e-7, 'Landmark no longer meets the mesh');
  }
  const result = measures(head, medial, lateral, radius);
  for (const side of ['left', 'right']) {
    const pose = poseRig(rig, { [side]: { reach: 1, raise: 0.43 } });
    const placed = [head, medial, lateral].map(point => transform(pose[`${side}:humerus`], point));
    const mirrored = measures(...placed, radius);
    for (const key of Object.keys(result)) assert(Math.abs(result[key] - mirrored[key]) < 1e-10);
    const sternum = rig.templates.find(part => part.id === 'clavicle').landmarks[0].point;
    const girdle = pose[`${side}:girdle`];
    assert(distance(transform(girdle, sternum), transform(pose[`${side}:chest`], sternum)) < 1e-10);
    if (rig.body.humerus) assert(distance(placed[0], transform(girdle, rig.body.shoulder)) < 1e-10);
  }
  return result;
}

const baseline = inspect(original), profile = inspect(fitted);
assert.deepEqual(inspect(readSession(JSON.parse(JSON.stringify(fitted.recipe)))), profile);
assert.throws(() => measures([0, 0, 0], [1, 0, 0], [1, 0, 0], 1));
for (const humerus of [null, {}, { distalScale: 1.2, rollDeg: 0 }, { distalScale: 1, rollDeg: 21 }]) {
  assert.throws(() => readSession({ ...fitted.recipe, body: { ...fitted.recipe.body, humerus } }), /Invalid humerus/);
}
const { start, end } = fitted.arm.medialFaces;
const bone = fitted.arm.parts.find(part => part.id === 'humerus');
assert.throws(() => attach(bone, [0, 0, 0], undefined, { start: start + 1, end }), /Invalid attachment region/);
for (const chain of fitted.contraction.chains.filter(chain => chain.key === 'bend')) {
  const { fibers } = chain;
  for (const fiber of fibers) assert(fiber.origin.face >= start && fiber.origin.face < end);
  assert(fiberTorque(fibers, 0, 0) > 0);
  assert.equal(fiberTorque(fibers, 72 * radians, 0), 0);
  assert(fiberTorque(fibers, 145 * radians, 0) < 0);
}

function shoulderGrid({ rig }) {
  const [, , minReach, maxReach] = controls.arm.find(([key]) => key === 'reach');
  const [, , minRaise, maxRaise] = controls.arm.find(([key]) => key === 'raise');
  const parts = rig.parts.filter(part => ['clavicle', 'scapula', 'humerus'].includes(part.bone));
  let crossings = 0, samples = 0;
  for (let reach = minReach; reach <= maxReach; reach += 5) {
    for (let raise = minRaise; raise <= maxRaise; raise += 5) {
      const limb = { reach: reach * radians, raise: raise * radians };
      const pairs = crossingPairs(parts, poseRig(rig, { left: limb, right: limb }));
      if (pairs.length) crossings++;
      samples++;
    }
  }
  return { crossings, samples };
}
const before = shoulderGrid(original), after = shoulderGrid(fitted);
assert.equal(after.crossings, 0);
console.log(`Combined shoulder sweep: ${before.crossings} → ${after.crossings} of ${after.samples} bilateral poses with crossings`);
console.table({ baseline, profile });

async function table(folder, name, digest, count) {
  const data = await readFile(join(folder, name));
  assert.equal(createHash('sha256').update(data).digest('hex'), digest, `Review changed source: ${name}`);
  const [columns, ...lines] = data.toString('utf8').trimEnd().split(/\r?\n/);
  const keys = columns.split(',');
  assert.equal(lines.length, count);
  return lines.map(line => {
    const row = line.split(',');
    assert.equal(row.length, keys.length);
    const number = key => {
      const text = row[keys.indexOf(key)];
      assert(text?.trim() && Number.isFinite(Number(text)), `Missing ${key}`);
      return Number(text);
    };
    assert.equal(number('Whole Humerus 1/0'), 1);
    const point = tag => ['x', 'y', 'z'].map(axis => number(tag + axis));
    return measures(point('HHC'), point('ME'), point('LE'), number('HHR'));
  });
}

if (process.argv[2]) {
  const pairs = await table(process.argv[2], 'paired_humeri_model_data_v1.11.csv',
    'a0d5e1da1f59abf4bba3a1deb27829ff7b337a90833d86b02c6ef22657736dcd', 120);
  const singles = await table(process.argv[2], 'single_humeri_model_data_v1.1.csv',
    'dc93d393862b318761475edece5ff9776115a53a7898cbe458f69123fe072921', 5);
  const summary = {};
  for (const key of Object.keys(profile)) {
    const sorted = pairs.map(row => row[key]).sort((first, second) => first - second);
    const half = sorted.length / 2;
    const median = (sorted[half - 1] + sorted[half]) / 2;
    const error = model => singles.reduce((sum, row) => sum + Math.abs(row[key] - model[key]), 0) / singles.length;
    assert(Math.abs(profile[key] - median) < { lengthPerRadius: 0.01, widthPerLength: 0.001, inclinationDeg: 0.1 }[key]);
    assert(error(profile) < error(baseline), `No improvement on unpaired ${key}`);
    summary[key] = { pairedMedian: round(median), originalMAE: round(error(baseline)), profileMAE: round(error(profile)) };
  }
  console.log('Henninger v1.11, 120 paired calibration rows; absolute errors on 5 unpaired rows');
  console.table(summary);
}
