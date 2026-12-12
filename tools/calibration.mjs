import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readSession, radians } from '../examples/arm.mjs';
import { rotate, transform } from '../src/geometry/frame.mjs';
import { hingeFiber, measurePath } from '../src/physics/fiber.mjs';
import { stepMuscle } from '../src/physics/muscle.mjs';

if (!process.argv[2]) throw new Error('Usage: node tools/calibration.mjs <path to anatomy.json from tools/opensim.py>');
const { arm26, gait2392 } = JSON.parse(await readFile(process.argv[2], 'utf8'));
const recipe = JSON.parse(await readFile(new URL('../examples/muscle.json', import.meta.url), 'utf8'));
const { contraction, rig } = readSession(recipe);
const elbows = contraction.chains.filter(chain => chain.key === 'bend');
assert.deepEqual(elbows.map(chain => chain.side).sort(), ['left', 'right']);
const groups = { Biceps: ['BIClong', 'BICshort'], Brachialis: ['BRA'], Triceps: ['TRIlong', 'TRIlat', 'TRImed'] };
assert.deepEqual(Object.values(groups).flat().sort(), Object.keys(arm26.muscles).sort());
for (const [name, heads] of Object.entries(groups)) {
  const sources = heads.map(head => arm26.muscles[head]);
  const projectedN = sources.reduce((sum, head) => sum + head.maxIsometricN * Math.cos(head.pennationRad), 0);
  for (const chain of elbows) {
    const unit = chain.muscles.find(item => item.name === name);
    assert(Math.abs(unit.maxN / rig.body.scale ** 2 - projectedN) < 0.005, `${name} force`);
    for (const source of sources) {
      assert.equal(unit.activationS, source.activationS);
      assert.equal(unit.deactivationS, source.deactivationS);
    }
    const probe = { ...unit, activation: 0 };
    stepMuscle(probe, 1, unit.activationS);
    assert(Math.abs(probe.activation - (1 - 1 / Math.E)) < 1e-14);
    stepMuscle(probe, 0, unit.deactivationS);
    assert(Math.abs(probe.activation - (1 - 1 / Math.E) / Math.E) < 1e-14);
  }
  console.log(`${name}: ${heads.join(' + ')} projected at optimum = ${projectedN.toFixed(2)} N`);
}

const elbow = arm26.joints.r_elbow;
const [flexion, ...otherAxes] = elbow.axes;
assert.deepEqual(flexion.coordinates, ['r_elbow_flex']);
assert.deepEqual(flexion.function, { type: 'LinearFunction', coefficients: [1, 0] });
assert(otherAxes.every(item => item.function.type === 'Constant' && item.function.value === 0));
for (const frame of [elbow.parent, elbow.child]) assert.deepEqual(frame.orientationRad, [0, 0, 0]);
const biceps = arm26.muscles.BICshort;
assert.equal(biceps.wraps.length, 0);
assert(biceps.points.slice(0, -1).every(point => point.body !== elbow.child.body && point.type === 'PathPoint'));
const [guide, tip] = biceps.points.slice(-2);
assert.equal(guide.body, elbow.parent.body);
assert.equal(tip.body, elbow.child.body);
const relative = (point, frame) => point.locationM.map((value, index) => value - frame.translationM[index]);
const fixed = relative(guide, elbow.parent), moving = relative(tip, elbow.child);
const hinge = { axis: flexion.axis, pivot: [0, 0, 0] };
const reference = hingeFiber(hinge, fixed, moving, 1, 0, 0);
const native = contraction.focus.muscles.find(unit => unit.name === 'Biceps').path;
function span(angle) {
  const end = transform(rotate(hinge.axis, angle), moving);
  return Math.hypot(...end.map((value, index) => value - fixed[index]));
}

const errorsMm = [];
for (let degree = 10; degree <= 120; degree++) {
  const angle = degree * radians;
  for (const path of [reference, native]) measurePath(path, Math.cos(angle), Math.sin(angle));
  for (const step of [1e-4, 1e-5]) {
    const lever = (span(angle - step) - span(angle + step)) / (2 * step);
    assert(lever > 0 && Math.abs(lever - reference.momentArmM) < 1e-8, `Arm26 derivative at ${degree}°`);
  }
  errorsMm.push(1000 * Math.abs(reference.momentArmM - native.momentArmM));
}
const mean = errorsMm.reduce((sum, value) => sum + value, 0) / errorsMm.length;
console.log(`Biceps vs Arm26 short head, 10–120°: ${mean.toFixed(2)} mm mean absolute lever difference, ${Math.max(...errorsMm).toFixed(2)} mm max`);

for (const side of ['r', 'l']) {
  const units = contraction.chains.filter(chain => chain.side === (side === 'l' ? 'left' : 'right'))
    .flatMap(chain => chain.muscles).filter(unit => unit.path.spans);
  assert.equal(new Set(units.map(unit => unit.source)).size, 15);
  for (const unit of units) {
    const source = gait2392.muscles[`${unit.source}_${side}`];
    const projectedN = source.maxIsometricN * Math.cos(source.pennationRad);
    assert(Math.abs(unit.maxN / rig.body.scale ** 2 - projectedN) < 0.005, unit.name);
    assert(Math.abs(unit.restM / unit.tendonM - source.optimalFiberM / source.tendonSlackM) < 1e-10, unit.name);
    assert.equal(unit.activationS, source.activationS);
    assert.equal(unit.deactivationS, source.deactivationS);
  }
  const knee = gait2392.joints[`knee_${side}`];
  const coordinate = `/jointset/knee_${side}/knee_angle_${side}`;
  const insertion = gait2392.muscles[`rect_fem_${side}`].points.at(-1);
  assert.equal(insertion.body, knee.child.body);
  assert.equal(insertion.type, 'MovingPathPoint');
  assert.equal(knee.axes.filter(axis => axis.function.type === 'SimmSpline').length, 2);
  for (const axis of ['x', 'y', 'z']) {
    const curve = insertion.locationFunctions[axis];
    assert.equal(curve.coordinate, coordinate);
    assert.equal(curve.function.type, 'SimmSpline');
    assert.equal(curve.function.inputs.length, curve.function.outputs.length);
  }
  const conditional = gait2392.muscles[`semimem_${side}`].points[1];
  assert.equal(conditional.type, 'ConditionalPathPoint');
  assert.equal(conditional.coordinate, coordinate);
  assert(conditional.rangeRad[0] < 0 && conditional.rangeRad[1] > 0);
}
console.log('Gait2392: 30 projected capacities, fiber/tendon ratios and time constants verified; knee splines and conditions retained offline');
