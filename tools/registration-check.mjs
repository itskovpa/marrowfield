import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildArm, poseArm, shaftIds } from '../src/anatomy/arm.mjs';
import { buildBody } from '../src/anatomy/body.mjs';
import { crossingPairs } from '../src/geometry/crossings.mjs';
import { rotate, transform } from '../src/geometry/frame.mjs';
import { armFrame, elbowSpacing, fitArm, pointsMm } from './registration.mjs';

const shafts = [[[0, 100, 0]], [[20, -80, 5]], [[-20, -80, 5]]];
const reference = armFrame(shafts);
const rotation = rotate([1, 2, 3], 1.4, [231, 30, 65]);
const move = point => transform(rotation, point);
const moved = armFrame(shafts.map(points => points.map(move)));
const landmark = [17, 91, -6];
const recovered = moved(move(landmark));
assert(reference(landmark).every((value, index) => Math.abs(value - recovered[index]) < 1e-10));
assert.throws(() => armFrame([shafts[0], shafts[1], shafts[1]]), RangeError);

const plane = height => ({ points: [[0, height, 0], [1, height, 0], [0, height, 1]], indices: [0, 1, 2] });
const gap = elbowSpacing({ humerus: plane(3), radius: plane(1), ulna: plane(-1) });
assert.deepEqual(gap, { radius: { crossing: false, gapMm: 2 }, ulna: { crossing: false, gapMm: 4 } });
const crossing = { ...plane(0), points: [[0.25, 1, 0.25], [0.25, -1, 0.25], [0.75, -1, 0.25]] };
assert.deepEqual(elbowSpacing({ humerus: plane(0), radius: crossing, ulna: plane(-1) }).radius, { crossing: true, gapMm: null });

const { body } = JSON.parse(await readFile(new URL('../examples/lift.json', import.meta.url), 'utf8'));
const truth = { ...body, upperArmM: 0.285, forearmM: 0.24 };
const arm = buildArm(buildBody(truth));
function specimen(bend, turn) {
  const pose = poseArm(arm, 'left', bend, turn);
  return Object.fromEntries(arm.parts.filter(part => shaftIds.includes(part.id)).map(part =>
    [part.id, { points: pointsMm(part, pose[part.frame]), indices: part.indices }]));
}
const result = fitArm(body, { left: specimen(0, 0), right: specimen(0.3, 0.6) });
assert.deepEqual(result.body, truth);
assert.equal(result.manualDeg + result.turnDeg, 0);
assert.equal(result.left.posed.shaftRmsMm, 0);
assert(Object.values(result.left.posed.endsMm).every(value => value === 0));
assert(result.right.posed.shaftRmsMm > 1);
console.log('Frame, degeneracy, separation, crossing and left-only length recovery passed');

if (process.argv[2]) {
  const atlas = fileURLToPath(new URL('./atlas.mjs', import.meta.url));
  const { registration } = JSON.parse(execFileSync(process.execPath, [atlas, process.argv[2], '--fit'], { encoding: 'utf8' }));
  const candidate = buildArm(buildBody(registration.body));
  const parts = candidate.parts.filter(part => shaftIds.includes(part.id));
  const radians = Math.PI / 180;
  for (const side of ['left', 'right']) {
    const report = registration[side];
    assert(report.posed.shaftRmsMm < report.before.shaftRmsMm);
    const pose = poseArm(candidate, side, registration.manualDeg * radians, registration.turnDeg * radians);
    assert.deepEqual(crossingPairs(candidate.parts, pose), []);
    let tested = 0;
    for (let bend = 0; bend <= 145; bend += 5) {
      for (let turn = 0; turn <= 125; turn += 5) {
        const frames = poseArm(candidate, side, bend * radians, turn * radians);
        assert.deepEqual(crossingPairs(parts, frames), [], `${side} at ${bend}°, ${turn}°`);
        tested++;
      }
    }
    console.log(`${side}: ${tested} poses clear. Shaft RMS ${report.posed.shaftRmsMm} mm, elbow line discrepancy ${report.posed.epicondylarLineDeg}°`);
  }
}
