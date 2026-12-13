import { Surface } from '../geometry/surface.mjs';
import { buildArm } from './arm.mjs';
import { carpalFrames, digitChains } from './digits.mjs';
import { skullBones } from './skull.mjs';
import { trunkBones } from './trunk.mjs';
import { legBones } from './leg.mjs';
import { skullForwardMm } from './spine.mjs';

function finish({ mesh, landmarks, ...part }, unit, width = 1) {
  if (part.frame === 'head' || part.frame === 'jaw') {
    for (let index = 2; index < mesh.positions.length; index += 3) mesh.positions[index] += skullForwardMm;
    for (const [, point] of landmarks) point[2] += skullForwardMm;
  }
  if (width !== 1) {
    for (const axis of [0, 2]) {
      let low = Infinity, high = -Infinity;
      for (let index = axis; index < mesh.positions.length; index += 3) {
        low = Math.min(low, mesh.positions[index]);
        high = Math.max(high, mesh.positions[index]);
      }
      const shift = (1 - width) * (low + high) / 2;
      for (let index = axis; index < mesh.positions.length; index += 3) {
        mesh.positions[index] = mesh.positions[index] * width + shift;
      }
      for (const [, point] of landmarks) point[axis] = point[axis] * width + shift;
    }
  }
  return { ...part, ...mesh.compile(unit),
    landmarks: landmarks.map(([name, point]) => ({ name, point: point.map(value => value * unit) })) };
}

export function buildRig(body, widths = {}) {
  const unit = body.scale / 1000;
  const arm = buildArm(body, widths);
  const surfaces = [];
  let area = 'head';
  const region = (group, frame, paired = false) => (id, name, landmarks, joint = frame) => {
    const mesh = new Surface();
    surfaces.push({ id, name, landmarks, group, frame: joint, paired, mesh, area: frame === 'foot' ? 'foot' : area });
    return mesh;
  };
  skullBones(region);
  area = 'trunk';
  trunkBones(region, body.shoulder[0] / unit);
  area = 'leg';
  legBones(region, body);
  const templates = surfaces.map(part => finish(part, unit, widths[part.id]));
  for (const part of arm.parts) {
    const frame = part.group === 'Wrist' ? carpalFrames[part.id] ?? 'hand' : part.group ? part.id : part.frame;
    templates.push({ ...part, group: part.group ?? 'Arm', frame,
      area: part.group ? 'hand' : 'arm', paired: true });
  }
  const parts = [];
  for (const part of templates) {
    for (const side of part.paired ? ['left', 'right'] : [null]) {
      const prefix = side ? `${side}:` : '';
      parts.push({ ...part, side, bone: part.id, id: prefix + part.id, frame: prefix + part.frame });
    }
  }
  return { body, arm, templates, parts, digits: digitChains(arm.parts) };
}
