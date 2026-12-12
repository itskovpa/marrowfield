const dot = (first, second) => first[0] * second[0] + first[1] * second[1] + first[2] * second[2];

export function hingeFiber({ axis, pivot }, fixed, moving, slackM, stiffnessNPerM, dampingNsPerM) {
  const magnitude = Math.hypot(...axis);
  if (![axis, pivot, fixed, moving].every(vector => vector.length === 3 && vector.every(Number.isFinite)) ||
      ![magnitude, slackM, stiffnessNPerM, dampingNsPerM].every(Number.isFinite) ||
      magnitude <= 0 || slackM <= 0 || stiffnessNPerM < 0 || dampingNsPerM < 0) {
    throw new RangeError('Invalid hinge fiber geometry or material');
  }
  const unit = axis.map(value => value / magnitude);
  const offset = point => point.map((value, index) => value - pivot[index]);
  const start = offset(fixed), end = offset(moving);
  const axial = dot(start, unit) * dot(end, unit);
  const tangent = [unit[1] * end[2] - unit[2] * end[1], unit[2] * end[0] - unit[0] * end[2],
    unit[0] * end[1] - unit[1] * end[0]];
  return {
    fixed, moving, slackM, stiffnessNPerM, dampingNsPerM,
    constant: dot(start, start) + dot(end, end) - 2 * axial,
    cosine: -2 * (dot(start, end) - axial), sine: -2 * dot(start, tangent),
    lengthM: 0, momentArmM: 0, tensionN: 0, energyJ: 0,
  };
}

export function measurePath(fiber, cosine, sine) {
  const squared = fiber.constant + fiber.cosine * cosine + fiber.sine * sine;
  fiber.lengthM = Math.sqrt(Math.max(0, squared));
  fiber.momentArmM = fiber.lengthM ? (fiber.cosine * sine - fiber.sine * cosine) / (2 * fiber.lengthM) : 0;
}

export function fiberTorque(fibers, angle, speed) {
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  let torqueNm = 0;
  for (const fiber of fibers) {
    measurePath(fiber, cosine, sine);
    const stretchM = Math.max(0, fiber.lengthM - fiber.slackM);
    const elasticN = fiber.stiffnessNPerM * stretchM;
    fiber.energyJ = 0.5 * elasticN * stretchM;
    fiber.tensionN = stretchM > 0 ? Math.max(0, elasticN - fiber.dampingNsPerM * fiber.momentArmM * speed) : 0;
    torqueNm += fiber.momentArmM * fiber.tensionN;
  }
  return torqueNm;
}
