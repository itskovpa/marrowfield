import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { radians, readSession } from '../examples/arm.mjs';
import { recordRelease } from '../examples/passive.mjs';
import { poseArm } from '../src/anatomy/arm.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { fiberTorque } from '../src/physics/fiber.mjs';

const args = process.argv.slice(2);
const path = args.find(arg => arg !== '--sweep') ?? new URL('../examples/lift.json', import.meta.url);
const session = readSession(JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')));
const { rig, lift, recipe } = session;
const { release, yawDeg } = recipe.workbench;
const count = lift.times.length;

function verifyGeometry(side, yaw) {
  const { fibers } = recordRelease(rig, release, yaw, 1);
  function distance(fiber, angle) {
    const pose = poseArm(rig.arm, side, angle, 0, yaw * radians);
    const start = transform(pose.humerus, fiber.fixed), end = transform(pose.ulna, fiber.moving);
    return Math.hypot(...start.map((value, index) => value - end[index]));
  }
  const step = 1e-5;
  for (let degrees = 0; degrees <= 145; degrees++) {
    const angle = degrees * radians;
    const elastic = fiberTorque(fibers, angle, 0);
    for (const fiber of fibers) {
      assert(Math.abs(fiber.lengthM - distance(fiber, angle)) < 1e-12, 'Anchor distance');
      const derivative = (distance(fiber, angle + step) - distance(fiber, angle - step)) / (2 * step);
      assert(Math.abs(fiber.momentArmM + derivative) < 1e-9, 'Signed moment arm');
      assert(Math.abs(fiber.tensionN - fiber.stiffnessNPerM * Math.max(0, fiber.lengthM - fiber.slackM)) < 1e-10);
    }
    for (const speed of [-100, -1, 1, 100]) {
      const torque = fiberTorque(fibers, angle, speed);
      assert((torque - elastic) * speed <= 1e-10, 'Damping added power');
      for (const fiber of fibers) {
        assert(fiber.tensionN >= 0, 'Compression');
        if (fiber.lengthM <= fiber.slackM) assert.equal(fiber.tensionN, 0, 'Slack pull');
      }
    }
  }
  assert(fiberTorque(fibers, 0, 0) >= 0 && fiberTorque(fibers, 145 * radians, 0) <= 0, 'End torques');
}

function difference(first, second) {
  let peak = 0;
  for (let frame = 0; frame < count; frame++) peak = Math.max(peak, Math.abs(first.angle[frame] - second.angle[frame]));
  return peak / radians;
}

function verifyRelease(model, settings, yaw) {
  const track = recordRelease(model, settings, yaw, count);
  const { angle, speed, fibers } = track;
  const { hinge } = model.body;
  let previous = Infinity;
  for (let frame = 0; frame < count; frame++) {
    assert(angle[frame] >= hinge.minRad && angle[frame] <= hinge.maxRad, 'Hinge bounds');
    fiberTorque(fibers, angle[frame], speed[frame]);
    let energy = 0.5 * hinge.inertiaKgM2 * speed[frame] ** 2;
    for (const fiber of fibers) energy += fiber.energyJ;
    assert(energy <= previous + 1e-10, 'Release gained energy');
    previous = energy;
  }
  const error = difference(track, recordRelease(model, settings, yaw, count, 1920));
  assert(error < 0.3, `Release refinement error: ${error}°`);
  return { track, error };
}

for (const side of ['left', 'right']) for (const yaw of [-8, yawDeg, 8]) verifyGeometry(side, yaw);
const extended = recordRelease(rig, { startDeg: 0 }, 0, 2);
const bent = recordRelease(rig, { startDeg: 145 }, 0, 2);
assert(extended.speed[1] > 0 && bent.speed[1] < 0, 'Expected opposing releases with default material');
const resting = recordRelease(rig, { startDeg: 72 }, 0, count);
assert(resting.angle.every(angle => angle === resting.angle[0]) && resting.speed.every(speed => speed === 0), 'Slack drift');
console.log('Bilateral anchors, moment arms, tension and damping checked at 1° intervals');
const { track, error } = verifyRelease(rig, release, yawDeg);
const coarse = difference(track, recordRelease(rig, release, yawDeg, count, 480));
console.log(`Release ${release.startDeg}° → ${(track.angle.at(-1) / radians).toFixed(3)}° over ${lift.times.at(-1)} s`);
console.log(`Max angle difference: 480/960 Hz ${coarse.toFixed(4)}°, 960/1920 Hz ${error.toFixed(4)}°`);

if (args.includes('--sweep')) {
  let peak = 0, samples = 0;
  for (const heightM of [1.4, 1.76, 2.2]) {
    const scale = heightM / 1.76;
    for (const [forearm, hand] of [[0.21, 0.14], [0.33, 0.22]]) {
      const body = { heightM, shoulderWidthM: 0.38 * scale, forearmM: forearm * scale, handM: hand * scale,
        humerus: rig.body.humerus, upperArmM: rig.body.upperArmM * scale / rig.body.scale };
      const model = readSession({ ...recipe, body, workbench: { take: 'lift' } }).rig;
      for (const yaw of [-8, 0, 8]) for (const startDeg of [0, 5, 72, 140, 145]) {
        for (const slackMm of [0, 2, 6]) for (const stiffnessNPerMm of [2, 9, 18]) {
          const sample = verifyRelease(model, { startDeg, slackMm, stiffnessNPerMm }, yaw);
          peak = Math.max(peak, sample.error);
          samples++;
        }
      }
    }
  }
  console.log(`${samples} releases: peak 960/1920 Hz difference ${peak.toFixed(4)}°, no sampled energy gain above 1e-10 J`);
}
