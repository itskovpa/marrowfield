import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { junction } from '../src/training/junction.mjs';
import { sharedTrial } from '../src/training/shared.mjs';
import { yieldTo } from '../src/training/right-of-way.mjs';

const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);
const start = (scene, options) => sharedTrial(body, scene, scene.routes, options);
const actions = a => a.actions.map(event => event.type);
const complete = trial => {
  const r = trial.advance(30 * 480);
  assert.equal(r.status, 'stopped', JSON.stringify(r));
  assert(r.separation > .8);
  for (const a of trial.actors) {
    assert(a.arrival <= r.tick && Math.abs(a.state.time - r.time) < 1e-9);
    assert(Math.hypot(a.result.across, a.result.remaining) < .08);
    assert(Math.hypot(...a.state.model.com.velocity) < .02);
  }
  return r;
};

function ordered(hz, reverse) {
  const scene = junction({ third: true });
  const { tick } = scene;
  let frames = 0, calls = 0;
  scene.tick = time => {
    assert.equal(time, frames++ / 30);
    tick(time);
  };
  if (reverse) scene.routes.reverse();
  const t = start(scene, { hz, decide(self, peers, policy) {
    assert(Object.isFrozen(self) && Object.isFrozen(peers));
    assert.equal(self.tick % (hz / 10), 0);
    assert.equal(self.time, self.tick / hz);
    assert(peers.every(p => Object.isFrozen(p) && p.tick === self.tick && p.id !== self.id));
    if (self.tick === 0) assert(!peers.some(p => p.heldBy));
    calls++;
    return yieldTo(self, peers, policy);
  } });
  const impulse = t.actors.map(() => [0, 0]);
  let i = 0, still = 0;
  while (t.result.status === 'moving') {
    t.advance(reverse ? [17, 64, 1, 23][i++ % 4] : 1);
    if (reverse) continue;
    for (const a of t.actors) {
      const { state, result: r, fx, fz } = a, { com, probes } = state.model;
      const [x, , z] = com.velocity, sum = impulse[a.rank];
      // Center displacement must come from post-impulse velocity, even
      // when a new gait is created or an earlier finisher keeps balancing.
      assert(Math.abs((r.x - a.lastX) * hz - fz * x - fx * z) < 1e-9);
      assert(Math.abs((r.z - a.lastZ) * hz - fz * z + fx * x) < 1e-9);
      for (const p of probes) {
        sum[0] += p.impulse[0];
        sum[1] += p.impulse[2];
      }
      assert(Math.hypot(sum[0] - x * com.kg, sum[1] - z * com.kg) < 1e-7);
      if (a.id === 'east' && a.heldBy && !state.travel?.active && Math.hypot(...com.velocity) < .02) still++;
    }
  }
  const r = complete(t);
  assert.equal(frames, Math.ceil(r.tick / (hz / 30)));
  assert.equal(calls, t.actors.reduce((n, a) => n + Math.ceil(a.arrival / (hz / 10)), 0));
  assert(t.actors[0].arrival < r.tick);
  assert(reverse || still > hz);
  assert.deepEqual(t.events.map(e => e.type), ['yield', 'yield', 'clear', 'clear']);
  for (const a of t.actors.slice(1)) {
    assert.deepEqual(actions(a), ['wait', 'resume']);
    const [wait, resume] = a.actions;
    assert(wait.progress > 2 && resume.progress > wait.progress + .5);
  }
  return { r, events: t.events, actors: t.actors.map(a => ({
    arrival: a.arrival, actions: a.actions, q: a.state.model.q, v: a.state.model.v, rotation: a.state.model.rotation,
  })) };
}

for (const hz of [240, 480]) {
  const first = ordered(hz, false);
  assert.deepEqual(ordered(hz, true), first);

  const run = start(junction({ gait: 'run', east: 4, north: 4 }), { hz });
  complete(run);
  assert.deepEqual(actions(run.actors[1]), ['wait', 'resume']);
  const detour = start(junction({ north: 7, gate: 'detour' }), { hz });
  complete(detour);
  assert(actions(detour.actors[0]).includes('bypass'));
  assert.deepEqual(detour.events.map(e => e.type), ['yield', 'clear']);

  const gate = start(junction({ gate: 'temporary' }), { hz });
  const north = gate.actors[0];
  gate.advance(8 * hz);
  assert(!north.state.travel && north.result.progress > 1 && north.result.progress < 2);
  assert(gate.actors[1].result.progress > 4);
  complete(gate);
  assert.deepEqual(actions(north), ['wait', 'resume']);
  assert(Math.abs(north.actions[1].time - 9) < 1e-9);

  const sealed = start(junction({ gate: 'sealed' }), { hz, seconds: 15 });
  sealed.advance(20 * hz);
  assert.equal(sealed.result.status, 'timeout');
  assert.equal(sealed.result.failure.id, 'north');
  assert.equal(sealed.result.tick, 15 * hz);
  assert(!sealed.actors[0].state.travel && sealed.actors[1].arrival);

  const blind = start(junction(), { hz, decide: () => null });
  const hit = blind.advance(30 * hz);
  assert.equal(hit.status, 'overlap');
  assert(hit.time > 5 && hit.separation < .7 * body.scale);
  assert.equal(blind.advance().tick, hit.failure.tick);

  const ice = start(junction(), { hz });
  ice.actors[0].state.friction = 0;
  assert.equal(ice.advance(15 * hz).status, 'fell');
  assert(Math.abs(ice.actors[0].result.progress) < 1e-8);

  const late = start(junction({ gate: 'sealed', changeAt: 5.5 }), { hz });
  late.advance(5.5 * hz);
  const location = late.actors[0].result.z;
  assert.equal(late.advance().status, 'blocked');
  assert.equal(late.result.tick, 5.5 * hz);
  assert.equal(late.actors[0].result.z, location);
  assert.equal(late.events.length, 0);

  const floor = junction();
  floor.world.height = () => -.12;
  const unsupported = start(floor, { hz }).advance(hz);
  assert.equal(unsupported.status, 'uneven');
  assert.equal(unsupported.tick, 1);
  const short = junction();
  short.routes[0].brakeM = .05;
  const overshoot = start(short, { hz }).advance(30 * hz);
  assert.equal(overshoot.status, 'missed');
  assert(overshoot.runners[0].remaining < -.08);

  const mixed = start(junction({ north: 4, east: 5.25, crossGait: 'run' }), { hz });
  complete(mixed);
  assert.deepEqual(mixed.events.map(e => e.type), ['yield', 'clear']);
  console.log('Mixed crossing,', mixed.events[0].id, 'yielded, finish', mixed.result.time.toFixed(3), 's');
  console.log(hz, 'Hz, three finished in', first.r.time.toFixed(3), 's, closest', first.r.separation.toFixed(3),
    'm, blind overlap at', hit.time.toFixed(3), 's');
}

const bad = junction();
assert.throws(() => start(bad, { hz: 250 }), RangeError);
assert.throws(() => start(bad).advance(.5), RangeError);
assert.throws(() => start(bad, { decide: () => 'ghost' }).advance(), RangeError);
bad.routes[1].id = 'north';
assert.throws(() => start(bad), RangeError);
bad.routes[1] = { ...bad.routes[0], id: 'alpha' };
const overlap = start(bad).advance();
assert.equal(overlap.status, 'overlap');
assert.deepEqual(overlap.failure, { id: 'alpha', other: 'north', tick: 0 });
const wall = junction({ north: 2, changeAt: 0, gate: 'sealed' });
assert.equal(start(wall).advance().status, 'blocked');

if (process.argv.includes('--sweep')) {
  for (const gait of ['walk', 'run']) for (const hz of [240, 480]) {
    let count = 0, min = Infinity;
    for (let i = 0; i < 16; i++) {
      const d = 3 + .25 * i;
      for (const angle of i % 2 ? [Math.PI / 2] : [1, Math.PI / 2, 2.1]) {
        const scene = junction({ gait, angle, north: d, east: d });
        min = Math.min(min, complete(start(scene, { hz })).separation);
        count++;
      }
    }
    console.log(gait, hz, count, 'junctions, closest', min.toFixed(3), 'm');
  }
}
