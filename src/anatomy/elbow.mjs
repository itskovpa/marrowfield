import { rotate, transform } from '../geometry/frame.mjs';
import { attach } from '../geometry/attachment.mjs';
import { hingeFiber } from '../physics/fiber.mjs';
import { createMuscle } from '../physics/muscle.mjs';
import { cylinderPath } from '../physics/wrap.mjs';

const arm26 = { maxN: { Biceps: 1059.86, Triceps: 2014.30, Brachialis: 987.26 }, activationS: 0.010, deactivationS: 0.040 };

export function elbowMuscles({ body, arm }) {
  const { scale } = body;
  const rise = (body.shoulder[1] - body.elbow[1]) / scale;
  const point = (across, height, depth) => [across * scale / 1000, height * rise * scale, depth * scale / 1000];
  const on = (id, location) => attach(arm.parts.find(part => part.id === id), location);
  const actuator = (name, path, radius) => createMuscle(path, arm26.maxN[name] * scale ** 2, radius * scale, 0.95, arm26);
  function flexor(name, start, guide, insertion, radius, distal = insertion.point) {
    const path = hingeFiber(arm.flexion, guide, distal, 1, 0, 0);
    return { ...actuator(name, path, radius), name,
      origin: on('humerus', start), insertion };
  }
  const tuberosity = arm.parts.find(part => part.id === 'radius').landmarks.find(site => site.name === 'Radial tuberosity');
  const insertionSite = tuberosity.point.map((value, axis) => value + [0, 0.003, -0.001][axis] * scale);
  const biceps = flexor('Biceps', point(-55, 0.9, 25), point(-43, 0.82, 40), on('radius', insertionSite), 0.015);
  const ulnarGuide = [-0.013 * scale, -0.024 * scale, 0.010 * scale];
  const brachialis = flexor('Brachialis', point(-42, 0.58, 18), point(-47, 0.49, 21),
    on('ulna', ulnarGuide), 0.011, ulnarGuide);
  const insertion = on('ulna', [-0.018 * scale, 0.009 * scale, -0.023 * scale]);
  const path = cylinderPath({ ...body.hinge, ...arm.flexion }, point(-40, 0.78, -28), insertion.point, 0.019 * scale);
  const triceps = { ...actuator('Triceps', path, 0.018), name: 'Triceps',
    origin: on('humerus', point(-58, 0.87, -25)), insertion };
  return [biceps, triceps, brachialis];
}

export function elbowFibers({ body, arm }, yawRad, extraSlackM, stiffnessNPerM) {
  const { scale } = body;
  const { pivot, axis } = arm.flexion;
  const hinge = { pivot, axis: transform(rotate([0, 1, 0], yawRad), axis, 0) };
  const point = coordinates => coordinates.map(value => value * 0.001 * scale);
  const bundle = (fixed, moving, slackMm, onsetDeg) => {
    const region = body.humerus ? arm.medialFaces : undefined;
    const origin = attach(arm.parts.find(part => part.id === 'humerus'), fixed, undefined, region);
    const insertion = attach(arm.parts.find(part => part.id === 'ulna'), point(moving));
    let baseM = 0.001 * scale * slackMm;
    if (region) {
      const end = transform(rotate(axis, onsetDeg * Math.PI / 180, pivot), insertion.point);
      baseM = Math.hypot(...end.map((value, index) => value - origin.point[index])) - 0.002 * scale;
    }
    return { ...hingeFiber(hinge, origin.point, insertion.point, baseM + extraSlackM,
      stiffnessNPerM, 85), origin, insertion };
  };
  return [
    bundle(arm.ligamentGuides[0], [-20, -21, 10], 24, 68),
    bundle(arm.ligamentGuides[1], [-20, 12, -20], 26, 75),
  ];
}
