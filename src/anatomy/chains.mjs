import { hingeFiber } from '../physics/fiber.mjs';
import { attach } from '../geometry/attachment.mjs';
import { createMuscle } from '../physics/muscle.mjs';
import { elbowFibers, elbowMuscles } from './elbow.mjs';
import { axialPivots } from './pose.mjs';

const radians = Math.PI / 180;

export function buildChains(rig, { slackMm, stiffnessNPerMm }) {
  const { body, arm } = rig;
  const { scale, shoulder, elbow, knee, ankle, hip, forearmM } = body;
  const millimeter = scale / 1000;
  const chains = [];
  const bones = new Map(rig.templates.map(part => [part.id, part]));
  const joints = {
    reach: ['scapula', 'humerus'], wrist: ['radius', 'lunate'], hip: ['hip', 'femur'],
    knee: ['femur', 'tibia'], ankle: ['tibia', 'talus'], lean: ['L4', 'L3'], nod: ['C5', 'C4'],
  };
  function pair(side, key, parent, pivot, pitch, limits, inertia, fixed, moving, depth, width, force, owners) {
    const axis = [pitch, 0, 0];
    const hinge = { pivot, axis, minRad: limits[0] * radians, maxRad: limits[1] * radians,
      inertiaKgM2: inertia * scale ** 5 };
    const point = (location, offsetM) => [location[0], location[1], location[2] + offsetM];
    const toM = value => value * millimeter;
    const direction = pitch * Math.sign(moving[1] - fixed[1]);
    const fibers = [], muscles = [];
    const [proximal, distal] = joints[key];
    for (const sign of [1, -1]) {
      const lever = sign * direction * toM(depth);
      const path = hingeFiber(hinge, point(fixed, lever), point(moving, lever), 1, 0, 0);
      const origin = attach(bones.get(proximal), path.fixed);
      const insertion = attach(bones.get(distal), path.moving, key === 'reach' ? elbow : undefined);
      muscles.push({ ...createMuscle(path, force * scale ** 2, toM(width)), origin, insertion });
      const half = toM(depth * 0.6);
      const anchor = (end, lateral) => [pivot[0] + lateral * half, pivot[1] + end * half, pivot[2] + lever * 0.6];
      for (const lateral of [1, -1]) {
        const origin = attach(bones.get(proximal), anchor(1, lateral));
        const insertion = attach(bones.get(distal), anchor(-1, lateral), key === 'reach' ? elbow : undefined);
        const distance = Math.hypot(...origin.point.map((value, axis) => value - insertion.point[axis]));
        fibers.push({ ...hingeFiber(hinge, origin.point, insertion.point, distance + slackMm / 1000,
          stiffnessNPerMm * 1000, 85), origin, insertion });
      }
    }
    chains.push({ side, key, parent: side ? `${side}:${parent}` : parent, hinge, fibers, muscles,
      owners: owners.map(id => side ? `${side}:${id}` : id) });
  }
  const armHeight = shoulder[1] - elbow[1];
  for (const side of ['left', 'right']) {
    pair(side, 'reach', 'chest', shoulder, -1, [-30, 50], 0.42,
      [shoulder[0] - 0.02 * scale, shoulder[1] + 0.005 * scale, 0],
      [shoulder[0] + 0.037 * scale, shoulder[1] - 0.46 * armHeight, 0], 26, 22, 650, ['humerus']);
    chains.push({ side, key: 'bend', parent: `${side}:humerus`, hinge: { ...body.hinge, ...arm.flexion },
      fibers: elbowFibers(rig, 0, slackMm / 1000, stiffnessNPerMm * 1000), owners: [`${side}:humerus`],
      muscles: elbowMuscles(rig) });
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
