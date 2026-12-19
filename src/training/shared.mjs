import { navigator } from './navigation.mjs';
import { trainedBypass } from './corridor.mjs';
import { defaultTraffic, yieldTo } from './right-of-way.mjs';
import { strideProfiles } from '../motion/muscle-gait.mjs';
import { placedBody, probesOverlap } from '../physics/placed-body.mjs';
import { sharedBall } from '../motion/shared-ball.mjs';

const compare = (a, b) => a.priority - b.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function member(body, world, route, hz) {
  const { id, priority = 0, yaw = 0, x, y = 0, z, gait = 'walk', policy = trainedBypass } = route;
  const brakeM = route.brakeM ?? (gait === 'walk' ? .94 : 1.16);
  if (typeof id !== 'string' || !id || ![priority, yaw, x, y, z].every(Number.isFinite) ||
      !['walk', 'run'].includes(gait)) throw new RangeError('Invalid member');
  const lane = { ...route, hz, y, yaw, gait, brakeM };
  const nav = navigator(body, world, lane, policy);
  const { model } = nav.state;
  const [x0, , z0] = model.com.position;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const origin = [x - fz * x0 - fx * z0, y, z - fz * z0 + fx * x0];
  const placement = placedBody(model, origin, fx, fz, id);
  return { ...nav, id, priority, lane, origin, fx, fz, placement, heldBy: null, arrival: null };
}

function observe(a, tick, time) {
  const { result: r, state, fx, fz } = a;
  const [u, , v] = state.model.com.velocity;
  return Object.freeze({ tick, time, id: a.id, rank: a.rank, heldBy: a.heldBy, x: r.x, y: a.lane.y, z: r.z, fx, fz,
    vx: fz * u + fx * v, vz: fz * v - fx * u, speed: v,
    pace: strideProfiles[state.travel?.gait ?? a.lane.gait].speed, remaining: r.remaining, across: r.across,
    plannedOffset: a.plannedOffset(),
    waiting: !!a.heldBy || (!state.travel && r.time > .6), stopped: r.status === 'stopped' });
}

// Minimum center separation over the whole linear segment of one tick.
function swept(a, b) {
  const dx = a.lastX - b.lastX, dz = a.lastZ - b.lastZ;
  const u = a.result.x - b.result.x - dx, v = a.result.z - b.result.z - dz;
  const speed2 = u * u + v * v;
  const t = speed2 ? Math.min(1, Math.max(0, -(dx * u + dz * v) / speed2)) : 0;
  return Math.hypot(dx + t * u, dz + t * v);
}

// A 30 Hz host and 10 Hz traffic decisions share one integer physics
// clock. Input order is retained for integration. Identity and priority
// determine the order of observations, reports and failure attribution.
export function sharedTrial(body, scene, routes, {
  hz = 240, seconds = 30, decide = yieldTo, traffic = defaultTraffic, ball = scene.ball,
} = {}) {
  if (!Number.isSafeInteger(hz / 30) || hz < 240 || !Number.isFinite(seconds) || seconds <= 0 ||
      seconds > 30 || routes.length < 2 || typeof decide !== 'function' ||
      ![traffic.margin, traffic.headway, traffic.lookahead, traffic.following ?? .65,
        traffic.paceWeight ?? 0, traffic.returnBuffer ?? 0].every(v => Number.isFinite(v) && v >= 0) ||
      traffic.paceWeight > 1 || traffic.returnBuffer > 1) {
    throw new RangeError('Invalid shared trial');
  }
  const { world } = scene;
  const order = routes.map(route => member(body, world, route, hz));
  const actors = order.slice().sort(compare);
  if (new Set(actors.map(a => a.id)).size !== actors.length || actors.some(a => a.lane.y !== actors[0].lane.y)) {
    throw new RangeError('Expected unique ids on one level');
  }
  for (const [rank, a] of actors.entries()) {
    a.rank = rank;
    a.lastX = a.result.x;
    a.lastZ = a.result.z;
  }
  const end = Math.ceil(seconds * hz), events = [];
  const game = ball == null ? null : sharedBall(order, ball);
  const result = { tick: 0, time: 0, status: 'moving', separation: Infinity, failure: null,
    runners: actors.map(a => Object.assign(a.result, { id: a.id })) };
  let snapshot;
  function fail(status, a, other) {
    if (result.status !== 'moving') return;
    result.status = status;
    result.failure = { tick: result.tick, id: a.id, other: other?.id };
  }
  function checkPairs() {
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      for (let j = i + 1; j < actors.length; j++) {
        const b = actors[j], distance = swept(a, b);
        result.separation = Math.min(result.separation, distance);
        if (distance < .7 * body.scale || probesOverlap(a.placement, b.placement)) fail('overlap', a, b);
      }
    }
  }
  function decideAll() {
    snapshot = Object.freeze(actors.map(a => observe(a, result.tick, result.time)));
    const prop = game?.observe();
    for (const a of actors) {
      const self = snapshot[a.rank];
      const peers = Object.freeze(snapshot.filter(p => p !== self));
      const id = self.stopped ? null : decide(self, peers, traffic, prop);
      if (id !== null && !peers.some(p => p.id === id)) throw new RangeError('Invalid yielding decision');
      if (a.heldBy !== id) {
        events.push({ type: id === null ? 'clear' : 'yield', tick: result.tick, id: a.id, peer: id ?? a.heldBy });
        a.heldBy = id;
      }
    }
  }
  function tick() {
    const sense = result.tick % (hz / 10) === 0;
    const host = result.tick % (hz / 30) === 0;
    if (host) scene.tick?.(result.time);
    if (!result.tick) {
      checkPairs();
      for (const a of actors) {
        if (game) {
          const { position: p, radius } = game.field.prop;
          for (const { position: q, radius: r } of a.placement.probes) {
            if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < radius + r - 1e-9) fail('prop overlap', a);
          }
        }
      }
    }
    // A gate may close on an occupied point between dynamics ticks.
    // Report that host tick without issuing a command into the barrier.
    if (host) {
      for (const a of actors) {
        const { x, y, z } = a.result;
        if (world.blocked(x, y, z, .35 * body.scale, 1.8 * body.scale)) fail('blocked', a);
      }
      if (result.status !== 'moving') return;
    }
    if (sense) decideAll();
    for (const a of order) {
      a.lastX = a.result.x;
      a.lastZ = a.result.z;
      a.command(a.heldBy !== null, sense);
    }
    if (game) game.step();
    else for (const a of order) a.state.step();
    result.time = ++result.tick / hz;
    for (const a of order) {
      a.measure();
      a.placement.locate();
    }
    checkPairs();
    let stopped = 0;
    for (const a of actors) {
      const r = a.result;
      if (!Number.isFinite(r.x + r.z + a.state.model.com.position[1])) fail('invalid', a);
      if (r.status === 'stopped') {
        if (Math.hypot(r.across, r.remaining) > .08) fail('missed', a);
        a.arrival ??= result.tick;
        stopped++;
      } else if (r.status !== 'moving') fail(r.status, a);
    }
    if (result.status !== 'moving') return;
    if (stopped === actors.length) result.status = 'stopped';
    else if (result.tick >= end) fail('timeout', actors.find(a => a.result.status !== 'stopped'));
  }
  function advance(ticks = 1) {
    if (!Number.isSafeInteger(ticks) || ticks < 1) throw new RangeError('Expected positive tick count');
    for (let i = 0; i < ticks && result.status === 'moving'; i++) tick();
    return result;
  }
  return { actors, result, events, advance, field: game?.field, touches: game?.touches,
    get snapshot() { return snapshot; } };
}
