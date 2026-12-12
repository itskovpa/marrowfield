import { measurePath } from './fiber.mjs';
import { measureCylinder } from './wrap.mjs';
import { measureRoute } from './route.mjs';

export function measureMuscle(path, angle) {
  if (path.spans) throw new TypeError('Measure multi-joint paths with measureRoute');
  if (path.wrap) measureCylinder(path, angle);
  else measurePath(path, Math.cos(angle), Math.sin(angle));
}

export function createMuscle(path, maxN, radiusM, optimalAngle = 0, { activationS = 0.025, deactivationS = 0.055, fiberFraction = 0.72 } = {}) {
  if (!(fiberFraction > 0 && fiberFraction < 1)) throw new RangeError('Invalid fiber fraction');
  if (path.spans) measureRoute(path, new Float64Array(path.arms.length));
  else measureMuscle(path, 0);
  const restM = path.lengthM * fiberFraction, tendonM = path.lengthM - restM;
  if (!path.spans) measureMuscle(path, optimalAngle);
  const optimalM = path.lengthM - tendonM;
  if (![maxN, radiusM, optimalM, restM, activationS, deactivationS].every(value => Number.isFinite(value) && value > 0)) {
    throw new RangeError('Expected positive muscle dimensions, force and time constants');
  }
  return { path, maxN, radiusM, restM, tendonM, optimalM, stiffness: maxN / (0.13 * tendonM),
    activationS, deactivationS, lengthM: restM, activation: 0, tensionN: 0 };
}

export function stepTension(unit, excitation, dt) {
  const { path, maxN, stiffness, optimalM, tendonM } = unit;
  const drive = Math.max(0, Math.min(1, excitation));
  const responseS = drive > unit.activation ? unit.activationS : unit.deactivationS;
  unit.activation += (drive - unit.activation) * -Math.expm1(-dt / responseS);
  const strain = unit.lengthM / optimalM - 1;
  const active = unit.activation * Math.max(0, 1 - 3 * strain * strain);
  const elastic = 2 * Math.max(0, strain - 0.12) ** 2;
  const isometricN = maxN * (active + elastic);
  const drag = maxN * (0.06 + 0.1 * active) / optimalM;
  const gap = path.lengthM - tendonM - unit.lengthM;
  const freeStep = -dt * isometricN / drag;
  const delta = gap <= freeStep ? freeStep : (stiffness * gap - isometricN) / (stiffness + drag / dt);
  unit.lengthM = Math.max(optimalM * 0.4, unit.lengthM + delta);
  unit.tensionN = stiffness * Math.max(0, path.lengthM - unit.lengthM - tendonM);
  return unit.tensionN;
}

export function stepMuscle(unit, excitation, dt) {
  return unit.path.momentArmM * stepTension(unit, excitation, dt);
}

export function bellyRadius(unit, lengthM) {
  return unit.radiusM * Math.sqrt(unit.restM / lengthM);
}

export function bellyLength(unit, frame) {
  return unit.bellyM ? unit.bellyM * unit.length[frame] / unit.restM : unit.length[frame];
}
