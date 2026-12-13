import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readSession } from '../examples/arm.mjs';
import { framesAt } from '../examples/pose.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { buildTissue } from '../src/anatomy/tissue.mjs';
import { poseRig } from '../src/anatomy/pose.mjs';
import { identity, rotate, transform } from '../src/geometry/frame.mjs';
import { chainRenderer } from '../src/render/chains.mjs';
import { inspectSurface, surfacesCross } from '../src/geometry/crossings.mjs';

function verifyAnchors(chain, frame, pose, parts) {
  const parent = pose[chain.parent];
  const rotation = rotate(chain.hinge.axis, chain.angle[frame], chain.hinge.pivot);
  for (const unit of [...chain.fibers, ...chain.muscles]) {
    const { origin, insertion } = unit;
    for (const anchor of unit.anchors ?? [origin, insertion]) {
      const { bone, face, weights } = anchor;
      const part = parts.get(chain.side ? `${chain.side}:${bone}` : bone);
      assert(weights.every(value => value >= -1e-12 && value <= 1 + 1e-12));
      assert(Math.abs(weights[0] + weights[1] + weights[2] - 1) < 1e-12);
      const local = [0, 1, 2].map(axis => weights.reduce((sum, weight, corner) =>
        sum + weight * part.positions[3 * part.indices[face + corner] + axis], 0));
      const expected = transform(pose[part.frame], local);
      const fixed = unit.path ? origin.point : unit.fixed, moving = unit.path ? insertion.point : unit.moving;
      const end = anchor === origin ? fixed : transform(rotation, moving);
      const actual = anchor.frame ? transform(pose[anchor.frame], anchor.point) : transform(parent, end);
      assert(Math.hypot(...actual.map((value, axis) => value - expected[axis])) < 1e-8, `${chain.key}/${bone} detached`);
    }
  }
}

function solid({ positions, indices }, limit) {
  const cell = coordinate => Math.floor(coordinate * 100);
  const key = (column, row) => column + row * 4096;
  const bins = new Map(), points = [];
  const project = ([across, height, depth]) => [across + 0.0873 * depth, height - 0.0517 * depth, depth];
  for (let offset = 0; offset < positions.length; offset += 3) points.push(project(positions.subarray(offset, offset + 3)));
  for (let index = 0; index < limit; index += 3) {
    const [left, top, start] = points[indices[index]];
    const [middle, center, next] = points[indices[index + 1]], [right, bottom, end] = points[indices[index + 2]];
    const width = middle - left, height = center - top, run = right - left, rise = bottom - top;
    const area = width * rise - run * height;
    if (!area) continue;
    const face = { left, top, start, width, height, run, rise, area, first: next - start, second: end - start };
    for (let row = cell(Math.min(top, center, bottom)); row <= cell(Math.max(top, center, bottom)); row++) {
      for (let column = cell(Math.min(left, middle, right)); column <= cell(Math.max(left, middle, right)); column++) {
        const id = key(column, row);
        if (!bins.has(id)) bins.set(id, []);
        bins.get(id).push(face);
      }
    }
  }
  return point => {
    const [across, height, depth] = project(point);
    let winding = 0;
    for (const face of bins.get(key(cell(across), cell(height))) ?? []) {
      const horizontal = across - face.left, vertical = height - face.top;
      const along = (horizontal * face.rise - vertical * face.run) / face.area;
      if (along < 0 || along > 1) continue;
      const side = (vertical * face.width - horizontal * face.height) / face.area;
      if (side < 0 || side + along > 1) continue;
      if (face.start + along * face.first + side * face.second > depth) winding += Math.sign(face.area);
    }
    return winding !== 0;
  };
}

const example = process.argv.includes('--landmarks') ? 'landmarks' : 'muscle';
const input = JSON.parse(await readFile(new URL(`../examples/${example}.json`, import.meta.url), 'utf8'));
if (process.argv.includes('--kick')) input.workbench.take = 'kick';
if (process.argv.includes('--target')) input.workbench.take = 'target';
const hands = process.argv.includes('--hands');
if (hands) input.workbench.take = 'hands';
const session = readSession(input);
const { rig, contraction } = session;
const parts = new Map(rig.parts.map(part => [part.id, part]));
const skin = buildSkin(rig, contraction?.chains), tissue = contraction && buildTissue(rig, contraction.chains, skin);
const draw = chainRenderer(rig.body.scale);
const full = process.argv.includes('--full');
const sweep = full || process.argv.includes('--sweep');
const detail = full || process.argv.includes('--detail');
const panels = full || process.argv.includes('--panels');
const samples = full ? Array.from(session.lift.times.keys()) :
  sweep ? Array.from({ length: 25 }, (_, index) => index * 15) : [0, 180];
let failures = 0, tested = 0;
for (const frame of [null, ...samples]) {
  const pose = frame === null ? poseRig(rig) : framesAt(session, frame);
  const outer = frame === null || !tissue ? skin.deform(pose) : tissue.deform(pose, frame);
  const contains = solid(outer, skin.shellEnd);
  const fascia = panels && tissue && frame !== null && inspectSurface(tissue.deform(pose, frame, 'fascia'), identity);
  assert(contains([0, 1, 0]) && !contains([0, 1, 0.4]));
  let total = 0, escaped = 0;
  const report = new Map();
  function check(name, mesh, matrix) {
    const { positions, indices } = mesh;
    if (fascia) {
      const location = [];
      if (surfacesCross(fascia, inspectSurface(mesh, matrix), location)) {
        failures++;
        console.log(`${frame} panel ${name} at ${location.map(value => Math.round(value * 1000)).join(',')}`);
      }
    }
    function test(point) {
      total++;
      if (contains(point)) return;
      escaped++;
      if (!report.has(name)) report.set(name, { count: 0, low: [...point], high: [...point] });
      const result = report.get(name);
      result.count++;
      for (let axis = 0; axis < 3; axis++) {
        result.low[axis] = Math.min(result.low[axis], point[axis]);
        result.high[axis] = Math.max(result.high[axis], point[axis]);
      }
    }
    const vertex = index => transform(matrix, positions.subarray(index * 3, index * 3 + 3));
    for (let index = 0; index < positions.length / 3; index++) test(vertex(index));
    if (!detail) return;
    for (let index = 0; index < indices.length; index += 3) {
      const points = [vertex(indices[index]), vertex(indices[index + 1]), vertex(indices[index + 2])];
      test(points[0].map((value, axis) => (value + points[1][axis] + points[2][axis]) / 3));
      for (let corner = 0; corner < 3; corner++) {
        const next = (corner + 1) % 3;
        if (indices[index + corner] < indices[index + next]) {
          test(points[corner].map((value, axis) => (value + points[next][axis]) / 2));
        }
      }
    }
  }
  for (const part of rig.parts) {
    if (!hands || part.area === 'hand' || part.area === 'arm') check(part.id, part, pose[part.frame]);
  }
  if (frame !== null && contraction) for (const chain of contraction.chains) {
    verifyAnchors(chain, frame, pose, parts);
    draw((mesh, matrix) => check(`${chain.side ?? 'core'}:${chain.key}/${mesh.name}`, mesh, matrix), chain, pose, frame, 'muscles');
  }
  tested += total;
  if (!full || escaped || !(frame % 60)) console.log(`${frame ?? 'rest'}: ${escaped}/${total} samples outside, ${report.size} groups`);
  if (!sweep || process.argv.includes('--verbose')) {
    const mm = point => point.map(value => Math.round(value * 1000)).join(',');
    for (const [name, result] of report) console.log(`${name} ${result.count} [${mm(result.low)}] [${mm(result.high)}]`);
  }
  failures += escaped;
}
assert.equal(failures, 0, 'Exterior samples or panel crossings');
console.log(`Rest and ${samples.length} frames: ${tested} samples inside. ${hands ? 'Arm and hand bones.' : 'All anchor checks passed.'}`);
