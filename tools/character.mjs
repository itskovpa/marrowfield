import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { readSession } from '../examples/arm.mjs';
import { framesAt, stride } from '../examples/pose.mjs';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { poseRig } from '../src/anatomy/pose.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { buildTissue } from '../src/anatomy/tissue.mjs';
import { identity, rotate, transform } from '../src/geometry/frame.mjs';
import { facesCross, inspectSurface } from '../src/geometry/crossings.mjs';
import { encodeGlb } from '../src/io/glb.mjs';
import { modelCredits } from './credits.mjs';

const args = process.argv.slice(2);
const path = args.find(arg => arg !== '--sweep') ?? new URL('../examples/muscle.json', import.meta.url);
const session = readSession(JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')));
const { rig } = session;
const skin = buildSkin(rig, session.contraction?.chains);

function inspect({ positions, normals, owners, colors }, count) {
  assert.equal(positions.length, normals.length);
  assert.equal(positions.length, colors.length);
  assert.equal(positions.length, owners.length * 3);
  for (let index = 0; index < positions.length; index += 3) {
    assert(Number.isFinite(positions[index] + positions[index + 1] + positions[index + 2]), 'Nonfinite position');
    const squared = normals[index] ** 2 + normals[index + 1] ** 2 + normals[index + 2] ** 2;
    assert(Math.abs(squared - 1) < 1e-5, 'Invalid normal');
    const owner = owners[index / 3];
    assert(owner >= 1 && owner <= count, 'Invalid selection');
  }
}

function closedEdges({ indices, positions }, shellEnd) {
  const edges = new Map();
  const size = positions.length / 3;
  for (let index = 0; index < indices.length; index += 3) {
    for (let corner = 0; corner < 3; corner++) {
      const start = indices[index + corner], end = indices[index + (corner + 1) % 3];
      assert(start < size && end < size && start !== end, 'Invalid edge');
      const key = start * size + end;
      assert(!edges.has(key), 'Repeated directed edge');
      edges.set(key, index);
    }
  }
  for (const key of edges.keys()) assert(edges.has((key % size) * size + Math.floor(key / size)), 'Open seam');
  const reached = new Set([0]), vertices = new Set();
  for (const index of reached) {
    for (let corner = 0; corner < 3; corner++) {
      const start = indices[index + corner], end = indices[index + (corner + 1) % 3];
      vertices.add(start);
      const adjacent = edges.get(end * size + start);
      assert(adjacent < shellEnd, 'Skin depends on cosmetic faces to close');
      reached.add(adjacent);
    }
  }
  assert.equal(3 * reached.size, shellEnd, 'Disconnected skin shells');
  assert.equal(vertices.size - reached.size / 2, 2, 'Unexpected skin topology');
}

function checkRestCrossings({ source, shellEnd }) {
  const { faces } = inspectSurface({ positions: source.positions, indices: source.indices.subarray(0, shellEnd) }, identity);
  faces.sort((first, second) => first.low[1] - second.low[1]);
  for (const [index, face] of faces.entries()) {
    for (let next = index + 1; next < faces.length && faces[next].low[1] <= face.high[1]; next++) {
      const other = faces[next];
      if (other.low[0] > face.high[0] || other.high[0] < face.low[0] ||
          other.low[2] > face.high[2] || other.high[2] < face.low[2]) continue;
      if (face.points.some(point => other.points.includes(point))) continue;
      const witness = [];
      if (facesCross(face, other, witness)) assert.fail(`Skin crosses itself at rest: ${witness.join(', ')} m`);
    }
  }
}

function checkRest(rig, skin) {
  const rest = skin.deform(poseRig(rig));
  inspect(rest, rig.parts.length);
  assert.deepEqual(rest.positions, skin.source.positions);
  assert.deepEqual(rest.normals, skin.source.normals);
  closedEdges(rest, skin.shellEnd);
}

function checkSpineBinding(rig, skin) {
  const noTissue = new Float32Array(skin.source.positions.length);
  for (const [joint, owner] of [['L3', 'L4'], ['C5', 'C5'], ['C3', 'C5']]) {
    const pose = poseRig(rig);
    pose[joint] = rotate([0, 1, 0], 0.1);
    const { positions, owners } = skin.deform(pose, noTissue);
    let moved = 0;
    for (const [vertex, id] of owners.entries()) {
      const offset = 3 * vertex;
      const distance = Math.hypot(positions[offset] - skin.source.positions[offset],
        positions[offset + 2] - skin.source.positions[offset + 2]);
      if (distance < 1e-6) continue;
      assert.equal(rig.parts[id - 1].id, owner, `Unexpected displacement by ${joint}`);
      moved++;
    }
    assert(moved >= 64, `${joint} must drive at least one full skin ring`);
  }
}

function mirroredCenters(rig, skin, limb) {
  const { positions, owners } = skin.deform(poseRig(rig, { left: limb, right: limb }));
  const totals = new Map();
  for (const [index, owner] of owners.entries()) {
    const { side, bone } = rig.parts[owner - 1];
    if (!side) continue;
    if (!totals.has(bone)) totals.set(bone, [0, 0, 0, 0]);
    const sum = totals.get(bone), sign = side === 'left' ? 1 : -1;
    sum[0] += positions[3 * index];
    sum[1] += positions[3 * index + 1] * sign;
    sum[2] += positions[3 * index + 2] * sign;
    sum[3]++;
  }
  for (const [bone, [across, height, depth, count]] of totals) {
    assert(2 * Math.hypot(across, height, depth) / count < 1e-6, `Asymmetric ${bone} center`);
  }
}

if (args.includes('--sweep')) {
  checkRest(rig, skin);
  checkRestCrossings(skin);
  checkSpineBinding(rig, skin);
  for (let index = 0; index < 72; index++) {
    inspect(skin.deform(poseRig(rig, stride(index / 60))), rig.parts.length);
  }
  const pose = { left: { bend: 2.4, turn: 1.9, raise: 1.5 }, right: { knee: 1.8, hip: 1.1 }, look: 0.8, twist: -0.5 };
  mirroredCenters(rig, skin, { ...pose.left, ...pose.right });
  const posed = skin.deform(poseRig(rig, pose));
  const original = posed.positions.slice();
  for (const axis of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
    const root = rotate(axis, Math.PI, [0.14, 0.91, -0.08]);
    const rotated = skin.deform(poseRig(rig, { ...pose, root }));
    assert.equal(rotated.positions, posed.positions);
    for (let index = 0; index < original.length; index += 3) {
      const expected = transform(root, original.subarray(index, index + 3));
      for (let component = 0; component < 3; component++) {
        assert(Math.abs(rotated.positions[index + component] - expected[component]) < 1e-6, 'Inconsistent root rotation');
      }
    }
  }
  checkRest(rig, skin);
  for (const [heightM, span, upper, forearm, hand, knee, foot] of [
    [1.4, 0.32, 0.26, 0.21, 0.14, 0.42, 0.21], [2.2, 0.5, 0.39, 0.33, 0.22, 0.53, 0.3],
  ]) {
    const scale = heightM / 1.76;
    const body = buildBody({ heightM, shoulderWidthM: span * scale, upperArmM: upper * scale, forearmM: forearm * scale,
      handM: hand * scale, kneeHeightM: knee * scale, footM: foot * scale });
    const variant = buildRig(body);
    const surface = buildSkin(variant);
    checkRest(variant, surface);
    inspect(surface.deform(poseRig(variant, pose)), variant.parts.length);
  }
  console.log('One connected skin, closed edges, rest crossings, spine binding, 72 stride frames, mirrored centers, three half-turns and two sizing limits passed');
}

const mesh = session.contraction
  ? buildTissue(rig, session.contraction.chains, skin).deform(framesAt(session), session.recipe.workbench.frame)
  : skin.deform(framesAt(session));
inspect(mesh, rig.parts.length);
const bytes = encodeGlb([mesh], undefined, [], undefined, modelCredits(rig.body));
const file = rig.body.humerus ? 'character-landmarks.glb' : 'character.glb';
const output = new URL('../out/', import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL(file, output), bytes);
console.log(`out/${file}: ${bytes.length} bytes, static pose, ${mesh.positions.length / 3} vertices, ${mesh.indices.length / 3} triangles, ${skin.bands} blend bands`);
