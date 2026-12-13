import { dualQuaternion } from '../geometry/binding.mjs';
import { encodeScene } from './glb.mjs';

function localOffsets({ source, bandIndices, bandFrames }, positions, { offsets, slots, active }) {
  if (positions.length !== source.positions.length) throw new RangeError('Mismatched skin sample');
  for (let vertex = 0, index = 0; index < positions.length; vertex++, index += 3) {
    const matrix = bandFrames[bandIndices[vertex]];
    const across = positions[index] - matrix[3], up = positions[index + 1] - matrix[7], forward = positions[index + 2] - matrix[11];
    let slot = slots[vertex];
    for (let axis = 0; axis < 3; axis++) {
      const local = across * matrix[axis] + up * matrix[4 + axis] + forward * matrix[8 + axis];
      const displacement = local - source.positions[index + axis];
      if (!Number.isFinite(displacement)) throw new RangeError('Non-finite skin sample');
      if (slot < 0 && Math.abs(displacement) >= 1e-6) {
        slot = slots[vertex] = active.length * 3;
        active.push(index);
      }
      if (slot >= 0) offsets[slot + axis] = Math.abs(displacement) < 1e-6 ? 0 : displacement;
    }
  }
  return offsets.slice(0, active.length * 3);
}

function factor(residuals, toleranceM, { offsets, active }) {
  const width = active.length * 3;
  for (const [frame, row] of residuals.entries()) {
    if (row.length === width) continue;
    residuals[frame] = new Float32Array(width);
    residuals[frame].set(row);
  }
  const shapes = [], curves = [];
  while (shapes.length < 32) {
    let largest = toleranceM, pivot, channel;
    for (const residual of residuals) {
      for (let index = 0; index < residual.length; index++) {
        const magnitude = Math.abs(residual[index]);
        if (magnitude > largest) {
          largest = magnitude;
          pivot = residual;
          channel = index;
        }
      }
    }
    if (!pivot) break;
    const shape = pivot.slice();
    const curve = Float32Array.from(residuals, residual => residual[channel] / shape[channel]);
    for (let frame = 0; frame < residuals.length; frame++) {
      const residual = residuals[frame], weight = curve[frame];
      if (!weight) continue;
      for (let index = 0; index < residual.length; index++) residual[index] -= weight * shape[index];
    }
    const expanded = new Float32Array(offsets.length);
    for (let index = 0; index < active.length; index++) {
      for (let axis = 0; axis < 3; axis++) expanded[active[index] + axis] = shape[3 * index + axis];
    }
    shapes.push(expanded);
    curves.push(curve);
  }
  const weights = new Float32Array(curves.length * residuals.length);
  for (let frame = 0; frame < residuals.length; frame++) {
    for (let index = 0; index < curves.length; index++) weights[frame * curves.length + index] = curves[index][frame];
  }
  let worst = 0;
  for (const row of residuals) {
    for (let index = 0; index < row.length; index += 3) {
      worst = Math.max(worst, row[index] ** 2 + row[index + 1] ** 2 + row[index + 2] ** 2);
    }
  }
  return { shapes, weights, residualM: Math.sqrt(worst) };
}

function setTransform(track, frame, matrix, scratch) {
  const offset = frame * 4;
  dualQuaternion(matrix, scratch);
  let dot = 0;
  if (frame) for (let axis = 0; axis < 4; axis++) dot += track.rotation[offset - 4 + axis] * scratch[axis];
  for (let axis = 0; axis < 4; axis++) track.rotation[offset + axis] = dot < 0 ? -scratch[axis] : scratch[axis];
  for (let axis = 0; axis < 3; axis++) track.translation[frame * 3 + axis] = matrix[axis * 4 + 3];
}

export function bakePerformance(skin, times, sample, toleranceM = 0.00045) {
  if (times.length < 2 || !Number.isFinite(toleranceM) || toleranceM <= 0) throw new RangeError('Invalid performance sampling');
  const keys = Float32Array.from(times);
  if (keys[0] < 0 || !keys.every((value, frame) => Number.isFinite(value) && (!frame || value > keys[frame - 1]))) {
    throw new RangeError('Expected increasing nonnegative sample times');
  }
  const layout = { offsets: new Float32Array(skin.source.positions.length), active: [], slots: new Int32Array(skin.bandIndices.length).fill(-1) };
  const scratch = new Float64Array(8), residuals = [];
  const tracks = skin.bandFrames.map(() => ({ rotation: new Float32Array(times.length * 4), translation: new Float32Array(times.length * 3) }));
  let colors;
  for (let frame = 0; frame < times.length; frame++) {
    const mesh = sample(frame);
    colors ??= mesh.colors;
    residuals.push(localOffsets(skin, mesh.positions, layout));
    for (let index = 0; index < tracks.length; index++) setTransform(tracks[index], frame, skin.bandFrames[index], scratch);
  }
  const joints = [];
  const same = (first, second) => first.every((value, index) => value === second[index]);
  const palette = tracks.map(track => {
    const match = joints.findIndex(other => same(track.rotation, other.rotation) && same(track.translation, other.translation));
    return match < 0 ? joints.push(track) - 1 : match;
  });
  const IndexArray = joints.length <= 256 ? Uint8Array : Uint16Array;
  const indices = new IndexArray(skin.bandIndices.length * 4), weights = new Uint8Array(indices.length);
  for (let vertex = 0; vertex < skin.bandIndices.length; vertex++) {
    indices[vertex * 4] = palette[skin.bandIndices[vertex]];
    weights[vertex * 4] = 255;
  }
  return { mesh: { ...skin.source, name: 'Character', colors }, times: keys, joints, indices, weights,
    corrections: factor(residuals, toleranceM, layout) };
}

export function encodePerformance(name, performance, props = [], credits) {
  const { mesh, times, joints, indices, weights, corrections } = performance;
  return encodeScene([mesh, ...props], undefined, (document, store, sparsePositions) => {
    const { nodes, meshes } = document;
    if (credits) document.asset.copyright = credits;
    let input;
    const channels = [], samplers = [];
    function animate(node, path, values, type) {
      input ??= store(times, 'SCALAR', undefined, true);
      const output = store(values, type);
      channels.push({ sampler: samplers.length, target: { node, path } });
      samplers.push({ input, output, interpolation: 'LINEAR' });
    }
    const primitive = meshes[0].primitives[0];
    primitive.attributes.JOINTS_0 = store(indices, 'VEC4', 34962);
    primitive.attributes.WEIGHTS_0 = store(weights, 'VEC4', 34962);
    document.accessors[primitive.attributes.WEIGHTS_0].normalized = true;
    nodes[0].skin = 0;
    const children = [];
    const root = nodes.push({ name: 'Skin bands', children }) - 1;
    document.scenes[0].nodes.push(root);
    document.skins = [{ joints: children, skeleton: root }];
    for (const [index, track] of joints.entries()) {
      const node = nodes.push({ name: `Band ${index + 1}` }) - 1;
      children.push(node);
      for (const path of ['rotation', 'translation']) {
        const width = path === 'rotation' ? 4 : 3, values = track[path];
        nodes[node][path] = Array.from(values.subarray(0, width));
        if (!values.every((value, offset) => value === values[offset % width])) animate(node, path, values, `VEC${width}`);
      }
    }
    if (corrections.shapes.length) {
      primitive.targets = corrections.shapes.map(shape => ({ POSITION: sparsePositions(shape) }));
      meshes[0].weights = Array.from(corrections.weights.subarray(0, primitive.targets.length));
      animate(0, 'weights', corrections.weights, 'SCALAR');
    }
    for (const [index, prop] of props.entries()) {
      if (!prop.translations) continue;
      if (prop.translations.length !== times.length * 3) throw new RangeError('Mismatched prop track');
      nodes[index + 1].translation = Array.from(prop.translations.subarray(0, 3));
      animate(index + 1, 'translation', prop.translations, 'VEC3');
    }
    if (channels.length) document.animations = [{ name, channels, samplers }];
  });
}
