import { hingeFiber, measurePath } from './fiber.mjs';

export function compileRoute(nodes, joints, bellyIndex) {
  const spans = [], moving = [];
  let fixedM = 0;
  for (let index = 1; index < nodes.length; index++) {
    const start = nodes[index - 1], end = nodes[index];
    if (end.bridge) continue;
    const span = { start, end };
    spans.push(span);
    if (start.frame === end.frame) {
      fixedM += Math.hypot(...start.point.map((value, axis) => value - end.point[axis]));
    } else {
      const joint = joints.get(`${start.frame}/${end.frame}`);
      if (!joint) throw new RangeError(`Unmapped span ${start.frame}/${end.frame}`);
      const fiber = hingeFiber(joint.hinge, start.point, end.point, 1, 0, 0);
      moving.push({ ...joint, fiber });
    }
  }
  const belly = spans[bellyIndex];
  if (!belly || !moving.length) throw new RangeError('Route needs a belly and a moving span');
  const arms = new Float64Array(Math.max(...moving.map(span => span.index)) + 1);
  return { spans, moving, fixedM, belly, arms, lengthM: 0 };
}

export function measureRoute(path, angles) {
  path.lengthM = path.fixedM;
  path.arms.fill(0);
  for (const { index, ratio, fiber } of path.moving) {
    const angle = angles[index] * ratio;
    measurePath(fiber, Math.cos(angle), Math.sin(angle));
    path.arms[index] += fiber.momentArmM * ratio;
    path.lengthM += fiber.lengthM;
  }
}
