import { measurePath } from '../anatomy/musculature.mjs';
import { identity } from '../geometry/frame.mjs';
import { Surface } from '../geometry/surface.mjs';

const sides = 10;
const circle = Array.from({ length: sides }, (_, index) => {
  const angle = 2 * Math.PI * index / sides;
  return [Math.cos(angle), Math.sin(angle)];
});

function tube(path) {
  const rows = [], { nodes, tendonM } = path;
  const widest = Math.max(...nodes.map(node => node.radiusM));
  for (let index = 1; index < nodes.length; index++) {
    const first = nodes[index - 1], last = nodes[index];
    const steps = Math.max(first.radiusM, last.radiusM) > tendonM * 1.6 ? 4 : 1;
    for (let step = index === 1 ? 0 : 1; step <= steps; step++) {
      const fraction = step / steps;
      const blend = first.radiusM < last.radiusM ? Math.sin(fraction * Math.PI / 2) : 1 - Math.cos(fraction * Math.PI / 2);
      const radius = first.radiusM + (last.radiusM - first.radiusM) * blend;
      rows.push({ first, last, fraction, radius, center: new Float64Array(3) });
    }
  }
  const shape = new Surface();
  shape.sweep(rows.map((_, index) => [0, index, 0]), 1, sides);
  const mesh = shape.compile();
  mesh.name = path.name;
  mesh.colors = new Uint8ClampedArray(mesh.positions.length);
  for (const [row, { radius }] of rows.entries()) {
    const red = Math.min(1, Math.max(0, (radius - tendonM) / (widest - tendonM) * 2.4));
    for (let index = 0; index < sides; index++) {
      const shade = index % 2 ? 1 : 0.94;
      mesh.colors.set([shade * (230 - red * 36), shade * (205 - red * 143), shade * (166 - red * 113)], 3 * (1 + row * sides + index));
    }
  }
  mesh.colors.set([232, 210, 170]);
  mesh.colors.set([232, 210, 170], mesh.colors.length - 3);
  const tangent = new Float64Array(3), across = new Float64Array(3), normal = new Float64Array(3);
  function cross(first, second, result) {
    result[0] = first[1] * second[2] - first[2] * second[1];
    result[1] = first[2] * second[0] - first[0] * second[2];
    result[2] = first[0] * second[1] - first[1] * second[0];
  }
  return frames => {
    measurePath(path, frames);
    for (const { first, last, fraction, center } of rows) {
      for (let axis = 0; axis < 3; axis++) center[axis] = first.center[axis] + fraction * (last.center[axis] - first.center[axis]);
    }
    const { positions } = mesh;
    positions.set(rows[0].center);
    positions.set(rows.at(-1).center, positions.length - 3);
    let offset = 3;
    for (let row = 0; row < rows.length; row++) {
      const { center, radius } = rows[row];
      const start = rows[Math.max(0, row - 1)].center, end = rows[Math.min(row + 1, rows.length - 1)].center;
      for (let axis = 0; axis < 3; axis++) tangent[axis] = end[axis] - start[axis];
      const length = Math.hypot(tangent[0], tangent[1], tangent[2]);
      if (length < 1e-10) return null;
      for (let axis = 0; axis < 3; axis++) tangent[axis] /= length;
      if (row === 0 || Math.abs(tangent[0] * across[0] + tangent[1] * across[1] + tangent[2] * across[2]) > 0.999) {
        const basis = frames[nodes[0].frame];
        const axis = Math.abs(tangent[0] * basis[0] + tangent[1] * basis[4] + tangent[2] * basis[8]) < 0.9 ? 0 : 1;
        for (let component = 0; component < 3; component++) across[component] = basis[4 * component + axis];
      }
      cross(tangent, across, normal);
      const width = Math.hypot(normal[0], normal[1], normal[2]);
      for (let axis = 0; axis < 3; axis++) normal[axis] /= width;
      cross(normal, tangent, across);
      const size = radius + Math.max(0, radius - tendonM) * (path.thickness - 1);
      for (const [cosine, sine] of circle) {
        for (let axis = 0; axis < 3; axis++) positions[offset++] = center[axis] + size * (cosine * across[axis] + sine * normal[axis]);
      }
    }
    return Surface.updateNormals(mesh);
  };
}

export function muscleRenderer(paths) {
  const tubes = paths.map(tube);
  return (draw, frames, region) => {
    for (let index = 0; index < paths.length; index++) {
      const path = paths[index];
      const owner = region ? path.nodes.find(node => region.has(node.owner))?.owner : path.nodes[1].owner;
      if (!owner) continue;
      const mesh = tubes[index](frames);
      if (mesh) draw(mesh, identity, undefined, owner, path);
    }
  };
}
