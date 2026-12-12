import { hingeFiber } from '../physics/fiber.mjs';
import { createMuscle } from '../physics/muscle.mjs';
import { elbowFibers } from './elbow.mjs';
import { axialPivots } from './pose.mjs';

const radians = Math.PI / 180;

export function buildChains(rig, { slackMm, stiffnessNPerMm }) {
  const { body, arm } = rig;
  const { scale, shoulder, elbow, knee, ankle, hip, forearmM } = body;
  const millimeter = scale / 1000;
  const chains = [];
  function pair(side, key, parent, pivot, pitch, limits, inertia, fixed, moving, depth, width, force, owners) {
    const axis = [pitch, 0, 0];
    const hinge = { pivot, axis, minRad: limits[0] * radians, maxRad: limits[1] * radians,
      inertiaKgM2: inertia * scale ** 5 };
    const point = (location, offsetM) => [location[0], location[1], location[2] + offsetM];
    const toM = value => value * millimeter;
    const direction = pitch * Math.sign(moving[1] - fixed[1]);
    const fibers = [], muscles = [];
    for (const sign of [1, -1]) {
      const lever = sign * direction * toM(depth);
      const path = hingeFiber(hinge, point(fixed, lever), point(moving, lever), 1, 0, 0);
      muscles.push(createMuscle(path, force * scale ** 2, toM(width)));
      const half = toM(depth * 0.6);
      const anchor = (end, lateral) => [pivot[0] + lateral * half, pivot[1] + end * half, pivot[2] + lever * 0.6];
      for (const lateral of [1, -1]) {
        fibers.push(hingeFiber(hinge, anchor(1, lateral), anchor(-1, lateral), 2 * half + slackMm / 1000,
          stiffnessNPerMm * 1000, 85));
      }
    }
    chains.push({ side, key, parent: side ? `${side}:${parent}` : parent, hinge, fibers, muscles,
      owners: owners.map(id => side ? `${side}:${id}` : id) });
  }
  const armHeight = shoulder[1] - elbow[1];
  const extensorRadius = 0.021 * scale;
  for (const side of ['left', 'right']) {
    pair(side, 'reach', 'chest', shoulder, -1, [-30, 50], 0.42,
      [shoulder[0] - 0.02 * scale, shoulder[1] + 0.005 * scale, 0],
      [shoulder[0] + 0.037 * scale, shoulder[1] - 0.46 * armHeight, 0], 26, 22, 650, ['humerus']);
    const flexor = hingeFiber(arm.flexion, [-0.045 * scale, 0.86 * armHeight, 0.018 * scale],
      [-0.006 * scale, -0.029 * scale, 0.013 * scale], 1, 0, 0);
    const extensor = { fixed: [-0.054 * scale, 0.86 * armHeight, -extensorRadius],
      tangent: [0, 0, -extensorRadius], wrapM: extensorRadius, arcRad: 0.24,
      straightM: Math.hypot(0.054 * scale, 0.86 * armHeight) };
    chains.push({ side, key: 'bend', parent: `${side}:humerus`, hinge: { ...body.hinge, ...arm.flexion },
      fibers: elbowFibers(rig, 0, slackMm / 1000, stiffnessNPerMm * 1000), owners: [`${side}:humerus`],
      muscles: [createMuscle(flexor, 1000 * scale ** 2, 0.021 * scale, 0.95),
        createMuscle(extensor, 1100 * scale ** 2, 0.023 * scale, 0.95)] });
    pair(side, 'wrist', 'radius', [0, -forearmM, 0], -1, [-35, 40], 0.0025,
      [0, -0.10 * forearmM, 0], [0, -forearmM - 0.04 * body.handM, 0], 11, 13, 230, ['ulna', 'radius']);
    pair(side, 'hip', 'pelvis', hip, -1, [-22, 50], 1.8,
      [hip[0] - 0.03 * scale, 0.958 * scale, 0], [hip[0] + 0.036 * scale, hip[1] - 0.15 * scale, 0],
      47, 26, 1300, ['femur']);
    pair(side, 'knee', 'thigh', knee, 1, [0, 54], 0.33,
      [hip[0], hip[1] - 0.046 * scale, 0], [knee[0], knee[1] - 0.015 * scale, 0],
      30, 30, 1300, ['femur', 'patella']);
    pair(side, 'ankle', 'shin', ankle, -1, [-30, 22], 0.012,
      [knee[0], knee[1] - 0.054 * scale, -0.022 * scale], [ankle[0], ankle[1] - 0.018 * scale, 0.001 * scale],
      14, 17, 580, ['tibia']);
  }
  const pivots = axialPivots(scale);
  pair(null, 'lean', 'pelvis', pivots.lean, 1, [-15, 25], 3.2,
    [0, 0.946 * scale, -0.008 * scale], [0, 1.32 * scale, -0.008 * scale], 45, 24, 1600, ['L4', 'sternum']);
  pair(null, 'nod', 'chest', pivots.nod, 1, [-20, 25], 0.032,
    [0, 1.434 * scale, -0.016 * scale], [0, 1.585 * scale, -0.016 * scale], 28, 17, 300, ['C5']);
  return chains;
}
