import { rotate, transform } from '../geometry/frame.mjs';
import { hingeFiber } from '../physics/fiber.mjs';

export function elbowFibers({ body, arm }, yawRad, extraSlackM, stiffnessNPerM) {
  const { scale } = body;
  const { pivot, axis } = arm.flexion;
  const hinge = { pivot, axis: transform(rotate([0, 1, 0], yawRad), axis, 0) };
  const point = coordinates => coordinates.map(value => value * 0.001 * scale);
  const bundle = (fixed, moving, slackMm) => hingeFiber(hinge, point(fixed), point(moving),
    0.001 * scale * slackMm + extraSlackM, stiffnessNPerM, 85);
  return [
    bundle([-30, 18, 12], [-22, -22, 2], 26),
    bundle([-30, 13, -17], [-22, 9, -18], 29),
  ];
}
