import { measurePath } from './fiber.mjs';

export function measureMuscle(path, angle) {
  if (path.wrapM) {
    path.lengthM = path.straightM + path.wrapM * (path.arcRad + angle);
    path.momentArmM = -path.wrapM;
  } else measurePath(path, Math.cos(angle), Math.sin(angle));
}

export function createMuscle(path, maxN, radiusM, optimalAngle = 0) {
  measureMuscle(path, 0);
  const restM = path.lengthM * 0.72, tendonM = path.lengthM - restM;
  measureMuscle(path, optimalAngle);
  const optimalM = path.lengthM - tendonM;
  if (![maxN, radiusM, optimalM, restM].every(value => Number.isFinite(value) && value > 0)) {
    throw new RangeError('Expected positive muscle dimensions and force');
  }
  return { path, maxN, radiusM, restM, tendonM, optimalM, stiffness: maxN / (0.13 * tendonM),
    lengthM: restM, activation: 0, tensionN: 0 };
}

export function stepMuscle(unit, excitation, dt) {
  const { path, maxN, stiffness, optimalM, tendonM } = unit;
  const drive = Math.max(0, Math.min(1, excitation));
  unit.activation += (drive - unit.activation) * -Math.expm1(-dt / (drive > unit.activation ? 0.025 : 0.055));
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
  return path.momentArmM * unit.tensionN;
}

export function bellyRadius(unit, lengthM) {
  return unit.radiusM * Math.sqrt(unit.restM / lengthM);
}
