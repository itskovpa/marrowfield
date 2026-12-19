import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { muscleBalance } from '../src/motion/muscle-balance.mjs';
import { stance } from '../src/motion/stance.mjs';
import { treeMomentum, segmentMotion } from '../src/physics/segments.mjs';

const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);
const rig = buildRig(body);
const near = (a, b, tol = 1e-8) => assert(Math.abs(a - b) < tol, a + ' expected near ' + b);
const run = (s, seconds) => { for (let i = 0; i < Math.round(seconds / s.dt); i++) s.step(); };
const knee = s => s.muscles.pairs.find(p => p.joint.name === 'left:shin/pitch');
const stand = muscleBalance(body);
const { model: m, muscles, dt } = stand;
assert.equal(m.links.length, 15);
assert.equal(m.joints.length, 32);
assert.equal(muscles.pairs.length, m.joints.length);
const home = m.com.position.slice();
run(stand, 20);
assert(!stand.fallen);
home.forEach((value, i) => near(m.com.position[i], value, .001));
for (const side of [0, 1]) {
  const load = m.probes.filter(p => p.side === side).reduce((sum, p) => sum + p.impulse[1] / dt, 0);
  near(load, m.com.kg * 9.81 / 2, .5);
}
assert(knee(stand).torque < -5);
for (const pair of muscles.pairs) {
  const [a, b] = pair.units;
  assert(a.arm > 0 && b.arm < 0 && a.tensionN >= 0 && b.tensionN >= 0);
  near(pair.torque, a.arm * a.tensionN + b.arm * b.tensionN);
}

// An internal contraction can neither support the base nor propel it in flight.
stand.reset();
m.prepare(9.81);
const demand = m.q.slice().fill(42);
muscles.drive(demand, 1, dt);
assert.deepEqual(m.force.slice(0, 6), m.free.slice(0, 6));
for (const pair of muscles.pairs) {
  near(m.force[pair.joint.index] - m.free[pair.joint.index], pair.torque);
  assert(pair.units[0].activation > 0 && pair.units[0].activation < 1);
}
m.advance(dt, .85, -3);
near(m.com.velocity[1], -9.81 * dt);
assert(m.probes.every(p => !p.impulse[1]));
m.reset();
const hand = m.byName['left:hand'].site;
const [dx, dy, dz] = hand.position.map((p, k) => p - m.com.position[k]);
m.push(m.byName['left:hand'].site, [1, 0, 2]);
const measured = treeMomentum(m);
measured.sample();
[2 * dy, dz - 2 * dx, -dy].forEach((value, i) => near(measured.angular[i], value));
near(m.com.velocity[0] * m.com.kg, 1);
near(m.com.velocity[2] * m.com.kg, 2);
assert(Math.abs(m.v[m.byName['left:hand'].joints[0].index]) > .1);

// Internal torques and rapid rotations cannot displace the ballistic
// center. Reconstruct it from individual links, independently of com.
const origin = m.com.position.slice();
for (let tick = 1; tick <= 120; tick++) {
  m.prepare(9.81);
  muscles.drive(demand, 1, dt);
  m.advance(dt, .85, -5);
  const expected = [tick * dt / m.com.kg, -9.81 * tick * (tick + 1) * dt * dt / 2, 2 * tick * dt / m.com.kg];
  for (let k = 0; k < 3; k++) {
    const center = m.links.reduce((sum, link) => sum + link.kg * link.site.position[k], 0) / m.com.kg;
    near(center - origin[k], expected[k], 1e-10);
  }
}
const sampleGeometry = () => [
  ...m.links.flatMap(link => [...link.frame, ...link.site.position, ...link.site.velocity]),
  ...m.joints.flatMap(joint => [...joint.origin]),
  ...m.probes.flatMap(p => [...p.position, ...p.velocity]),
];
const integrated = sampleGeometry();
m.locate();
sampleGeometry().forEach((value, i) => near(value, integrated[i], 1e-10));

function challenge(hz, x, z, drop = false) {
  const s = muscleBalance(body, hz), { model } = s;
  run(s, .5);
  s.push('chest', x, z);
  let excursion = 0, palm = false, head = false;
  for (let i = 0; i < 2.5 * hz; i++) {
    s.step();
    const [a, , b] = model.com.position;
    excursion = Math.max(excursion, Math.hypot(a - home[0], b - home[2]));
    for (const p of model.probes) {
      const [fx, normal, fz] = p.impulse;
      assert(normal >= 0 && Math.hypot(fx, fz) <= s.friction * normal + 1e-8);
      if (normal > .01 && p.link.name.endsWith(':hand')) palm = true;
      if (normal > .01 && p.link.name === 'head') head = true;
    }
  }
  assert.equal(s.fallen, drop);
  assert(model.q.every(Number.isFinite));
  if (drop) {
    assert(palm && !head && s.bracing);
    assert(model.com.position[1] < .4);
  } else {
    assert(excursion > .004 && excursion < .05);
    assert(Math.hypot(...model.com.velocity) < .005);
    near(model.com.position[1], home[1], .004);
  }
  return excursion;
}
near(challenge(240, 8, 0), challenge(240, -8, 0), .001);
const forward = challenge(240, 0, 15);
near(forward, challenge(480, 0, 15), .001);
for (const hz of [240, 480]) challenge(hz, 0, 45, true);

const ice = muscleBalance(body);
ice.friction = 0;
run(ice, .5);
ice.push('chest', 0, 10);
run(ice, 2);
assert(ice.model.probes.every(p => !p.impulse[0] && !p.impulse[2]));
near(ice.model.com.velocity[2] * ice.model.com.kg, 10);
const slide = muscleBalance(body);
slide.friction = 0;
run(slide, .5);
slide.push('left:hand', 0, 45);
run(slide, 2.5);
near(slide.model.com.velocity[0] * slide.model.com.kg, 0);
near(slide.model.com.velocity[2] * slide.model.com.kg, 45);
for (const k of [0, 2]) {
  const total = slide.model.links.reduce((sum, link) => sum + link.kg * link.site.velocity[k], 0);
  near(total, k ? 45 : 0);
}
for (const cut of [false, true]) {
  const s = muscleBalance(body);
  run(s, .5);
  const quad = knee(s).units[1], initial = quad.activation;
  if (cut) s.disabled = knee(s).joint.name;
  else s.strength = 0;
  s.step();
  assert(quad.excitation === 0 && quad.activation < initial && quad.activation > 0);
  run(s, 2);
  assert(s.fallen && s.model.com.position[1] < .4);
}

const lab = stance(rig);
run(lab, .2);
const wrist = lab.model.byName['left:hand'].joints[0];
lab.goal = { joint: wrist, angle: .5 };
lab.step();
assert(lab.model.q[wrist.index] < .1);
run(lab, .8);
assert(lab.model.q[wrist.index] > .3);
lab.reset();
lab.crouch = true;
run(lab, 1.6);
assert(knee(lab).torque < -40 && lab.mass.y < home[1] - .07);
lab.crouch = false;
run(lab, 2);
near(lab.mass.y, home[1], .002);
lab.control.disturb('left:humerus', 'move', .8, .6);
run(lab, .5);
assert(lab.model.q[lab.model.byName['left:humerus'].joints[0].index] > .6);
const rendered = segmentMotion(body, lab.model.com.kg);
rendered.sample(lab.segmentFrames);
for (const part of rendered.parts) {
  part.position.forEach((v, i) => near(v, lab.model.byName[part.name].site.position[i]));
}
function replay() {
  lab.reset();
  lab.control.randomize(357);
  run(lab, 3);
  assert(lab.control.last);
  return lab.model.q.slice();
}
assert.deepEqual(replay(), replay());
console.log('32 axes, 64 muscle groups, 20 s stance. Forward excursion ' + (forward * 1000).toFixed(1) +
  ' mm at 15 N·s. Braced fall at 45 N·s. Ice momentum ' + (ice.model.com.velocity[2] * ice.model.com.kg).toFixed(3) + ' N·s.');
