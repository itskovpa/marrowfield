import assert from 'node:assert/strict';
import { articulatedTree } from '../src/physics/articulated.mjs';
import { solidSphere } from '../src/physics/sphere.mjs';
import { sphereContacts } from '../src/physics/sphere-contact.mjs';

const near = (a, b, tol = 1e-9) => assert(Math.abs(a - b) < tol, a + ' expected near ' + b);
const square = v => v[0] ** 2 + v[1] ** 2 + v[2] ** 2;

// A floating tree with one spherical link gives a closed-form reference.
// No motors, gravity, joint stops or floor affect the two-body tests.
function pair(position, velocity, mu, spin) {
  const link = { name: 'root', kg: 4, center: [0, 0, 0], pivot: [0, 0, 0], joints: [],
    spread: Array(3).fill(.25 / Math.sqrt(5)) };
  const tree = articulatedTree([link], [{ link, local: [0, 0, 0], radius: .25 }]);
  const prop = solidSphere({ kg: 2, radius: .1, position, velocity, spin });
  return { tree, prop, field: sphereContacts(prop, mu) };
}
function totals({ tree, prop }) {
  const linear = [0, 0, 0], angular = [0, 0, 0];
  let energy = 0;
  for (const [kg, inertia, p, v, w] of [
    [4, .1, tree.com.position, tree.com.velocity, tree.v.subarray(3, 6)],
    [2, .008, prop.position, prop.velocity, prop.spin],
  ]) {
    energy += .5 * (kg * square(v) + inertia * square(w));
    for (let k = 0; k < 3; k++) {
      const i = (k + 1) % 3, j = (k + 2) % 3;
      linear[k] += kg * v[k];
      angular[k] += kg * (p[i] * v[j] - p[j] * v[i]) + inertia * w[k];
    }
  }
  return { linear, angular, energy };
}
function isolated(scene, hz) {
  const { tree, field } = scene, before = totals(scene);
  const initial = tree.com.velocity.slice();
  tree.prepare(0);
  tree.advance(1 / hz, 0, -10, 24, field);
  const after = totals(scene);
  for (let k = 0; k < 3; k++) {
    near(before.linear[k], after.linear[k]);
    near(before.angular[k], after.angular[k]);
    near(4 * (tree.com.velocity[k] - initial[k]), -field.fromBody[k]);
    near(field.fromFloor[k], 0);
  }
  assert(after.energy <= before.energy + 1e-9);
  return before.energy - after.energy;
}

function collision(hz, mu, sideways, vertical) {
  const pairState = pair([.35, 0, 0], [-3, sideways, vertical], mu);
  const { tree, prop, field } = pairState;
  const lost = isolated(pairState, hz);
  // 3 m/s closing, reduced mass 4/3 kg. Tangential response also
  // includes the two inverse moments of inertia at the contact point.
  const normal = 4, speed = Math.hypot(sideways, vertical);
  const inverse = 1 / 4 + 1 / 2 + .25 ** 2 / .1 + .1 ** 2 / .008;
  const tangent = Math.min(mu * normal, speed / inverse);
  near(lost, 6 + speed * tangent - .5 * inverse * tangent ** 2);
  near(field.fromBody[0], normal);
  near(tree.v[0], -1);
  near(prop.velocity[0], -1);
  for (const [k, value] of [[1, sideways], [2, vertical]]) {
    const j = speed ? -value * tangent / speed : 0;
    near(field.fromBody[k], j);
    const sign = k === 1 ? -1 : 1;
    near(prop.spin[3 - k], sign * .1 * j / .008);
    near(tree.v[6 - k], sign * .25 * j / .1);
  }
  isolated(pairState, hz);
  near(Math.hypot(...field.fromBody), 0);
}

// Compare the contact decision to the distance from the origin to
// the free relative center path. Spin cannot affect this distance.
function sweptPairs(hz) {
  let seed = 104209, hits = 0;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const vector = scale => Array.from({ length: 3 }, () => scale * (2 * random() - 1));
  for (let i = 0; i < 5000; i++) {
    const n = vector(1), scale = (.35 + .04 * random()) / Math.hypot(...n);
    const p = n.map(x => x * scale), v = vector(13), spin = vector(50), mu = i % 2 ? 1.3 * random() : 0;
    const scene = pair(p, v, mu, spin), { tree, prop, field } = scene;
    tree.v.set(vector(3));
    const w = vector(20);
    tree.v.set(w, 3);
    tree.locate();
    const u = v.map((x, k) => x - tree.com.velocity[k]);
    const closest = -p.reduce((sum, x, k) => sum + x * u[k], 0) / square(u);
    const t = Math.max(0, Math.min(1 / hz, closest));
    const hit = Math.hypot(...p.map((x, k) => x + t * u[k])) < .35;
    isolated(scene, hz);
    assert.equal(Math.hypot(...field.fromBody) > 1e-8, hit, hz + ' Hz, sweep ' + i);
    assert(Math.hypot(...prop.position.map((x, k) => x - tree.com.position[k])) >= .35 - 1e-9);
    if (hit) hits++;
    if (!mu) for (let k = 0; k < 3; k++) {
      near(tree.v[k + 3], w[k]);
      near(prop.spin[k], spin[k]);
    }
    for (const { impulse, normal, normalImpulse } of field.contacts) {
      const tangent = impulse.map((x, k) => x - normalImpulse * normal[k]);
      assert(normalImpulse >= 0 && Math.hypot(...tangent) <= mu * normalImpulse + 1e-9);
    }
  }
  assert(hits > 0 && hits < 5000);
  console.log(hz, 'Hz sweeping spinning pairs,', hits, 'hits and', 5000 - hits, 'misses');
}

function rolling(hz, grip) {
  const { tree, prop, field } = pair([2, .1, 0], [3, 0, 0], .6);
  // Keep the link far above the support plane.
  tree.q[1] = 10;
  tree.locate();
  for (let i = 0; i < hz / 2; i++) {
    tree.prepare(9.81);
    tree.advance(1 / hz, grip, 0, 24, field);
    const [x, y, z] = field.fromFloor;
    near(y, prop.kg * 9.81 / hz);
    assert(Math.hypot(x, z) <= grip * y + 1e-10);
    near(prop.position[1], .1);
    near(Math.hypot(...field.fromBody), 0);
  }
  // With I = 2/5 m r² the rolling speed is 5/7 of the initial slide.
  near(prop.velocity[0], grip ? 15 / 7 : 3);
  near(prop.spin[2], grip ? -150 / 7 : 0);
  field.reset();
  near(prop.velocity[0], 3);
  near(prop.rotation[0], 1);
  near(Math.hypot(...prop.spin), 0);
  near(Math.hypot(...field.fromFloor), 0);
}

// Equal 4 kg links converge at 1 m/s on a stationary ball. The common
// post-impact velocity is zero and each surface has to deliver 4 N s.
function squeeze(hz) {
  const { tree: left, field, prop } = pair([.35, 0, 0], [0, 0, 0], 0);
  const { tree: right } = pair([.35, 0, 0], [0, 0, 0], 0);
  right.q[0] = .7;
  left.v[0] = 1;
  right.v[0] = -1;
  for (const tree of [left, right]) {
    tree.locate();
    tree.prepare(0);
    tree.freeStep(1 / hz);
  }
  field.begin([left.contactBody, right.contactBody], 1 / hz, 0, -10, 0);
  for (let i = 0; i < 24; i++) field.solve();
  field.finish();
  assert.equal(field.contacts.length, 2);
  for (const c of field.contacts) near(c.normalImpulse, 4, 1e-7);
  near(prop.velocity[0], 0, 1e-7);
  for (const tree of [left, right]) {
    tree.finishStep(1 / hz);
    near(tree.com.velocity[0], 0, 1e-7);
  }
}

for (const hz of [240, 480]) {
  squeeze(hz);
  collision(hz, .5, 0, 0);
  for (const mu of [0, .1, .6]) collision(hz, mu, 1.2, -1.6);
  // The straight path passes 0.1 mm outside tangency halfway through
  // a tick. The initial tangent plane alone would predict a collision.
  for (const scene of [pair([.3501, -.01, 0], [0, .02 * hz, 0], .5),
    pair([.35, 0, 0], [1, 2, 0], .5), pair([.3499, 0, 0], [1, 0, 0], .5)]) {
    near(isolated(scene, hz), 0);
    near(Math.hypot(...scene.field.fromBody), 0);
  }
  const moving = pair([.35, 0, 0], [-3, 0, 0], .4, [0, 0, 10]);
  isolated(moving, hz);
  assert(moving.field.fromBody[1] > 0 && moving.prop.spin[2] < 10);
  const compressed = pair([.349, 0, 0], [-.02, 0, 0], .4);
  assert(isolated(compressed, hz) > 0);
  const separating = compressed.prop.velocity[0] - compressed.tree.v[0];
  assert(separating > 0 && separating < .02);
  isolated(compressed, hz);
  near(Math.hypot(...compressed.field.fromBody), 0);
  rolling(hz, .5);
  rolling(hz, 0);
  sweptPairs(hz);
}
assert.throws(() => solidSphere({ kg: 0, radius: .1, position: [1, 2, 3] }), RangeError);
assert.throws(() => pair([Infinity, 0, 0], [0, 0, 0], .2), RangeError);
assert.throws(() => pair([1, 0, 0], [0, 0, 0], -1), RangeError);
const { field } = pair([1, 0, 0], [0, 0, 0], .3);
for (const value of [-1, NaN, Infinity]) assert.throws(() => { field.friction = value; }, RangeError);
near(field.friction, .3);
field.friction = 0;
field.reset();
near(field.friction, .3);
console.log('Two spheres at 240/480 Hz. 4 N·s direct, 6 J dissipated, spin, slip, grazing miss and rolling passed.');
