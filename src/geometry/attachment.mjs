const difference = (first, second) => first.map((value, axis) => value - second[axis]);
const dot = (first, second) => first[0] * second[0] + first[1] * second[1] + first[2] * second[2];

export function attach({ positions, indices, id }, target, origin = [0, 0, 0], faces) {
  const local = difference(target, origin);
  let best = Infinity, result;
  function candidate(face, first, second, third) {
    const point = [0, 1, 2].map(axis => first * positions[3 * indices[face] + axis] +
      second * positions[3 * indices[face + 1] + axis] + third * positions[3 * indices[face + 2] + axis]);
    const offset = difference(point, local);
    const distance = dot(offset, offset);
    if (distance >= best) return;
    best = distance;
    result = { bone: id, face, weights: [first, second, third], point: point.map((value, axis) => value + origin[axis]) };
  }
  const startFace = faces?.start ?? 0, endFace = faces?.end ?? indices.length;
  if (!Number.isInteger(startFace) || !Number.isInteger(endFace) || startFace < 0 || endFace > indices.length ||
      startFace >= endFace || startFace % 3 || endFace % 3) throw new RangeError('Invalid attachment region');
  for (let face = startFace; face < endFace; face += 3) {
    const start = indices[face] * 3, next = indices[face + 1] * 3, end = indices[face + 2] * 3;
    let bound = 0;
    for (let axis = 0; axis < 3; axis++) {
      const lower = Math.min(positions[start + axis], positions[next + axis], positions[end + axis]);
      const upper = Math.max(positions[start + axis], positions[next + axis], positions[end + axis]);
      bound += Math.max(0, lower - local[axis], local[axis] - upper) ** 2;
    }
    if (bound >= best) continue;
    const base = positions.subarray(start, start + 3);
    const edge = difference(Array.from(positions.subarray(next, next + 3)), base);
    const side = difference(Array.from(positions.subarray(end, end + 3)), base);
    const offset = difference(local, base);
    const length = dot(edge, edge), width = dot(side, side), skew = dot(edge, side);
    const along = dot(offset, edge), across = dot(offset, side);
    const determinant = length * width - skew * skew;
    if (determinant > 0) {
      const second = (width * along - skew * across) / determinant;
      const third = (length * across - skew * along) / determinant;
      if (second >= 0 && third >= 0 && second + third <= 1) {
        candidate(face, 1 - second - third, second, third);
        continue;
      }
    }
    const clamp = (projection, squared) => squared > 0 ? Math.max(0, Math.min(1, projection / squared)) : 0;
    const firstEdge = clamp(along, length), secondEdge = clamp(across, width);
    const lastEdge = clamp(across - along + length - skew, length + width - 2 * skew);
    candidate(face, 1 - firstEdge, firstEdge, 0);
    candidate(face, 1 - secondEdge, 0, secondEdge);
    candidate(face, 0, 1 - lastEdge, lastEdge);
  }
  if (!result) throw new RangeError('No attachment surface');
  return result;
}
