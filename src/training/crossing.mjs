import { courseRunner } from './course.mjs';

// Signed distances to the intersection of two unit headings in XZ.
export function intersection(dx, dz, x, z, a, b) {
  const det = x * b - z * a;
  if (Math.abs(det) < 1e-8) return;
  return { ours: (dx * b - dz * a) / det, theirs: (dx * z - dz * x) / det };
}

// Earlier lanes have priority. Parallel routes can still fail clearance.
function conflicts(lanes, i) {
  const lane = lanes[i], x = Math.sin(lane.yaw ?? 0), z = Math.cos(lane.yaw ?? 0);
  const waits = [];
  for (let leader = 0; leader < i; leader++) {
    const other = lanes[leader], a = Math.sin(other.yaw ?? 0), b = Math.cos(other.yaw ?? 0);
    const crossing = intersection(other.x - lane.x, other.z - lane.z, x, z, a, b);
    if (!crossing) continue;
    const { ours, theirs } = crossing;
    if (theirs > 0 && theirs < other.distance && ours > 0 && ours < lane.distance) {
      waits.push({ leader, theirs, ours });
    }
  }
  return waits;
}

// A priority crossing for straight routes on one level.
// Commands read the same snapshot. Waiting still costs time and balance.
export function crossingTrial(body, world, lanes, gapM, hz = 240) {
  if (!Number.isFinite(gapM) || gapM < 0 || lanes.length < 2) throw new RangeError('Invalid crossing');
  const actors = lanes.map((lane, i) => {
    if (lane.y !== lanes[0].y) throw new RangeError('Crossing needs a shared level');
    return { ...courseRunner(body, world, { ...lane, hz }), waits: conflicts(lanes, i), release: false };
  });
  const result = { status: 'moving', time: 0, separation: Infinity, runners: actors.map(a => a.result) };
  function advance(ticks = 1) {
    if (!Number.isSafeInteger(ticks) || ticks < 1) throw new RangeError('Invalid physics ticks');
    for (let t = 0; t < ticks && result.status === 'moving'; t++) {
      for (const actor of actors) {
        actor.release = actor.waits.every(({ leader, theirs, ours }) =>
          actors[leader].result.progress + 1e-8 >= gapM + theirs - ours);
      }
      let stopped = 0;
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i], r = a.advance(1, a.release);
        if (r.status === 'stopped') stopped++;
        else if (r.status !== 'moving') result.status = r.status;
        for (let j = 0; j < i; j++) {
          const other = actors[j].result;
          result.separation = Math.min(result.separation, Math.hypot(r.x - other.x, r.z - other.z));
        }
      }
      result.time += 1 / hz;
      if (result.separation < .7 * body.scale) result.status = 'overlap';
      else if (stopped === actors.length) result.status = 'stopped';
    }
    return result;
  }
  return { actors, result, advance };
}

// Choose the fastest gap that clears every training scene with a safety
// margin and reaches every goal. An empty feasible set must stay visible.
export function fitCrossing(evaluate, gaps = [0, .3, .6, .9, 1.2, 1.5]) {
  const trials = gaps.map(gapM => {
    const scenes = evaluate(gapM);
    const passed = scenes.length > 0 && scenes.every(r => r.status === 'stopped' &&
      r.separation >= .8 && r.runners.every(a => Math.abs(a.remaining) <= .08));
    const time = scenes.reduce((sum, r) => sum + r.runners.reduce((s, a) => s + a.time, 0), 0);
    return { gapM, passed, time, scenes };
  });
  const best = trials.filter(t => t.passed).sort((a, b) => a.time - b.time)[0];
  return { trials, best };
}
