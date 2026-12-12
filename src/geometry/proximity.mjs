import { facesCross } from './crossings.mjs';

const clamp = value => Math.max(0, Math.min(1, value));

function bound(first, second) {
  let total = 0;
  for (let axis = 0; axis < 3; axis++) {
    const gap = Math.max(0, first.low[axis] - second.high[axis], second.low[axis] - first.high[axis]);
    total += gap * gap;
  }
  return total;
}

function retain(best, first, second, kind) {
  const squared = (first[0] - second[0]) ** 2 + (first[1] - second[1]) ** 2 + (first[2] - second[2]) ** 2;
  if (squared >= best.squared) return;
  best.squared = squared;
  best.first.set(first);
  best.second.set(second);
  best.kind = kind;
}

function project(vertices, [origin, next, end], best, reverse) {
  const ux = next[0] - origin[0], uy = next[1] - origin[1], uz = next[2] - origin[2];
  const vx = end[0] - origin[0], vy = end[1] - origin[1], vz = end[2] - origin[2];
  const length = ux * ux + uy * uy + uz * uz, width = vx * vx + vy * vy + vz * vz;
  const skew = ux * vx + uy * vy + uz * vz;
  const determinant = length * width - skew * skew;
  if (determinant <= 0) return;
  for (const point of vertices) {
    const dx = point[0] - origin[0], dy = point[1] - origin[1], dz = point[2] - origin[2];
    const along = dx * ux + dy * uy + dz * uz, across = dx * vx + dy * vy + dz * vz;
    const left = (width * along - skew * across) / determinant;
    const right = (length * across - skew * along) / determinant;
    if (left < 0 || right < 0 || left + right > 1) continue;
    const target = best.end;
    target[0] = origin[0] + left * ux + right * vx;
    target[1] = origin[1] + left * uy + right * vy;
    target[2] = origin[2] + left * uz + right * vz;
    if (reverse) retain(best, target, point, 'face-vertex');
    else retain(best, point, target, 'vertex-face');
  }
}

function edges(start, end, base, tip, best) {
  const ux = end[0] - start[0], uy = end[1] - start[1], uz = end[2] - start[2];
  const vx = tip[0] - base[0], vy = tip[1] - base[1], vz = tip[2] - base[2];
  const dx = start[0] - base[0], dy = start[1] - base[1], dz = start[2] - base[2];
  const length = ux * ux + uy * uy + uz * uz, width = vx * vx + vy * vy + vz * vz;
  const skew = ux * vx + uy * vy + uz * vz;
  const along = dx * ux + dy * uy + dz * uz, across = dx * vx + dy * vy + dz * vz;
  const determinant = length * width - skew * skew;
  let left = determinant > 0 ? clamp((skew * across - width * along) / determinant) : 0;
  const right = width ? clamp((across + skew * left) / width) : 0;
  if (length && (right === 0 || right === 1)) left = clamp((skew * right - along) / length);
  for (let axis = 0; axis < 3; axis++) {
    best.start[axis] = start[axis] + left * (end[axis] - start[axis]);
    best.end[axis] = base[axis] + right * (tip[axis] - base[axis]);
  }
  retain(best, best.start, best.end, 'edge-edge');
}

export function surfaceGap(first, second) {
  const vector = () => new Float64Array(3);
  const best = { squared: Infinity, first: vector(), second: vector(), start: vector(), end: vector() };
  for (const face of first.faces) {
    if (bound(face, second) >= best.squared) continue;
    for (const other of second.faces) {
      const lower = bound(face, other);
      if (lower >= best.squared) continue;
      if (!lower && facesCross(face, other, best.start)) {
        retain(best, best.start, best.start, 'crossing');
        break;
      }
      project(face.points, other.points, best, false);
      project(other.points, face.points, best, true);
      for (let left = 0; left < 3; left++) {
        for (let right = 0; right < 3; right++) {
          edges(face.points[left], face.points[(left + 1) % 3], other.points[right], other.points[(right + 1) % 3], best);
        }
      }
    }
    if (!best.squared) break;
  }
  if (!Number.isFinite(best.squared)) throw new RangeError('Expected two finite nonempty surfaces');
  return { distance: Math.sqrt(best.squared), first: best.first, second: best.second, kind: best.kind };
}

export function nearestGap(surfaces, selected) {
  if (!surfaces[selected]) throw new RangeError('Missing selected surface');
  const first = surfaces[selected];
  const candidates = surfaces.map((other, index) => ({ index, lower: bound(first, other) }));
  candidates.sort((left, right) => left.lower - right.lower);
  let best = null;
  for (const { index, lower } of candidates) {
    if (index === selected) continue;
    if (best && lower >= best.distance ** 2) break;
    const gap = surfaceGap(first, surfaces[index]);
    if (!best || gap.distance < best.distance) best = { ...gap, index };
  }
  return best;
}
