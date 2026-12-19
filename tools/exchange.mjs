import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { exchange } from '../src/training/exchange.mjs';
import { sharedTrial } from '../src/training/shared.mjs';
import { yieldTo } from '../src/training/right-of-way.mjs';

const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);
const near = (x, y, tol = 1e-8) => assert(Math.abs(x - y) < tol, x + ' expected near ' + y);
const start = (scene, options) => sharedTrial(body, scene, scene.routes, options);
function addWorld(a, sum, v, scale = 1) {
  sum[0] += scale * (a.fz * v[0] + a.fx * v[2]);
  sum[1] += scale * v[1];
  sum[2] += scale * (a.fz * v[2] - a.fx * v[0]);
}

function rally(hz, yaw, reverse = false, secondary = false) {
  const x = 3, y = 2, z = -4;
  const scene = exchange({ x, y, z, yaw, ...(secondary ? { offset: .075, spacing: 6 } : {}) });
  if (reverse) scene.routes.reverse();
  let snapshot;
  const t = start(scene, { hz, decide(self, peers, policy, prop) {
    if (self.rank === 0) snapshot = prop;
    else if (!peers[0].stopped) assert.equal(snapshot, prop);
    assert(Object.isFrozen(prop) && Object.isFrozen(prop.position) && Object.isFrozen(prop.velocity));
    return yieldTo(self, peers, policy);
  } });
  const { field, actors, result: r } = t, ball = field.prop;
  const expected = new Map(actors.map(a => [a.id, [0, 0, 0]]));
  const momentum = [0, 0, 0];
  const forward = v => Math.sin(yaw) * v[0] + Math.cos(yaw) * v[2];
  let maxOverlap = 0, peak = 0, low = 0;
  while (r.status === 'moving') {
    const v = ball.velocity.slice(), p = ball.position.slice();
    t.advance();
    for (let k = 0; k < 3; k++) {
      near(ball.kg * (ball.velocity[k] - v[k]), field.fromBody[k] + field.fromFloor[k] -
        (k === 1 ? 9.81 * ball.kg / hz : 0));
      near((ball.position[k] - p[k]) * hz, ball.velocity[k]);
    }
    peak = Math.max(peak, forward(ball.velocity));
    low = Math.min(low, forward(ball.velocity));
    for (const c of field.contacts) {
      const expectedBody = expected.get(c.probe.id);
      for (let k = 0; k < 3; k++) expectedBody[k] -= c.impulse[k];
      const tangent = c.impulse.map((j, k) => j - c.normal[k] * c.normalImpulse);
      assert(c.normalImpulse >= 0 && Math.hypot(...tangent) <= c.normalImpulse * c.friction + 1e-9);
    }
    for (const a of actors) {
      const { model } = a.state, sum = expected.get(a.id);
      sum[1] -= model.com.kg * 9.81 / hz;
      for (const p of model.probes) addWorld(a, sum, p.impulse);
      momentum.fill(0);
      for (const link of model.links) addWorld(a, momentum, link.site.velocity, link.kg);
      for (let k = 0; k < 3; k++) near(momentum[k], sum[k], 1e-7);
      for (const q of a.placement.probes) {
        const d = Math.hypot(ball.position[0] - q.position[0], ball.position[1] - q.position[1],
          ball.position[2] - q.position[2]);
        maxOverlap = Math.max(maxOverlap, ball.radius + q.radius - d);
      }
    }
  }
  assert.equal(r.status, 'stopped');
  assert.deepEqual([...new Set(t.touches.map(p => p.id))], ['out', 'back']);
  assert(t.touches.every(p => p.start <= p.end));
  if (secondary) assert(t.touches.some(p => p.id === 'back' && p.link.endsWith(':shin')));
  else assert.deepEqual(t.touches.map(p => p.link), ['left:foot', 'left:foot']);
  assert(peak > 1 && low < -1);
  assert(maxOverlap < .001, 'Overlap ' + maxOverlap);
  const position = ball.position.slice();
  position[0] -= x;
  position[2] -= z;
  return { r, touches: t.touches, position, velocity: ball.velocity, spin: ball.spin, maxOverlap,
    range: forward(position), pose: actors.map(a => [a.state.model.q, a.state.model.v]) };
}

for (const hz of [240, 480]) {
  const straight = rally(hz, 0), turned = rally(hz, .71);
  const trapped = rally(hz, 0, false, true);
  assert(trapped.range < 1);
  assert.deepEqual(rally(hz, .71, true), turned);
  near(straight.range, turned.range, 1e-6);
  assert(straight.range < 1);
  const scene = exchange();
  scene.ball.position = [9, 3, 5];
  scene.ball.velocity = [1, .2, -.8];
  const t = start(scene, { hz });
  const n = hz / 2;
  t.advance(n);
  assert.equal(t.touches.length, 0);
  near(t.field.prop.position[0], 9.5);
  near(t.field.prop.position[1], 3.1 - 9.81 * n * (n + 1) / (2 * hz * hz));
  near(t.field.prop.position[2], 4.6);
  const alone = start(scene, { hz, ball: null });
  alone.advance(n);
  for (const a of t.actors) {
    const b = alone.actors[a.rank];
    assert.deepEqual(a.state.model.q, b.state.model.q);
    assert.deepEqual(a.state.model.v, b.state.model.v);
  }
  t.actors[0].state.gravity = 1;
  assert.throws(() => t.advance(), RangeError);
  console.log(hz, 'Hz, foot contacts', straight.touches.map(p => p.id + '@' + (p.start / hz).toFixed(3)),
    'return to', straight.range.toFixed(3), 'm, maximum overlap', (1000 * straight.maxOverlap).toFixed(3),
    'mm, secondary contacts', trapped.touches.length, 'total, overlap', (1000 * trapped.maxOverlap).toFixed(3), 'mm');
}

const bad = exchange();
bad.ball.position[1] = 0;
assert.throws(() => start(bad), RangeError);
bad.ball.position = [.07, .12, .13];
const invalid = start(bad).advance();
assert.equal(invalid.status, 'prop overlap');
assert.equal(invalid.tick, 0);
