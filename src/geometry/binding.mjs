import { Surface } from './surface.mjs';
import { compose, transform } from './frame.mjs';

// Optional rotation + translation before a fixed shape correction. Only
// rigid transforms may be converted to dual quaternions.
export const rigidPart = Symbol('rigidPart');
// Some solver landmarks are inside a body segment. Use a separate skin
// transform there so matching two pivots needn't scale the entire surface.
export const skinTransform = Symbol('skinTransform');

function inverse(frame) {
  const result = [frame[0], frame[4], frame[8], 0, frame[1], frame[5], frame[9], 0, frame[2], frame[6], frame[10], 0];
  const translation = transform(result, [-frame[3], -frame[7], -frame[11]]);
  for (let axis = 0; axis < 3; axis++) result[axis * 4 + 3] = translation[axis];
  return result;
}

export function dualQuaternion(matrix, output) {
  const trace = matrix[0] + matrix[5] + matrix[10];
  if (trace > 0) {
    const scale = 2 * Math.sqrt(1 + trace);
    output[0] = (matrix[9] - matrix[6]) / scale;
    output[1] = (matrix[2] - matrix[8]) / scale;
    output[2] = (matrix[4] - matrix[1]) / scale;
    output[3] = scale / 4;
  } else {
    let axis = matrix[0] > matrix[5] ? 0 : 1;
    if (matrix[10] > matrix[axis * 5]) axis = 2;
    const next = (axis + 1) % 3, last = (axis + 2) % 3;
    const scale = 2 * Math.sqrt(1 + matrix[axis * 5] - matrix[next * 5] - matrix[last * 5]);
    output[axis] = scale / 4;
    output[next] = (matrix[next * 4 + axis] + matrix[axis * 4 + next]) / scale;
    output[last] = (matrix[last * 4 + axis] + matrix[axis * 4 + last]) / scale;
    output[3] = (matrix[last * 4 + next] - matrix[next * 4 + last]) / scale;
  }
  const [qx, qy, qz, qw] = output;
  const tx = matrix[3] / 2, ty = matrix[7] / 2, tz = matrix[11] / 2;
  output[4] = tx * qw + ty * qz - tz * qy;
  output[5] = ty * qw + tz * qx - tx * qz;
  output[6] = tz * qw + tx * qy - ty * qx;
  output[7] = -tx * qx - ty * qy - tz * qz;
}

export function blend(first, second, weight, buffer, frame) {
  const dot = first[0] * second[0] + first[1] * second[1] + first[2] * second[2] + first[3] * second[3];
  const signed = dot < 0 ? -weight : weight;
  for (let index = 0; index < 8; index++) buffer[index] = (1 - weight) * first[index] + signed * second[index];
  const [qx, qy, qz, qw, dx, dy, dz, dw] = buffer;
  const scale = 2 / (qx * qx + qy * qy + qz * qz + qw * qw);
  frame[0] = 1 - scale * (qy * qy + qz * qz);
  frame[1] = scale * (qx * qy - qw * qz);
  frame[2] = scale * (qx * qz + qw * qy);
  frame[3] = scale * (dx * qw - dw * qx - dy * qz + dz * qy);
  frame[4] = scale * (qx * qy + qw * qz);
  frame[5] = 1 - scale * (qx * qx + qz * qz);
  frame[6] = scale * (qy * qz - qw * qx);
  frame[7] = scale * (dy * qw - dw * qy - dz * qx + dx * qz);
  frame[8] = scale * (qx * qz - qw * qy);
  frame[9] = scale * (qy * qz + qw * qx);
  frame[10] = 1 - scale * (qx * qx + qy * qy);
  frame[11] = scale * (dz * qw - dw * qz - dx * qy + dy * qx);
}

export class Envelope extends Surface {
  colors = [];
  owners = [];
  weights = [];
  bindings = new Map();

  constructor(parts) {
    super();
    this.ids = new Map(parts.map((part, index) => [part.id, index + 1]));
  }

  bind(owner, first, second = first, weight = 0) {
    this.owner = this.ids.get(owner);
    if (!this.owner) throw new RangeError(`Unknown surface owner ${owner}`);
    const key = `${first}/${second}/${weight}`;
    if (!this.bindings.has(key)) this.bindings.set(key, { first, second, weight, index: this.bindings.size });
    this.binding = this.bindings.get(key).index;
  }

  vertex(point, color = this.color) {
    this.colors.push(...color);
    this.owners.push(this.owner);
    this.weights.push(this.binding);
    return super.vertex(point);
  }

  midpoint(first, second) {
    const average = values => [0, 1, 2].map(axis => (values[3 * first + axis] + values[3 * second + axis]) * 0.5);
    return this.vertex(average(this.positions), average(this.colors));
  }

  branch(points, radii, sides, mirrored, bindRing) {
    const start = this.indices.length;
    const root = this.sweep(points, radii, sides, bindRing, true);
    if (mirrored) {
      for (let offset = root[0] * 3; offset < this.positions.length; offset += 3) this.positions[offset] *= -1;
      for (let index = start; index < this.indices.length; index += 3) {
        [this.indices[index], this.indices[index + 1]] = [this.indices[index + 1], this.indices[index]];
      }
    }
    return root;
  }

  loop(count, sample) {
    return Array.from({ length: count }, (_, index) => {
      const angle = 2 * Math.PI * index / count;
      return sample(Math.cos(angle), Math.sin(angle), angle);
    });
  }

  relaxLoops(bands, passes, strength) {
    this.loopFilter(bands, passes, strength)(this.positions);
  }

  loopFilter(bands, passes, strength) {
    const graph = new Map();
    function connect(first, second) {
      if (first < 0 || second < 0) return;
      if (!graph.has(first)) graph.set(first, new Set());
      if (!graph.has(second)) graph.set(second, new Set());
      graph.get(first).add(second);
      graph.get(second).add(first);
    }
    for (const band of bands) {
      for (const [row, loop] of band.entries()) {
        for (const [column, vertex] of loop.entries()) {
          connect(vertex, loop[(column + 1) % loop.length]);
          if (row) connect(vertex, band[row - 1][column]);
        }
      }
    }
    const points = this.positions, active = [];
    for (const [vertex, neighbors] of graph) {
      const index = 3 * vertex;
      const weight = strength(points[index], points[index + 1], points[index + 2]);
      if (weight && neighbors.size >= 4) active.push({ index, weight, neighbors });
    }
    const next = new Float64Array(active.length);
    return points => {
      for (let pass = 0; pass < passes; pass++) {
        for (let axis = 0; axis < 3; axis++) {
          for (let slot = 0; slot < active.length; slot++) {
            const { index, weight, neighbors } = active[slot];
            let sum = 0;
            for (const neighbor of neighbors) sum += points[3 * neighbor + axis];
            next[slot] = points[index + axis] * (1 - weight) + weight * sum / neighbors.size;
          }
          for (let slot = 0; slot < active.length; slot++) points[active[slot].index + axis] = next[slot];
        }
      }
    };
  }

  stitch(top, bottom, mirrored = false, skip) {
    if (top.length !== bottom.length) throw new Error('Unmatched skin loops');
    for (let index = 0; index < top.length; index++) {
      if (skip?.(index)) continue;
      const next = (index + 1) % top.length;
      if (mirrored) this.indices.push(top[index], bottom[index], top[next], bottom[index], bottom[next], top[next]);
      else this.indices.push(top[index], top[next], bottom[index], bottom[index], top[next], bottom[next]);
    }
  }

  cap(loop, point, reverse = false) {
    const center = this.vertex(point);
    for (let index = 0; index < loop.length; index++) {
      const next = (index + 1) % loop.length;
      this.indices.push(loop[reverse ? next : index], loop[reverse ? index : next], center);
    }
  }

  compileSkin(rest, unit) {
    const source = this.compile(unit);
    const posed = { name: 'Character', indices: source.indices, colors: Uint8ClampedArray.from(this.colors),
      owners: Uint16Array.from(this.owners), positions: new Float32Array(source.positions.length), normals: new Float32Array(source.normals.length) };
    const joints = new Map();
    const joint = name => {
      if (!joints.has(name)) joints.set(name, { name, inverse: inverse(rest[name]), dual: new Float64Array(8) });
      return joints.get(name);
    };
    const bands = Array.from(this.bindings.values(), ({ first, second, weight }) => ({
      first: joint(first), second: joint(second), weight, frame: new Float64Array(12),
    }));
    const weights = Uint16Array.from(this.weights);
    const scratch = new Float64Array(8);
    function deform(frames, displacement) {
      for (const entry of joints.values()) {
        const bone = frames[entry.name], frame = bone[skinTransform] ?? bone;
        const rigid = frame[rigidPart];
        const pose = compose(rigid ?? frame, entry.inverse);
        dualQuaternion(pose, entry.dual);
        entry.delta = rigid ? compose(frame, entry.inverse) : null;
        if (rigid) for (let k = 0; k < 12; k++) entry.delta[k] -= pose[k];
      }
      for (const { first, second, weight, frame } of bands) {
        blend(first.dual, second.dual, weight, scratch, frame);
        // Blend the residual length adjustments separately from rotation.
        if (first.delta || second.delta) for (let k = 0; k < 12; k++) {
          frame[k] += (1-weight) * (first.delta?.[k] ?? 0) + weight * (second.delta?.[k] ?? 0);
        }
      }
      for (let index = 0, offset = 0; index < weights.length; index++, offset += 3) {
        const frame = bands[weights[index]].frame;
        const posX = source.positions[offset] + (displacement?.[offset] ?? 0);
        const posY = source.positions[offset + 1] + (displacement?.[offset + 1] ?? 0);
        const posZ = source.positions[offset + 2] + (displacement?.[offset + 2] ?? 0);
        for (let axis = 0, row = 0; axis < 3; axis++, row += 4) {
          posed.positions[offset + axis] = frame[row] * posX + frame[row + 1] * posY + frame[row + 2] * posZ + frame[row + 3];
          posed.normals[offset + axis] = frame[row] * source.normals[offset] + frame[row + 1] * source.normals[offset + 1] +
            frame[row + 2] * source.normals[offset + 2];
        }
      }
      return posed;
    }
    return { deform, source, owners: posed.owners, bands: bands.length, bandIndices: weights,
      bandFrames: bands.map(band => band.frame) };
  }
}
