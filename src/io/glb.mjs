import { identity } from '../geometry/frame.mjs';

const components = { SCALAR: 1, VEC3: 3, VEC4: 4 };
const formats = new Map([[Float32Array, 5126], [Uint16Array, 5123], [Uint32Array, 5125]]);

function pad(bytes, value = 0) {
  const extra = (4 - bytes.length % 4) % 4;
  return extra ? Buffer.concat([bytes, Buffer.alloc(extra, value)]) : bytes;
}

function bounds(values, stride) {
  const min = Array(stride).fill(Infinity);
  const max = Array(stride).fill(-Infinity);
  for (let index = 0; index < values.length; index++) {
    const axis = index % stride;
    min[axis] = Math.min(min[axis], values[index]);
    max[axis] = Math.max(max[axis], values[index]);
  }
  return { min, max };
}

function linear(byte) {
  const channel = byte / 255;
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function rotations(track, axis) {
  const data = new Float32Array(track.angle.length * 12);
  for (let frame = 0; frame < track.angle.length; frame++) {
    const sine = Math.sin(track.angle[frame] / 2);
    const cosine = Math.cos(track.angle[frame] / 2);
    const rate = track.speed[frame] / 2;
    const offset = frame * 12;
    for (let component = 0; component < 3; component++) {
      data[offset + component] = axis[component] * cosine * rate;
      data[offset + 4 + component] = axis[component] * sine;
    }
    data[offset + 3] = -sine * rate;
    data[offset + 7] = cosine;
    data.copyWithin(offset + 8, offset, offset + 4);
  }
  return data;
}

export function encodeGlb(parts, times, takes = [], instances) {
  const chunks = [];
  const accessors = [];
  const bufferViews = [];
  let byteLength = 0;
  function store(data, type, target, withBounds = false) {
    const stride = components[type];
    const bytes = pad(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
    const bufferView = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: data.byteLength, target });
    chunks.push(bytes);
    byteLength += bytes.length;
    return accessors.push({
      bufferView, componentType: formats.get(data.constructor), type, count: data.length / stride,
      ...(withBounds ? bounds(data, stride) : {}),
    }) - 1;
  }

  const nodes = instances ?? parts.map(({ name, translation }, mesh) => ({ name, translation, mesh }));
  const materials = [];
  const meshes = parts.map(({ name, positions, normals, indices, colors }) => {
    const attributes = { POSITION: store(positions, 'VEC3', 34962, true), NORMAL: store(normals, 'VEC3', 34962) };
    if (colors) {
      if (colors.length !== positions.length) throw new RangeError('Expected RGB per vertex');
      attributes.COLOR_0 = store(Float32Array.from(colors, linear), 'VEC3', 34962);
    }
    const label = colors ? 'Vertex colors' : 'Bone';
    let material = materials.findIndex(item => item.name === label);
    if (material < 0) material = materials.push({ name: label, pbrMetallicRoughness: {
      baseColorFactor: colors ? [1, 1, 1, 1] : [0.86, 0.79, 0.65, 1], metallicFactor: 0, roughnessFactor: colors ? 0.78 : 0.68,
    } }) - 1;
    return { name, primitives: [{ attributes, indices: store(indices, 'SCALAR', 34963), material }] };
  });
  const input = takes.length ? store(times, 'SCALAR', undefined, true) : null;
  const animations = takes.map(({ name, part, track, axis }) => {
    const node = nodes.findIndex(candidate => candidate.name === part);
    if (node < 0 || track.angle.length !== times.length || track.speed.length !== times.length ||
        axis.length !== 3 || !(Math.abs(Math.hypot(...axis) - 1) < 1e-6)) {
      throw new RangeError('Rotation take requires a matching part, sample count and unit axis');
    }
    const output = store(rotations(track, axis), 'VEC4');
    return {
      name, samplers: [{ input, output, interpolation: 'CUBICSPLINE' }],
      channels: [{ sampler: 0, target: { node, path: 'rotation' } }],
    };
  });
  const document = {
    asset: { version: '2.0', generator: 'Marrowfield' },
    scene: 0, scenes: [{ nodes: nodes.map((_, index) => index) }],
    nodes, meshes, animations: animations.length ? animations : undefined, buffers: [{ byteLength }], bufferViews, accessors,
    materials,
  };
  const json = pad(Buffer.from(JSON.stringify(document)), 32);
  const header = Buffer.alloc(20);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + json.length + byteLength, 8);
  header.writeUInt32LE(json.length, 12);
  header.write('JSON', 16);
  const binary = Buffer.alloc(8);
  binary.writeUInt32LE(byteLength);
  binary.write('BIN', 4);
  return Buffer.concat([header, json, binary, ...chunks]);
}

export function encodePose({ templates, parts }, frames) {
  const meshes = new Map(templates.map((part, index) => [part.id, index]));
  const nodes = parts.map(({ id, bone, frame }) => {
    const pose = frames[frame];
    const matrix = [pose[0], pose[4], pose[8], 0, pose[1], pose[5], pose[9], 0,
      pose[2], pose[6], pose[10], 0, pose[3], pose[7], pose[11], 1];
    return { name: id, mesh: meshes.get(bone), matrix: pose.every((value, index) => value === identity[index]) ? undefined : matrix };
  });
  return encodeGlb(templates, undefined, [], nodes);
}
