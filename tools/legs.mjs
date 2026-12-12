import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readSession } from '../examples/arm.mjs';
import { legChains, recordContraction } from '../examples/contraction.mjs';
import { framesAt, radians } from '../examples/pose.mjs';
import { poseRig } from '../src/anatomy/pose.mjs';
import { buildTissue } from '../src/anatomy/tissue.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { inspectSurface, segmentCrosses, crossingPairs } from '../src/geometry/crossings.mjs';
import { measureRoute } from '../src/physics/route.mjs';

const input = JSON.parse(await readFile(new URL('../examples/muscle.json', import.meta.url), 'utf8'));
input.workbench.take = process.argv.includes('--target') ? 'target' : 'kick';
const session = readSession(input);
const { rig, contraction } = session;
const chains = legChains(contraction.chains, 'left');
const units = chains.flatMap(chain => chain.muscles);
const sources = new Set(units.map(unit => unit.source));
assert.equal(sources.size, 15);
assert.equal(units.length, 15);
const difference = (first, second) => Math.max(...first.map((value, index) => Math.abs(value - second[index])));
const anglesAt = frame => chains.map(chain => chain.angle[frame]);
const pose = ([hip, knee, ankle]) => poseRig(rig, { left: { hip, knee, ankle } });
const position = (node, frames) => transform(frames[node.frame], node.point);
function length(path, frames) {
  let total = 0;
  for (const { start, end } of path.spans) {
    const first = position(start, frames), second = position(end, frames);
    total += Math.hypot(...first.map((value, axis) => value - second[axis]));
  }
  return total;
}

const directions = {
  iliacus: [1], glut_max1: [-1], glut_max2: [-1], glut_max3: [-1],
  bifemsh: [0, 1], bifemlh: [-1, 1], semimem: [-1, 1], rect_fem: [1, -1],
  vas_med: [0, -1], vas_int: [0, -1], vas_lat: [0, -1],
  med_gas: [0, 1, -1], lat_gas: [0, 1, -1], soleus: [0, 0, -1], tib_ant: [0, 0, 1],
};
function checkLevers(angles) {
  const step = 1e-5;
  for (let axis = 0; axis < 3; axis++) {
    const shifted = delta => pose(angles.map((value, index) => index === axis ? value + delta : value));
    const before = shifted(-step), after = shifted(step);
    for (const { path, source } of units) {
      measureRoute(path, angles);
      const arm = path.arms[axis] ?? 0;
      assert.equal(Math.sign(arm), directions[source][axis] ?? 0, `${source} direction at ${angles}`);
      const measured = (length(path, before) - length(path, after)) / (2 * step);
      assert(Math.abs(arm - measured) < 1e-8, `${source} axis ${axis} derivative`);
    }
  }
}

for (const [axis, chain] of chains.entries()) {
  for (let sample = 0; sample <= 50; sample++) {
    const angles = [0, 0, 0];
    angles[axis] = chain.hinge.minRad + (chain.hinge.maxRad - chain.hinge.minRad) * sample / 50;
    checkLevers(angles);
  }
}
const collisions = new Set();
function checkClearance(frames) {
  const bones = rig.parts.filter(part => part.side !== 'right' && ['leg', 'foot', 'trunk'].includes(part.area))
    .map(part => [part.bone, inspectSurface(part, frames[part.frame])]);
  for (const { source, path } of units) {
    for (const [index, { start, end }] of path.spans.entries()) {
      const first = position(start, frames), second = position(end, frames);
      for (const [bone, surface] of bones) {
        if (segmentCrosses(first, second, surface)) collisions.add(`${source}/${index} through ${bone}`);
      }
    }
  }
}

for (const frame of session.lift.times.keys()) {
  const angles = anglesAt(frame), frames = framesAt(session, frame);
  const torque = [0, 0, 0];
  for (const unit of units) {
    const { path } = unit;
    measureRoute(path, angles);
    const geometric = length(path, frames);
    assert(Math.abs(geometric - path.lengthM) < 1e-10);
    const tension = unit.stiffness * Math.max(0, geometric - unit.tendonM - unit.length[frame]);
    assert(Math.abs(tension - unit.force[frame]) < 1e-7 && unit.force[frame] >= 0);
    assert(unit.activity[frame] >= 0 && unit.activity[frame] <= 1);
    for (let axis = 0; axis < path.arms.length; axis++) torque[axis] += path.arms[axis] * tension;
  }
  for (let axis = 0; axis < 3; axis++) assert(Math.abs(torque[axis] - chains[axis].torque[frame]) < 1e-8);
  if (frame % 15 === 0) {
    checkLevers(angles);
    assert.deepEqual(crossingPairs(rig.parts, frames), [], `Bone crossing at ${frame}`);
  }
  if (frame % 15 === 0 || process.argv.includes('--full')) checkClearance(frames);
}
assert.deepEqual([...collisions], []);
const refined = legChains(recordContraction(session, 1920).chains, 'left');
const mirror = readSession({ ...input, workbench: { ...input.workbench, loadSide: 'right' } });
const off = readSession({ ...input, workbench: { ...input.workbench, drive: 0 } });
for (const [axis, chain] of chains.entries()) {
  const peak = Math.max(...chain.angle) / radians;
  const delta = difference(chain.angle, refined[axis].angle) / radians;
  console.log(`${chain.key}: peak ${peak.toFixed(2)}°, refinement ${delta.toFixed(3)}°, end ${(chain.angle.at(-1) / radians).toFixed(2)}°`);
  assert(delta < 0.3 && peak > [24, 28, 2][axis]);
  assert.deepEqual(legChains(mirror.contraction.chains, 'right')[axis].angle, chain.angle);
  assert(legChains(contraction.chains, 'right')[axis].angle.every(value => !value));
  assert(legChains(off.contraction.chains, 'left')[axis].angle.every(value => Math.abs(value) < 1e-9));
}
const frame = 115, frames = framesAt(session, frame);
const tissue = buildTissue(rig, contraction.chains);
const coupled = tissue.deform(frames, frame).positions.slice();
for (const unit of units) unit.length[frame] = unit.restM;
const effect = difference(coupled, tissue.deform(frames, frame).positions);
console.log(`Holding the skeleton fixed, resetting lower limb fibers changes skin by ${(effect * 1000).toFixed(3)} mm`);
assert(effect > 0.0001);
