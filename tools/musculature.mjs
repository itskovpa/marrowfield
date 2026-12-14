import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readSession } from '../examples/arm.mjs';
import { framesAt, handStudy } from '../examples/pose.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { buildTissue } from '../src/anatomy/tissue.mjs';
import { poseRig } from '../src/anatomy/pose.mjs';
import { buildMusculature, measurePath } from '../src/anatomy/musculature.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { muscleRenderer } from '../src/render/musculature.mjs';
import { anatomyLayers } from '../src/render/layers.mjs';
import { solid } from './solid.mjs';

const input = JSON.parse(await readFile(new URL('../examples/muscle.json', import.meta.url), 'utf8'));
const { rig } = readSession(input), paths = buildMusculature(rig);
const skin = buildSkin(rig, undefined, paths), render = muscleRenderer(paths);
const names = new Set(paths.map(path => path.name));
assert(names.size >= 109 && paths.length >= 414);
const regions = new Set(paths.map(path => path.region));
assert.deepEqual(regions, new Set(['head', 'neck', 'chest', 'back', 'abdomen', 'shoulder', 'arm', 'forearm', 'hand', 'hip', 'thigh', 'shin', 'foot']));
const rest = poseRig(rig);
for (let index = 0; index < paths.length; index += 2) {
  const left = paths[index], right = paths[index + 1];
  assert.equal(left.side, 'left');
  assert.equal(right.side, 'right');
  assert.equal(left.name, right.name);
  assert(left.restM > 0 && Math.abs(left.restM - right.restM) < 0.001, left.name);
  for (const [node, point] of left.nodes.entries()) {
    assert(point.radiusM > 0 && Number.isFinite(point.radiusM));
    const mirror = right.nodes[node].center;
    const tolerance = point.bone && !rig.parts[point.owner - 1].side ? 0.001 : 1e-7;
    assert(Math.hypot(point.center[0] + mirror[0], point.center[1] - mirror[1], point.center[2] - mirror[2]) < tolerance, left.name);
  }
}
console.log(`${paths.length} bilateral paths, ${names.size} labels, ${regions.size} regions`);

function checkResponse(pose, name, side, sign) {
  const frames = poseRig(rig, pose);
  const group = paths.filter(path => path.name === name && path.side === side);
  assert(group.length);
  for (const path of group) {
    assert((measurePath(path, frames) - path.restM) * sign > 0.0001, name);
    assert((1 - path.thickness) * sign > 0, name);
  }
  const signal = new Float32Array(skin.source.positions.length);
  skin.response.apply(frames, signal);
  assert(signal.some(value => Math.abs(value) > 0.00001), name);
}
for (const side of ['left', 'right']) {
  const fist = { [side]: handStudy(2.25, rig.body) };
  checkResponse(fist, 'Flexor digitorum profundus', side, -1);
  checkResponse(fist, 'Extensor digitorum', side, 1);
  checkResponse({ jaw: 0.2 }, 'Masseter', side, 1);
  checkResponse({ lean: 0.25 }, 'Rectus abdominis', side, -1);
  checkResponse({ look: side === 'left' ? -0.5 : 0.5 }, 'Sternocleidomastoid', side, -1);
}
const noPaths = buildSkin(rig, undefined, []);
assert(skin.source.positions.some((value, index) => Math.abs(value - noPaths.source.positions[index]) > 0.0001));
const chest = buildSkin(rig, undefined, paths.filter(path => path.side === 'left' && path.name === 'Pectoralis major'));
const isolated = new Float32Array(chest.source.positions.length);
assert(!chest.response.apply(rest, isolated));
const baseline = chest.deform(rest, isolated).positions.slice();
assert(chest.response.apply(poseRig(rig, { left: { reach: 0.6 } }), isolated));
const fixed = chest.deform(rest, isolated);
assert(fixed.positions.some((value, index) => Math.abs(value - baseline[index]) > 1e-5 &&
  rig.parts[chest.owners[Math.floor(index / 3)] - 1].bone === 'sternum'));

function checkPose(label, frames, mesh) {
  const contains = solid(mesh, skin.shellEnd);
  let count = 0, samples = 0;
  render(({ positions }, matrix, color, owner, path) => {
    count++;
    for (const node of [path.nodes[0], path.nodes.at(-1)]) {
      const part = rig.parts[node.owner - 1];
      assert.equal(part.id, node.bone);
      const point = [0, 1, 2].map(axis => node.weights.reduce((sum, weight, corner) =>
        sum + weight * part.positions[3 * part.indices[node.face + corner] + axis], 0));
      const expected = transform(frames[part.frame], point);
      assert(node.center.every((value, axis) => Math.abs(value - expected[axis]) < 1e-8), path.name);
    }
    for (let offset = 0; offset < positions.length; offset += 3) {
      const point = positions.subarray(offset, offset + 3);
      if (!contains(point)) assert.fail(`${label}: ${path.side} ${path.name} outside skin at ${point.join(', ')} m`);
      samples++;
    }
  }, frames);
  assert.equal(count, paths.length);
  return samples;
}
checkPose('Rest', rest, skin.deform(rest));
const interval = process.argv.includes('--full') ? 1 : 15;
for (const take of ['muscle', 'kick', 'target', 'hands', 'stride']) {
  input.workbench.take = take;
  const session = readSession(input), { contraction } = session;
  const tissue = contraction && buildTissue(rig, contraction.chains, skin);
  const layers = anatomyLayers(rig, contraction);
  let emitted = 0;
  layers(mesh => {
    assert(mesh.positions.every(Number.isFinite), mesh.name);
    if (names.has(mesh.name)) emitted++;
  }, framesAt(session, 135), 135, 'muscles');
  assert.equal(emitted, paths.length);
  let samples = 0;
  for (let frame = 0; frame < session.lift.times.length; frame += interval) {
    const frames = framesAt(session, frame);
    samples += checkPose(`${take} key ${frame}`, frames, tissue ? tissue.deform(frames, frame) : skin.deform(frames));
  }
  console.log(`${take}: ${samples} muscle vertices inside, both attachments checked per path and pose`);
}
