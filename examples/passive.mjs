import { elbowFibers } from '../src/anatomy/elbow.mjs';
import { fiberTorque } from '../src/physics/fiber.mjs';
import { stepHinge } from '../src/physics/hinge.mjs';

export const releaseControls = [
  ['startDeg', 'Release angle', '°', 1, 0, 145, 140],
  ['slackMm', 'Extra slack', 'mm', 0.1, 0, 6, 2],
  ['stiffnessNPerMm', 'Stiffness', 'N/mm', 0.5, 2, 18, 9],
];

export function readRelease(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid release settings');
  const result = {};
  for (const [id, label, , , min, max, initial] of releaseControls) {
    const value = input[id] === undefined ? initial : input[id];
    if (!Number.isFinite(value) || value < min || value > max) throw new RangeError(`${label}: expected ${min} to ${max}`);
    result[id] = value;
  }
  return result;
}

export function recordRelease(rig, settings, yawDeg, count, ticksPerSecond = 960) {
  const { startDeg, slackMm, stiffnessNPerMm } = readRelease(settings);
  const substeps = ticksPerSecond / 60;
  if (!Number.isInteger(substeps) || substeps < 2 || substeps > 32 || !Number.isInteger(count) || count < 1) {
    throw new RangeError('Expected positive frame count and 120–1920 Hz in multiples of 60');
  }
  const fibers = elbowFibers(rig, yawDeg * Math.PI / 180, slackMm / 1000, stiffnessNPerMm * 1000);
  const { hinge } = rig.body;
  const state = { angle: startDeg * Math.PI / 180, speed: 0 };
  const angle = new Float64Array(count), speed = new Float64Array(count);
  const drag = 0.14;
  for (let frame = 0; frame < count; frame++) {
    angle[frame] = state.angle;
    speed[frame] = state.speed;
    if (frame === count - 1) break;
    for (let tick = 0; tick < substeps; tick++) {
      const torque = fiberTorque(fibers, state.angle, state.speed) - drag * state.speed;
      stepHinge(state, hinge, torque, 1 / ticksPerSecond);
    }
  }
  fiberTorque(fibers, angle[0], speed[0]);
  return { fibers, angle, speed };
}
