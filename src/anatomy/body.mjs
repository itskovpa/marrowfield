export function buildBody({ heightM, shoulderWidthM, forearmM }) {
  const scale = heightM / 1.76;
  const dimensions = [heightM, shoulderWidthM, forearmM];
  if (!dimensions.every(Number.isFinite) || heightM < 1.4 || heightM > 2.2 ||
      shoulderWidthM < 0.32 * scale || shoulderWidthM > 0.5 * scale ||
      forearmM < 0.21 * scale || forearmM > 0.33 * scale) {
    throw new RangeError('Body dimensions outside the supported proxy range');
  }

  const shoulder = [shoulderWidthM / 2, 1.435 * scale, 0];
  const elbow = [shoulder[0] + 0.074 * scale, 1.123 * scale, 0];
  const palmM = forearmM + 0.069 * scale;
  const handKg = 0.43 * scale ** 3;
  const forearmKg = 1.15 * scale ** 2 * forearmM / 0.265;
  return {
    scale, shoulder, elbow, forearmM, palmM,
    hinge: {
      inertiaKgM2: forearmKg * forearmM ** 2 / 3 + handKg * palmM ** 2,
      massMomentKgM: forearmKg * forearmM / 2 + handKg * palmM,
      minRad: 0,
      maxRad: 145 * Math.PI / 180,
    },
  };
}
