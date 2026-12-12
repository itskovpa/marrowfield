export function buildBody({ heightM, shoulderWidthM, forearmM, upperArmM, handM }) {
  const scale = heightM / 1.76;
  if (upperArmM === undefined) upperArmM = Math.hypot(0.074, 0.312) * scale;
  if (handM === undefined) handM = 0.176 * scale;
  const dimensions = [heightM, shoulderWidthM, forearmM, upperArmM, handM];
  if (!dimensions.every(Number.isFinite) || heightM < 1.4 || heightM > 2.2 ||
      shoulderWidthM < 0.32 * scale || shoulderWidthM > 0.5 * scale ||
      upperArmM < 0.26 * scale || upperArmM > 0.39 * scale ||
      handM < 0.14 * scale || handM > 0.22 * scale ||
      forearmM < 0.21 * scale || forearmM > 0.33 * scale) {
    throw new RangeError('Body dimensions outside the supported proxy range');
  }

  const shoulder = [shoulderWidthM / 2, 1.435 * scale, 0];
  const lateralM = 0.074 * scale;
  const elbow = [shoulder[0] + lateralM, shoulder[1] - Math.sqrt(upperArmM ** 2 - lateralM ** 2), 0];
  const handScale = handM / 0.176;
  const palmM = forearmM + 0.069 * handScale;
  const handKg = 0.43 * handScale ** 3;
  const forearmKg = 1.15 * scale ** 2 * forearmM / 0.265;
  return {
    scale, shoulder, elbow, upperArmM, forearmM, handM, palmM,
    hinge: {
      inertiaKgM2: forearmKg * forearmM ** 2 / 3 + handKg * palmM ** 2,
      massMomentKgM: forearmKg * forearmM / 2 + handKg * palmM,
      minRad: 0,
      maxRad: 145 * Math.PI / 180,
    },
  };
}
