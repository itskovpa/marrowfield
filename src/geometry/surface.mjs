const minus = (first, second) => first.map((value, axis) => value - second[axis]);
const cross = (first, second) => [
  first[1] * second[2] - first[2] * second[1],
  first[2] * second[0] - first[0] * second[2],
  first[0] * second[1] - first[1] * second[0],
];

function unit(vector) {
  const length = Math.hypot(...vector);
  if (!length) throw new RangeError('Degenerate sweep frame');
  return vector.map(value => value / length);
}

export class Surface {
  positions = [];
  indices = [];

  vertex(point) {
    const index = this.positions.length / 3;
    this.positions.push(...point);
    return index;
  }

  ring(center, across, normal, width, depth, sides, previous) {
    const first = this.positions.length / 3;
    for (let side = 0; side < sides; side++) {
      const angle = 2 * Math.PI * side / sides;
      const lateral = width * Math.cos(angle);
      const radial = depth * Math.sin(angle);
      this.vertex(center.map((value, axis) => value + across[axis] * lateral + normal[axis] * radial));
      const next = (side + 1) % sides;
      if (previous === undefined) continue;
      if (first === previous + 1) {
        this.indices.push(previous, first + next, first + side);
      } else {
        this.indices.push(previous + side, previous + next, first + side,
          first + side, previous + next, first + next);
      }
    }
    return first;
  }

  close(point, last, sides) {
    const tip = this.vertex(point);
    for (let side = 0; side < sides; side++) {
      this.indices.push(last + side, last + (side + 1) % sides, tip);
    }
  }

  profile(rows, sides = 16) {
    let last = this.vertex(rows[0].slice(0, 3));
    for (const [across, height, depth, width, thickness, skew = 0] of rows) {
      last = this.ring([across, height, depth], [1, 0, skew], [0, 0, 1], width, thickness, sides, last);
    }
    this.close(rows.at(-1).slice(0, 3), last, sides);
  }

  oval([centerX, centerY, centerZ], width, height, depth, sides = 12) {
    let last = this.vertex([centerX, centerY - height, centerZ]);
    for (let row = 1; row < sides / 2; row++) {
      const angle = Math.PI * row / (sides / 2);
      last = this.ring([centerX, centerY - height * Math.cos(angle), centerZ],
        [1, 0, 0], [0, 0, -1], width * Math.sin(angle), depth * Math.sin(angle), sides, last);
    }
    this.close([centerX, centerY + height, centerZ], last, sides);
  }

  sweep(points, radii, sides = 8, bindRing, openStart = false) {
    let last = openStart ? undefined : this.vertex(points[0]);
    const first = this.positions.length / 3;
    let across;
    for (let index = 0; index < points.length; index++) {
      const previous = points[Math.max(0, index - 1)];
      const next = points[Math.min(points.length - 1, index + 1)];
      const tangent = unit(minus(next, previous));
      across ??= Math.abs(tangent[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const normal = unit(cross(tangent, across));
      across = cross(normal, tangent);
      const radius = typeof radii === 'number' ? radii : radii[index];
      bindRing?.(index);
      last = this.ring(points[index], across, normal, radius, radius, sides, last);
    }
    this.close(points.at(-1), last, sides);
    if (openStart) return Array.from({ length: sides }, (_, index) => first + index);
  }

  shaft(start, end, radius, sides = 8) {
    const delta = minus(end, start);
    const points = [0, 0.04, 0.16, 0.5, 0.84, 0.96, 1].map(fraction =>
      start.map((value, axis) => value + fraction * delta[axis]));
    this.sweep(points, [1.1, 1.55, 1.05, 0.86, 1, 1.45, 1].map(factor => radius * factor), sides);
  }

  compile(scale = 1) {
    const positions = Float32Array.from(this.positions, value => value * scale);
    const normals = new Float32Array(positions.length);
    const indices = positions.length / 3 < 65535 ? new Uint16Array(this.indices) : new Uint32Array(this.indices);
    return Surface.updateNormals({ positions, normals, indices });
  }

  static updateNormals(mesh) {
    const { positions, normals, indices } = mesh;
    normals.fill(0);
    for (let index = 0; index < indices.length; index += 3) {
      const first = indices[index] * 3;
      const second = indices[index + 1] * 3;
      const third = indices[index + 2] * 3;
      const edgeX = positions[second] - positions[first];
      const edgeY = positions[second + 1] - positions[first + 1];
      const edgeZ = positions[second + 2] - positions[first + 2];
      const armX = positions[third] - positions[first];
      const armY = positions[third + 1] - positions[first + 1];
      const armZ = positions[third + 2] - positions[first + 2];
      for (let corner = 0; corner < 3; corner++) {
        const offset = indices[index + corner] * 3;
        normals[offset] += edgeY * armZ - edgeZ * armY;
        normals[offset + 1] += edgeZ * armX - edgeX * armZ;
        normals[offset + 2] += edgeX * armY - edgeY * armX;
      }
    }
    for (let index = 0; index < normals.length; index += 3) {
      const length = Math.hypot(normals[index], normals[index + 1], normals[index + 2]);
      if (!length) throw new RangeError('Invalid surface normal');
      normals[index] /= length;
      normals[index + 1] /= length;
      normals[index + 2] /= length;
    }
    return mesh;
  }
}
