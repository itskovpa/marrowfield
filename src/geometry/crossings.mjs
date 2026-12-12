import { transform } from './frame.mjs';

const delta = (first, second) => [first[0] - second[0], first[1] - second[1], first[2] - second[2]];
const dot = (first, second) => first[0] * second[0] + first[1] * second[1] + first[2] * second[2];
const cross = (first, second) => [
  first[1] * second[2] - first[2] * second[1],
  first[2] * second[0] - first[0] * second[2],
  first[0] * second[1] - first[1] * second[0],
];

function pierces(points, [origin, second, third], witness) {
  const edge = delta(second, origin), side = delta(third, origin);
  const edges = points.length === 2 ? 1 : 3;
  for (let index = 0; index < edges; index++) {
    const start = points[index];
    const direction = delta(points[(index + 1) % 3], start);
    const normal = cross(direction, side);
    const determinant = dot(edge, normal);
    if (Math.abs(determinant) < 1e-14) continue;
    const offset = delta(start, origin);
    const along = dot(offset, normal) / determinant;
    if (along < 0 || along > 1) continue;
    const perpendicular = cross(offset, edge);
    const across = dot(direction, perpendicular) / determinant;
    if (across < 0 || along + across > 1) continue;
    const fraction = dot(side, perpendicular) / determinant;
    if (fraction > 1e-7 && fraction < 1 - 1e-7) {
      if (witness) for (let axis = 0; axis < 3; axis++) witness[axis] = start[axis] + fraction * direction[axis];
      return true;
    }
  }
  return false;
}

function bounds(points) {
  const low = [...points[0]], high = [...points[0]];
  for (const point of points) {
    for (let axis = 0; axis < 3; axis++) {
      low[axis] = Math.min(low[axis], point[axis]);
      high[axis] = Math.max(high[axis], point[axis]);
    }
  }
  return { low, high };
}

function overlaps(first, second) {
  for (let axis = 0; axis < 3; axis++) {
    if (first.high[axis] < second.low[axis] || second.high[axis] < first.low[axis]) return false;
  }
  return true;
}

export function inspectSurface({ positions, indices }, matrix) {
  const vertices = [], faces = [];
  for (let offset = 0; offset < positions.length; offset += 3) {
    vertices.push(transform(matrix, positions.subarray(offset, offset + 3)));
  }
  for (let index = 0; index < indices.length; index += 3) {
    const points = [vertices[indices[index]], vertices[indices[index + 1]], vertices[indices[index + 2]]];
    faces.push({ ...bounds(points), points });
  }
  return { ...bounds(vertices), faces };
}

export function segmentCrosses(start, end, surface) {
  const points = [start, end];
  const box = bounds(points);
  if (!overlaps(box, surface)) return false;
  return surface.faces.some(face => overlaps(box, face) && pierces(points, face.points));
}

export function facesCross(first, second, witness) {
  return pierces(first.points, second.points, witness) || pierces(second.points, first.points, witness);
}

export function surfacesCross(first, second, witness) {
  if (!overlaps(first, second)) return false;
  for (const face of first.faces) {
    if (!overlaps(face, second)) continue;
    for (const other of second.faces) {
      if (!overlaps(face, other)) continue;
      if (facesCross(face, other, witness)) return true;
    }
  }
  return false;
}

export function crossingPairs(parts, frames) {
  const surfaces = parts.map(part => inspectSurface(part, frames[part.frame]));
  return inspectedPairs(parts, surfaces);
}

export function inspectedPairs(parts, surfaces) {
  const pairs = [];
  for (let first = 0; first < parts.length; first++) {
    for (let second = first + 1; second < parts.length; second++) {
      if (surfacesCross(surfaces[first], surfaces[second])) pairs.push([parts[first].id, parts[second].id]);
    }
  }
  return pairs;
}
