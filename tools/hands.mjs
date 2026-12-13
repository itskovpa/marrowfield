import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readSession } from '../examples/arm.mjs';
import { controls, framesAt, handStudy, readPose } from '../examples/pose.mjs';
import { poseRig } from '../src/anatomy/pose.mjs';
import { buildSkin, regionIndices } from '../src/anatomy/skin.mjs';
import { regionalOffsets } from '../src/anatomy/regional.mjs';
import { columnDot, identity, transform } from '../src/geometry/frame.mjs';
import { crossingPairs, inspectSurface, surfacesCross } from '../src/geometry/crossings.mjs';
import { surfaceGap } from '../src/geometry/proximity.mjs';
import { gesture } from '../src/motion/gesture.mjs';

const input = JSON.parse(await readFile(new URL('../examples/lift.json', import.meta.url), 'utf8'));
const { rig, lift } = readSession(input), skin = buildSkin(rig), rest = poseRig(rig);
const details = regionalOffsets(rig, skin);
const wrist = [0, -rig.body.forearmM, 0];
const distance = (first, second) => Math.hypot(...first.map((value, axis) => value - second[axis]));
const parts = new Map(rig.parts.map(part => [part.id, part]));
const targets = new Map([['wrist', 'hand'], ['deviation', 'hand']]);
for (const chain of rig.digits) for (const joint of chain) {
  for (const [name] of joint.controls) targets.set(name, joint.id);
}
assert.equal(targets.size, 25);

function digitSurface(model, envelope, side, group) {
  const faces = regionIndices(envelope, model.parts, part => part.side === side && part.group === group);
  const start = Math.min(...faces), end = Math.max(...faces) + 1;
  const indices = faces.map(vertex => vertex - start);
  return mesh => inspectSurface({ positions: mesh.positions.subarray(3 * start, 3 * end), indices }, identity);
}

function checkFist(model, envelope, side) {
  const groups = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'];
  const surfaces = groups.map(group => digitSurface(model, envelope, side, group));
  return (frames, time) => {
    const mesh = envelope.deform(frames);
    const [thumb, ...fingers] = surfaces.map(inspect => inspect(mesh));
    for (const [index, finger] of fingers.entries()) {
      assert(!surfacesCross(thumb, finger), `${side} thumb crosses ${groups[index + 1]} at ${time} s`);
    }
    if (time !== 2.25) return;
    const palm = frames[side + ':hand'];
    const joint = id => transform(frames[side + ':' + id], model.digits.flat().find(part => part.id === id).pivot);
    const tip = transform(frames[side + ':thumb-3'], model.parts.find(part => part.id === side + ':thumb-3').landmarks[1].point);
    const along = (point, origin, axis) => point.reduce((sum, value, row) => sum + (value - origin[row]) * palm[row * 4 + axis], 0);
    assert(along(tip, joint('index-3'), 0) < 0 && along(tip, joint('ring-3'), 0) > 0);
    for (const [index, name] of ['index', 'middle'].entries()) {
      const gap = surfaceGap(thumb, fingers[index]);
      assert(gap.distance < 0.003 * model.body.scale, `${side} thumb floats above ${name}`);
      assert(along(index ? tip : joint('thumb-3'), joint(name + '-3'), 2) > 0.012 * model.body.scale,
        `${side} thumb must fold outside ${name}`);
    }
  };
}

for (const side of ['left', 'right']) {
  const prefix = side + ':', opposite = side === 'left' ? 'right:' : 'left:';
  const bones = rig.parts.filter(part => part.side === side && ['arm', 'hand'].includes(part.area));
  for (const [name, id] of targets) {
    const recipe = { ...input, workbench: { side, scope: 'hand', manualDeg: 0, turnDeg: 0, pose: { [side]: { [name]: 5 } } } };
    const session = readSession(recipe);
    const frames = framesAt(session);
    assert.equal(session.recipe.workbench.pose[side][name], 5);
    assert.notDeepEqual(frames[prefix + id], rest[prefix + id], name);
    for (const key of Object.keys(rest)) if (key.startsWith(opposite)) assert.deepEqual(frames[key], rest[key]);
    const { positions, owners } = skin.deform(frames);
    let movement = 0;
    for (let vertex = 0; vertex < owners.length; vertex++) {
      const owner = rig.parts[owners[vertex] - 1];
      if (owner.side !== side || owner.area !== 'hand') continue;
      const offset = 3 * vertex;
      movement = Math.max(movement, distance(positions.subarray(offset, offset + 3), skin.source.positions.subarray(offset, offset + 3)));
    }
    assert(movement > 0.0004, `No hand surface motion for ${name}`);
  }
  for (const angle of [-0.32, 0.32]) {
    const frames = poseRig(rig, { [side]: { turn: 1.1, deviation: 0.12, wrist: angle } });
    for (const [joint, ratio] of [['scaphoid', angle > 0 ? 0.73 : 0.99], ['lunate', angle > 0 ? 0.46 : 0.68]]) {
      const pitch = Math.asin(-columnDot(frames[prefix + 'radius'], 2, frames[prefix + joint], 1));
      assert(Math.abs(pitch - ratio * angle) < 1e-10);
    }
  }
  const check = checkFist(rig, skin, side);
  for (const time of lift.times) {
    const frames = poseRig(rig, { [side]: handStudy(time, rig.body) });
    check(frames, time);
    assert.deepEqual(crossingPairs(bones, frames), [], `${side} at ${time} s`);
    const pivot = transform(frames[prefix + 'radius'], wrist);
    for (const key of ['hand', 'scaphoid', 'lunate']) assert(distance(pivot, transform(frames[prefix + key], wrist)) < 1e-9);
    for (const chain of rig.digits) {
      let parent = frames[prefix + 'hand'];
      for (const { id, pivot } of chain) {
        const part = parts.get(prefix + id), child = frames[part.frame];
        assert(distance(transform(parent, pivot), transform(child, part.landmarks[0].point)) < 1e-9, id);
        parent = child;
      }
    }
  }
}
for (const handM of [0.14, 0.15, 0.16, 0.17, 0.18, 0.19, 0.2, 0.21, 0.22]) {
  const { rig: sized } = readSession({ ...input, body: { ...input.body, handM } });
  const check = checkFist(sized, buildSkin(sized), 'left');
  for (const time of [1.5, 1.7, 1.85, 2.25, 2.8, 3.1, 4.9]) {
    check(poseRig(sized, { left: handStudy(time, sized.body) }), time);
  }
}
assert.throws(() => readPose({ left: { indexPip: 101 } }));
assert.equal(controls.thumb.length, 5);
const cue = { bend: 0.3, extension: 0, lift: 1, thumb: 0 };
assert(gesture('carry', 'right', 360, cue).indexPip > gesture('carry', 'left', 360, cue).indexPip + 0.5);
assert(gesture('wave', 'left', 0, cue).middleMcp < gesture(undefined, 'left', 0, cue).middleMcp);

function peak(pose, side, bone, front) {
  const offsets = details(poseRig(rig, pose));
  let maximum = 0;
  for (let vertex = 0; vertex < skin.owners.length; vertex++) {
    const offset = vertex * 3, points = skin.source.positions;
    if (rig.parts[skin.owners[vertex] - 1].bone !== bone || points[offset] * side < 0.005 || points[offset + 2] * front <= 0) continue;
    maximum = Math.max(maximum, Math.abs(offsets[offset + 2]));
  }
  return maximum;
}
assert.equal(details(rest), undefined);
for (const sign of [-1, 1]) {
  const turn = { look: sign * 0.8 }, arm = sign === 1 ? 'left' : 'right';
  assert(peak(turn, -sign, 'C5', 1) > 0.001 && peak(turn, sign, 'C5', 1) < 1e-6);
  assert(peak(turn, sign, 'C5', -1) > 0.001 && peak(turn, -sign, 'C5', -1) < 1e-6);
  assert(peak({ [arm]: { reach: 1 } }, sign, 'sternum', 1) > 0.003);
  assert(peak({ [arm]: { raise: 1.5 } }, sign, 'sternum', -1) > 0.001);
  assert(peak({ [arm]: handStudy(2.2) }, sign, 'ulna', 1) > 0.001);
}
console.log('25 controls per side, wrist ratios, bilateral fist clearance, thumb placement, joint continuity and regional responses passed');
