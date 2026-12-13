export const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

export function columnDot(first, axis, second, other) {
  return first[axis] * second[other] + first[axis + 4] * second[other + 4] + first[axis + 8] * second[other + 8];
}

export function transform(frame, [posX, posY, posZ], weight = 1) {
  return [
    frame[0] * posX + frame[1] * posY + frame[2] * posZ + frame[3] * weight,
    frame[4] * posX + frame[5] * posY + frame[6] * posZ + frame[7] * weight,
    frame[8] * posX + frame[9] * posY + frame[10] * posZ + frame[11] * weight,
  ];
}

export function compose(parent, child) {
  const result = new Float64Array(12);
  for (let row = 0; row < 12; row += 4) {
    for (let col = 0; col < 4; col++) {
      result[row + col] = parent[row] * child[col] + parent[row + 1] * child[4 + col] +
        parent[row + 2] * child[8 + col];
    }
    result[row + 3] += parent[row + 3];
  }
  return result;
}

export function rotate(axis, radians, pivot = [0, 0, 0]) {
  const length = Math.hypot(...axis);
  if (!(length > 0)) throw new RangeError('Rotation needs a nonzero axis');
  const [unitX, unitY, unitZ] = axis.map(value => value / length);
  const cosine = Math.cos(radians), sine = Math.sin(radians), delta = 1 - cosine;
  const frame = [
    cosine + unitX ** 2 * delta, unitX * unitY * delta - unitZ * sine, unitX * unitZ * delta + unitY * sine, 0,
    unitY * unitX * delta + unitZ * sine, cosine + unitY ** 2 * delta, unitY * unitZ * delta - unitX * sine, 0,
    unitZ * unitX * delta - unitY * sine, unitZ * unitY * delta + unitX * sine, cosine + unitZ ** 2 * delta, 0,
  ];
  const moved = transform(frame, pivot);
  for (let row = 0; row < 3; row++) frame[row * 4 + 3] = pivot[row] - moved[row];
  return frame;
}
