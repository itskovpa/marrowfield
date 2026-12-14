import { attach } from '../geometry/attachment.mjs';
import { axialMuscles } from './axial-muscles.mjs';
import { lowerMuscles, upperMuscles } from './limb-muscles.mjs';
import { poseRig } from './pose.mjs';

export function buildMusculature(rig) {
  const { body, parts } = rig, unit = body.scale / 1000;
  const bones = new Map(parts.map((part, index) => [part.id, { part, owner: index + 1 }]));
  const dimensions = {
    span: body.shoulder[0] / unit, rise: (body.shoulder[1] - body.elbow[1]) / unit,
    wrist: body.forearmM / unit, hand: body.handM / (176 * unit), knee: body.kneeHeightM / unit,
    foot: body.footM / (250 * unit),
    landmark: (name, index) => bones.get('left:' + name).part.landmarks[index].point.map(value => value / unit),
  };
  const paths = [], rest = poseRig(rig);
  const add = region => (name, ...guides) => {
    const tendon = Math.min(2.5, 0.19 * Math.max(...guides.slice(1, -1).map(guide => guide[4])));
    for (const side of ['left', 'right']) {
      const nodes = guides.map(([bone, across, height, depth, width], index) => {
        const { part, owner } = bones.get(side + ':' + bone) ?? bones.get(bone);
        const target = [(!part.side && side === 'right' ? -across : across) * unit, height * unit, depth * unit];
        const end = !index || index === guides.length - 1;
        const anchor = end ? attach(part, target) : { point: target };
        return { ...anchor, frame: part.frame, owner, radiusM: (end ? tendon : width) * unit, center: new Float64Array(3) };
      });
      const path = { name, region, side, nodes, tendonM: tendon * unit };
      path.restM = measurePath(path, rest);
      paths.push(path);
    }
  };
  axialMuscles(add, dimensions);
  upperMuscles(add, dimensions);
  lowerMuscles(add, dimensions);
  return paths;
}

export function measurePath(path, frames) {
  let previous, length = 0;
  for (const { frame, point, center } of path.nodes) {
    const transform = frames[frame];
    for (let axis = 0, row = 0; axis < 3; axis++, row += 4) {
      center[axis] = transform[row] * point[0] + transform[row + 1] * point[1] + transform[row + 2] * point[2] + transform[row + 3];
    }
    if (previous) {
      length += Math.sqrt((center[0] - previous[0]) ** 2 + (center[1] - previous[1]) ** 2 + (center[2] - previous[2]) ** 2);
    }
    previous = center;
  }
  path.lengthM = length;
  path.thickness = path.restM ? Math.max(0.82, Math.min(1.22, Math.sqrt(path.restM / length))) : 1;
  return length;
}
