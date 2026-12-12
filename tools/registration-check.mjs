import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildArm, poseArm, shaftIds } from '../src/anatomy/arm.mjs';
import { buildBody } from '../src/anatomy/body.mjs';
import { crossingPairs } from '../src/geometry/crossings.mjs';
import { rotate, transform } from '../src/geometry/frame.mjs';
import { armFrame, elbowSpacing, fitArm, pointsMm, trialFrames } from './registration.mjs';

const shafts = [[[0, 100, 0]], [[20, -80, 5]], [[-20, -80, 5]]];
const reference = armFrame(shafts);
const rotation = rotate([1, 2, 3], 1.4, [231, 30, 65]);
const move = point => transform(rotation, point);
const moved = armFrame(shafts.map(points => points.map(move)));
const landmark = [17, 91, -6];
const recovered = moved(move(landmark));
assert(reference(landmark).every((value, index) => Math.abs(value - recovered[index]) < 1e-10));
assert.throws(() => armFrame([shafts[0], shafts[1], shafts[1]]), RangeError);
assert.throws(() => armFrame(shafts, [0, 0, 0]), RangeError);

const plane = height => ({ points: [[0, height, 0], [1, height, 0], [0, height, 1]], indices: [0, 1, 2] });
const gap = elbowSpacing({ humerus: plane(3), radius: plane(1), ulna: plane(-1) });
assert.deepEqual([gap.radius.surfaceMm, gap.ulna.surfaceMm], [2, 4]);
assert.deepEqual([gap.radius.gapMm, gap.ulna.gapMm], [2, 4]);
assert(!gap.radius.crossing && !gap.ulna.crossing);
const crossing = { ...plane(0), points: [[0.25, 1, 0.25], [0.25, -1, 0.25], [0.75, -1, 0.25]] };
const hit = elbowSpacing({ humerus: plane(0), radius: crossing, ulna: plane(-1) }).radius;
assert(hit.crossing && hit.gapMm === null && hit.surfaceMm === 0);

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
assert.equal(result.fixedAxis.tilted.left.shaftRmsMm, 0);
assert.equal(result.fixedAxis.tilted.carryDeg, 0);
console.log('Frame, degeneracy, separation, crossing and left-only length recovery passed');

if (process.argv[2]) {
  const atlas = fileURLToPath(new URL('./atlas.mjs', import.meta.url));
  const { registration } = JSON.parse(execFileSync(process.execPath, [atlas, process.argv[2], '--fit'], { encoding: 'utf8' }));
  const candidate = buildArm(buildBody(registration.body));
  const parts = candidate.parts.filter(part => shaftIds.includes(part.id));
  const radians = Math.PI / 180;
  const { before, fitted, tilted } = registration.fixedAxis;
  for (const pair of [...Object.values(registration.elbow), fitted.elbow, tilted.elbow]) {
    for (const gap of Object.values(pair)) {
      assert(gap.surfaceMm >= 0);
      assert(gap.crossing ? gap.surfaceMm === 0 : gap.surfaceMm <= gap.gapMm);
    }
  }
  assert(tilted.elbow.radius.crossing, 'Revisit the rejected tilted pose');
  for (const side of ['left', 'right']) {
    const report = registration[side];
    assert(report.posed.shaftRmsMm < report.before.shaftRmsMm);
    const pose = poseArm(candidate, side, registration.manualDeg * radians, registration.turnDeg * radians);
    assert.deepEqual(crossingPairs(candidate.parts, pose), []);
    const trial = angles => trialFrames(candidate, side, angles.manualDeg * radians, angles.turnDeg * radians, angles.carryDeg * radians);
    assert.deepEqual(crossingPairs(candidate.parts, trial(fitted)), []);
    assert(crossingPairs(parts, trial(tilted)).some(([first, second]) => first === 'humerus' && second === 'radius'));
    assert(fitted[side].shaftRmsMm < before[side].shaftRmsMm);
    assert(tilted[side].shaftRmsMm < fitted[side].shaftRmsMm);
    assert(fitted[side].epicondylarLineDeg < before[side].epicondylarLineDeg);
    assert(fitted[side].endsMm.medial > before[side].endsMm.medial);
    assert(registration.elbow[side].ulna.surfaceMm < registration.elbow[side].ulna.gapMm);
    console.log(`${side}: fixed lateral ${fitted[side].shaftRmsMm} mm RMS, ${tilted.carryDeg}° tilt rejected for crossing`);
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
