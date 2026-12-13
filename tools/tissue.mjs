import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readSession } from '../examples/arm.mjs';
import { recordContraction } from '../examples/contraction.mjs';
import { framesAt, radians } from '../examples/pose.mjs';
import { buildChains } from '../src/anatomy/chains.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { buildTissue } from '../src/anatomy/tissue.mjs';
import { crossingPairs, inspectSurface, segmentCrosses, surfacesCross } from '../src/geometry/crossings.mjs';
import { identity, rotate, transform } from '../src/geometry/frame.mjs';
import { bellyRadius, measureMuscle, stepMuscle } from '../src/physics/muscle.mjs';
import { anatomyLayers } from '../src/render/layers.mjs';

const example = process.argv.includes('--landmarks') ? 'landmarks' : 'muscle';
const input = JSON.parse(await readFile(new URL(`../examples/${example}.json`, import.meta.url), 'utf8'));
const session = readSession(input);
const { rig, contraction, recipe } = session;
const { focus, chains } = contraction;
const { frame } = recipe.workbench;
const fresh = () => buildChains(rig, recipe.workbench.release);
const peak = values => values.reduce((maximum, value) => Math.max(maximum, Math.abs(value)), 0);
const difference = (first, second) => peak(first.map((value, index) => value - second[index]));

function geometricLength(path, hinge, angle) {
  const rotation = rotate(hinge.axis, angle, hinge.pivot);
  const end = transform(rotation, path.moving);
  const distance = (first, second) => Math.hypot(...first.map((value, axis) => value - second[axis]));
  if (!path.wrap || angle <= path.wrap.onset) return distance(path.fixed, end);
  const entry = path.wrap.contact(angle, 0), exit = path.wrap.contact(angle, 1);
  const angular = 2 * Math.asin(Math.hypot(entry[1] - exit[1], entry[2] - exit[2]) / (2 * path.wrap.radiusM));
  return distance(path.fixed, entry) + Math.hypot(entry[0] - exit[0], angular * path.wrap.radiusM) + distance(exit, end);
}

function checkPaths({ chains }) {
  for (const { hinge, muscles, angle, torque, key } of chains) {
    if (muscles[0].path.spans) continue;
    for (const [index, unit] of muscles.entries()) {
      const { path, restM, radiusM } = unit;
      if (path.wrap) {
        const { onset, radiusM: radius, contact } = path.wrap;
        assert(onset > hinge.minRad && onset < hinge.maxRad);
        const delta = 1e-8;
        measureMuscle(path, onset - delta);
        const { lengthM, momentArmM } = path;
        measureMuscle(path, onset + delta);
        assert(Math.abs(path.lengthM - lengthM) < 1e-8 && Math.abs(path.momentArmM - momentArmM) < 1e-8);
        for (const bend of [onset, (onset + hinge.maxRad) / 2, hinge.maxRad]) {
          const end = transform(rotate(hinge.axis, bend, hinge.pivot), path.moving);
          for (const [site, tip] of [[contact(bend, 0), path.fixed], [contact(bend, 1), end]]) {
            assert(Math.abs(Math.hypot(site[1], site[2]) - radius) < 1e-10);
            assert(Math.abs(site[1] * (tip[1] - site[1]) + site[2] * (tip[2] - site[2])) < 1e-10);
          }
        }
      }
      for (let sample = 0; sample <= 50; sample++) {
        const value = hinge.minRad + (hinge.maxRad - hinge.minRad) * sample / 50;
        const step = 1e-5;
        const slope = (geometricLength(path, hinge, value + step) - geometricLength(path, hinge, value - step)) / (2 * step);
        measureMuscle(path, value);
        assert(Math.abs(path.momentArmM + slope) < 1e-8, `${key} path derivative`);
        assert(index === 1 ? path.momentArmM < 0 : path.momentArmM > 0, `${key} antagonist direction`);
      }
      for (const [sample, length] of unit.length.entries()) {
        measureMuscle(path, angle[sample]);
        const extension = Math.max(0, geometricLength(path, hinge, angle[sample]) - length - unit.tendonM);
        assert(unit.activity[sample] >= 0 && unit.activity[sample] <= 1);
        assert(unit.force[sample] >= 0 && Math.abs(unit.force[sample] - extension * unit.stiffness) < 1e-7);
        assert(Math.abs(bellyRadius(unit, length) ** 2 * length - radiusM ** 2 * restM) < 1e-12);
      }
    }
    for (const [sample, value] of angle.entries()) {
      let total = 0;
      for (const unit of muscles) {
        measureMuscle(unit.path, value);
        total += unit.path.momentArmM * unit.force[sample];
      }
      assert(Math.abs(total - torque[sample]) < 1e-9, `${key} muscle torque`);
    }
  }
}

function checkRate(scene) {
  const refined = recordContraction(scene, 1920);
  return Math.max(...scene.contraction.chains.map((chain, index) => difference(chain.angle, refined.chains[index].angle) / radians));
}

function checkFlexorClearance() {
  const triangle = inspectSurface({ positions: new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: [0, 1, 2] }, identity);
  assert(segmentCrosses([0.25, 0.25, -1], [0.25, 0.25, 1], triangle));
  assert(!segmentCrosses([0.25, 0.25, -1], [0.25, 0.25, 0], triangle));
  assert(!segmentCrosses([0.75, 0.75, -1], [0.75, 0.75, 1], triangle));
  const surfaces = ['humerus', 'radius', 'ulna'].map(id => [id, inspectSurface(rig.arm.parts.find(part => part.id === id), identity)]);
  const { hinge, muscles } = focus;
  const flexors = muscles.filter(unit => !unit.path.wrap);
  assert.deepEqual(flexors.map(unit => unit.name), ['Biceps', 'Brachialis']);
  for (let degree = 0; degree <= 145; degree++) {
    const bend = rotate(hinge.axis, degree * radians, hinge.pivot);
    const inverse = rotate(hinge.axis, -degree * radians, hinge.pivot);
    for (const { name, path, origin, insertion } of flexors) {
      for (const [bone, surface] of surfaces) {
        const points = bone === 'humerus' ? [origin.point, path.fixed, transform(bend, path.moving), transform(bend, insertion.point)] :
          [transform(inverse, origin.point), transform(inverse, path.fixed), path.moving, insertion.point];
        for (let index = 1; index < points.length; index++) {
          assert(!segmentCrosses(points[index - 1], points[index], surface), `${name} segment ${index} pierces ${bone} at ${degree}°`);
        }
      }
    }
  }
  console.log('Both flexor centerlines clear the three long bone surfaces at 146 sampled angles');
}

assert.equal(session.lift.steps, 0);
assert.equal(chains.length, 14);
assert.equal(chains.reduce((count, item) => count + item.fibers.length, 0), 52);
checkPaths(contraction);
for (const { name, path } of focus.muscles) {
  const length = degrees => geometricLength(path, focus.hinge, degrees * radians);
  const start = name === 'Triceps' ? 30 : 20;
  const mean = (length(start) - length(120)) * 1000 / ((120 - start) * radians);
  let maximum = 0;
  for (let degree = start; degree <= 120; degree++) {
    measureMuscle(path, degree * radians);
    maximum = Math.max(maximum, Math.abs(path.momentArmM) * 1000);
  }
  console.log(`${name} (${start}–120°): ${mean.toFixed(2)} mm mean signed lever, ${maximum.toFixed(2)} mm peak magnitude`);
}
const error = checkRate(session);
assert(error < 0.15);
const repeat = readSession(JSON.parse(JSON.stringify(recipe)));
assert.deepEqual(repeat.contraction.focus.angle, focus.angle);
const unloaded = readSession({ ...input, field: { ...input.field, downN: 0 } });
const outside = readSession({ ...input, actor: { ...input.actor, positionM: [2, 0, 0] } });
const mirror = readSession({ ...input, workbench: { ...input.workbench, loadSide: 'right' } });
assert.deepEqual(outside.contraction.focus.angle, unloaded.contraction.focus.angle);
assert.deepEqual(mirror.contraction.focus.angle, focus.angle);
assert.deepEqual(contraction.chains.find(item => item.side === 'right' && item.key === 'bend').angle, unloaded.contraction.focus.angle);
assert(unloaded.contraction.focus.angle[frame] > 95 * radians && unloaded.contraction.focus.angle[frame] < 110 * radians);
assert(focus.angle[frame] > 75 * radians && focus.angle[frame] < unloaded.contraction.focus.angle[frame] - 5 * radians);
assert(Math.abs(focus.speed[frame]) < 0.01 && focus.angle.at(-1) < 16 * radians);
const noDrive = readSession({ ...input, workbench: { ...input.workbench, drive: 0 } });
assert(noDrive.contraction.focus.angle[frame] < 10 * radians);
const loose = fresh();
for (const chain of loose) chain.fibers = [];
const released = recordContraction(session, 960, loose);
const ligamentEffect = difference(focus.angle, released.focus.angle) / radians;
if (example === 'landmarks') assert(ligamentEffect > 0.55 && ligamentEffect < 0.6);
else assert(ligamentEffect > 1);
console.log(`Hold: unloaded ${(unloaded.contraction.focus.angle[frame] / radians).toFixed(2)}°, 32 N ${(focus.angle[frame] / radians).toFixed(2)}°, drive off ${(noDrive.contraction.focus.angle[frame] / radians).toFixed(2)}°`);
console.log(`Removing ligament torque changes flexion by up to ${ligamentEffect.toFixed(3)}°. Peak 960/1920 Hz difference: ${error.toFixed(3)}°`);

const skin = buildSkin(rig, chains), tissue = buildTissue(rig, chains, skin);
const enlarged = fresh();
const upper = enlarged.find(chain => chain.side === focus.side && chain.key === 'bend');
upper.muscles[0].radiusM *= 1.5;
const fitted = buildSkin(rig, enlarged);
assert.deepEqual(fitted.source.indices, skin.source.indices);
const fitChange = difference(fitted.source.positions, skin.source.positions);
assert(fitChange > 0.0001, 'Rest cover must respond to muscle radius');
for (const [vertex, owner] of skin.owners.entries()) {
  const side = rig.parts[owner - 1].side;
  if (side && side !== focus.side) {
    const offset = 3 * vertex;
    for (let axis = offset; axis < offset + 3; axis++) assert(Math.abs(fitted.source.positions[axis] - skin.source.positions[axis]) < 1e-8);
  }
}
console.log(`Rest cover, one biceps radius +50%: ${(fitChange * 1000).toFixed(3)} mm max coordinate shift`);
assert(tissue.bindings.every(binding => binding.anchors.length));
const pose = framesAt(session);
const coupled = tissue.deform(pose, frame).positions.slice();
const baseline = skin.deform(pose).positions.slice();
assert(difference(coupled, baseline) > 0.0005);
const render = anatomyLayers(rig, contraction);
render(mesh => assert.deepEqual(mesh.positions, baseline), pose, frame, 'base');
render(mesh => assert.deepEqual(mesh.positions, coupled), pose, frame, 'skin');
for (const factors of [[0, 1], [1, 0]]) {
  const offset = tissue.solve(frame, ...factors);
  assert.equal(peak(offset), 0);
  assert.deepEqual(skin.deform(pose, offset).positions, baseline);
}
const flexor = focus.muscles[0];
function clamped(excitation) {
  const muscle = fresh().find(item => item.side === focus.side && item.key === 'bend').muscles[0];
  measureMuscle(muscle.path, focus.angle[frame]);
  muscle.lengthM = muscle.path.lengthM - muscle.tendonM;
  for (let step = 0; step < 960; step++) stepMuscle(muscle, excitation, 1 / 960);
  const saved = flexor.length[frame];
  flexor.length[frame] = muscle.lengthM;
  const positions = tissue.deform(pose, frame).positions.slice();
  flexor.length[frame] = saved;
  return positions;
}
const effect = difference(clamped(0.9), clamped(0));
assert(effect > 0.00005);
tissue.deform(framesAt(session, 0), 0);
assert.deepEqual(tissue.deform(pose, frame).positions, coupled);
console.log(`${tissue.sites.length} tissue sites. Fixed-pose flexor excitation 0 → 90%: ${(effect * 1000).toFixed(3)} mm max coordinate shift. Each cut: 0 mm`);

if (process.argv.includes('--sweep')) {
  checkFlexorClearance();
  for (const [heightM, forearm, hand, upper, slackMm] of [[1.4, 0.21, 0.14, 0.26, 0], [2.2, 0.33, 0.22, 0.39, 6]]) {
    const scale = heightM / 1.76;
    const body = { heightM, forearmM: forearm * scale, handM: hand * scale, upperArmM: upper * scale, shoulderWidthM: 0.38 * scale,
      humerus: rig.body.humerus };
    const scene = readSession({ ...input, body, workbench: { ...input.workbench, release: { slackMm, stiffnessNPerMm: 18 } } });
    checkPaths(scene.contraction);
    const delta = checkRate(scene);
    console.log(`${heightM} m, 18 N/mm, peak refinement difference ${delta.toFixed(3)}°`);
    assert(delta < 0.5);
  }
  for (let sample = 0; sample <= 360; sample += 15) {
    const frames = framesAt(session, sample);
    assert.deepEqual(crossingPairs(rig.parts, frames), [], `Bone crossing at frame ${sample}`);
    const bellies = [];
    render((mesh, matrix) => {
      if (mesh.name === 'Belly') bellies.push(inspectSurface(mesh, matrix));
    }, frames, sample, 'muscles');
    assert.equal(bellies.length, 48);
    for (const layer of ['fascia', 'skin']) {
      const outer = inspectSurface(tissue.deform(frames, sample, layer), identity);
      for (const [index, muscle] of bellies.entries()) {
        assert(!surfacesCross(outer, muscle), `${layer} / belly ${index} at frame ${sample}`);
      }
    }
  }
  console.log('25 sampled poses: no bone/bone or muscle belly/outer sheet crossings');
}
