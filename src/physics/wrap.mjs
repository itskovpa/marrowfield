import { hingeFiber, measurePath } from './fiber.mjs';

const dot = (first, second) => first[0] * second[0] + first[1] * second[1] + first[2] * second[2];

export function cylinderPath(hinge, fixed, moving, radiusM) {
  const path = hingeFiber(hinge, fixed, moving, 1, 0, 0);
  const magnitude = Math.hypot(...hinge.axis);
  const axis = hinge.axis.map(value => value / magnitude);
  function project(point) {
    const offset = point.map((value, index) => value - hinge.pivot[index]);
    const axial = dot(axis, offset);
    const radial = offset.map((value, index) => value - axial * axis[index]);
    const distance = Math.hypot(...radial);
    if (!(radiusM > 0 && distance > radiusM)) throw new RangeError('Cylinder must clear both attachments');
    return { axial, radial, distance, tangent: Math.sqrt(distance ** 2 - radiusM ** 2),
      angle: Math.acos(radiusM / distance) };
  }
  const start = project(fixed), end = project(moving);
  const normal = start.radial.map(value => value / start.distance);
  const tangent = [axis[1] * normal[2] - axis[2] * normal[1], axis[2] * normal[0] - axis[0] * normal[2],
    axis[0] * normal[1] - axis[1] * normal[0]];
  const separation = Math.atan2(dot(end.radial, tangent), dot(end.radial, normal));
  const onset = start.angle + end.angle - separation;
  if (separation + hinge.minRad < 0 || hinge.maxRad - onset >= Math.PI * 2) {
    throw new RangeError('Expected a positive, single-turn wrap');
  }
  const axialM = end.axial - start.axial;
  const straightM = start.tangent + end.tangent;
  function contact(angle, fraction) {
    const arc = Math.max(0, angle - onset);
    const phase = start.angle + fraction * arc;
    const along = (start.tangent + radiusM * arc * fraction) / (straightM + radiusM * arc);
    const height = start.axial + axialM * along;
    const cosine = radiusM * Math.cos(phase), sine = radiusM * Math.sin(phase);
    return hinge.pivot.map((value, index) => value + axis[index] * height + normal[index] * cosine + tangent[index] * sine);
  }
  path.wrap = { onset, radiusM, axialM, straightM, contact };
  return path;
}

export function measureCylinder(path, angle) {
  const { onset, radiusM, straightM, axialM } = path.wrap;
  if (angle <= onset) return measurePath(path, Math.cos(angle), Math.sin(angle));
  const transverse = straightM + radiusM * (angle - onset);
  path.lengthM = Math.sqrt(transverse ** 2 + axialM ** 2);
  path.momentArmM = -radiusM * transverse / path.lengthM;
}
