const formats = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const widths = { SCALAR: 1, VEC3: 3, VEC4: 4 };

function srgb(value) {
  return 255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055);
}

export function readBinary(bytes) {
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonEnd = 20 + header.getUint32(12, true);
  if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 || header.getUint32(8, true) !== bytes.length ||
      header.getUint32(16, true) !== 0x4e4f534a || header.getUint32(jsonEnd + 4, true) !== 0x004e4942 ||
      jsonEnd + 8 + header.getUint32(jsonEnd, true) !== bytes.length) throw new Error('Expected binary glTF 2.0');
  const document = JSON.parse(new TextDecoder().decode(bytes.subarray(20, jsonEnd)));
  const { accessors, bufferViews } = document;
  function view({ bufferView, byteOffset = 0 }, format, count) {
    const layout = bufferViews[bufferView];
    const ArrayType = formats[format];
    if (layout.byteStride || layout.buffer || byteOffset + ArrayType.BYTES_PER_ELEMENT * count > layout.byteLength) {
      throw new Error('Expected tightly packed internal attribute');
    }
    return new ArrayType(bytes.buffer, bytes.byteOffset + jsonEnd + 8 + (layout.byteOffset ?? 0) + byteOffset, count);
  }
  function data(index) {
    const accessor = accessors[index];
    return view(accessor, accessor.componentType, accessor.count * widths[accessor.type]);
  }
  return { document, data, view };
}

export function readPerformance(bytes) {
  const { document, data, view } = readBinary(bytes);
  const { nodes, meshes, animations, skins, accessors } = document;
  const primitive = meshes[nodes[0].mesh].primitives[0];
  const attributes = primitive.attributes;
  const rest = data(attributes.POSITION), joints = data(attributes.JOINTS_0), weights = data(attributes.WEIGHTS_0);
  const targets = (primitive.targets ?? []).map(({ POSITION }) => {
    const { sparse, count } = accessors[POSITION];
    if (count * 3 !== rest.length) throw new Error('Incompatible correction topology');
    return { indices: view(sparse.indices, sparse.indices.componentType, sparse.count), values: view(sparse.values, 5126, sparse.count * 3) };
  });
  const tracks = nodes.map(() => ({}));
  let times;
  const animation = animations?.[0];
  for (const { sampler, target } of animation?.channels ?? []) {
    const { input, output, interpolation } = animation.samplers[sampler];
    times ??= data(input);
    const width = target.path === 'weights' ? targets.length : target.path === 'rotation' ? 4 : 3;
    const values = data(output);
    if (interpolation !== 'LINEAR' || values.length !== times.length * width || input !== animation.samplers[0].input) {
      throw new Error('Incompatible key track');
    }
    tracks[target.node][target.path] = values;
  }
  const palette = skins[nodes[0].skin].joints;
  if (!accessors[attributes.WEIGHTS_0].normalized || weights.length !== joints.length || weights.length * 3 !== rest.length * 4) {
    throw new Error('Invalid influence attributes');
  }
  for (let index = 0; index < weights.length; index += 4) {
    if (weights[index] !== 255 || weights[index + 1] || weights[index + 2] || weights[index + 3] || joints[index] >= palette.length) {
      throw new Error('Expected a single unit influence');
    }
  }
  function key(node, path, frame, width) {
    const values = tracks[node][path];
    return values ? values.subarray(width * frame, width * (frame + 1)) : nodes[node][path];
  }
  const ball = nodes.findIndex(node => node.name === 'Ball');
  const surfaces = meshes.map(({ name, primitives: [part] }) => ({ name, indices: data(part.indices),
    positions: data(part.attributes.POSITION), normals: data(part.attributes.NORMAL),
    colors: Uint8ClampedArray.from(data(part.attributes.COLOR_0), srgb) }));
  const positions = new Float32Array(rest.length), normals = new Float32Array(rest.length);
  const character = { ...surfaces[0], positions, normals };
  const restNormals = surfaces[0].normals;
  function pose(frame) {
    positions.set(rest);
    const amounts = key(0, 'weights', frame, targets.length) ?? meshes[0].weights;
    for (const [index, { indices, values }] of targets.entries()) {
      const amount = amounts[index];
      if (!amount) continue;
      for (let offset = 0; offset < indices.length; offset++) {
        const vertex = 3 * indices[offset];
        for (let axis = 0; axis < 3; axis++) positions[vertex + axis] += amount * values[3 * offset + axis];
      }
    }
    const transforms = palette.map(node => {
      const rotation = key(node, 'rotation', frame, 4);
      if (!(Math.abs(Math.hypot(...rotation) - 1) < 1e-6)) throw new Error('Expected unit rotation');
      return [...rotation, ...key(node, 'translation', frame, 3)];
    });
    for (let offset = 0, index = 0; offset < rest.length; offset += 3, index += 4) {
      const [qx, qy, qz, qw, tx, ty, tz] = transforms[joints[index]];
      const px = positions[offset], py = positions[offset + 1], pz = positions[offset + 2];
      const dx = 2 * (qy * pz - qz * py), dy = 2 * (qz * px - qx * pz), dz = 2 * (qx * py - qy * px);
      positions[offset] = px + qw * dx + qy * dz - qz * dy + tx;
      positions[offset + 1] = py + qw * dy + qz * dx - qx * dz + ty;
      positions[offset + 2] = pz + qw * dz + qx * dy - qy * dx + tz;
      const nx = restNormals[offset], ny = restNormals[offset + 1], nz = restNormals[offset + 2];
      const ax = 2 * (qy * nz - qz * ny), ay = 2 * (qz * nx - qx * nz), az = 2 * (qx * ny - qy * nx);
      normals[offset] = nx + qw * ax + qy * az - qz * ay;
      normals[offset + 1] = ny + qw * ay + qz * ax - qx * az;
      normals[offset + 2] = nz + qw * az + qx * ay - qy * ax;
    }
    return { character, positions, ball: ball < 0 ? null : key(ball, 'translation', frame, 3) };
  }
  return { times, pose, props: surfaces.slice(1) };
}
