import { courseRunner } from './course.mjs';

// A level corridor in the lane's local frame. Probe the host at 10 Hz,
// continuing to check actual clearance and ground support every physics tick.
export function navigator(body, world, lane, policy) {
  const { x, y, z, yaw = 0, distance, hz = 240 } = lane;
  const { offset, span } = policy;
  if (!(Number.isFinite(offset) && offset > 0 && Number.isFinite(span) && span > 0)) {
    throw new RangeError('Invalid bypass dimensions');
  }
  const runner = courseRunner(body, world, lane), { state, result } = runner;
  const c = Math.cos(yaw), s = Math.sin(yaw), sampleM = .1;
  let gait = lane.gait ?? 'walk', release = true, origin = 0, next = 0, path;
  const actions = [];
  function record(type, side = 0) {
    actions.push({ type, side, time: result.time, progress: result.progress });
  }
  function blocked(p, a) {
    const u = x + a * c + p * s, v = z + p * c - a * s;
    const floor = world.height(u, y, v);
    return !Number.isFinite(floor) || Math.abs(floor - y) > .005 ||
      world.blocked(u, y, v, .4 * body.scale, 1.8 * body.scale);
  }
  function bypass(first, last, side) {
    // All coordinates are along the original lane, including after a restart.
    const start = first - span, end = last + span;
    if (start < result.progress + (state.travel ? .8 : .05) || end > distance - .55) return;
    function lateral(p) {
      const t = Math.max(0, Math.min(1, (p - start) / span, (end - p) / span));
      return side * offset * t * t * (3 - 2 * t);
    }
    for (let p = start; p <= end; p += sampleM) if (blocked(p, lateral(p))) return;
    return { lateral, end, side };
  }
  function decide() {
    if (state.travel?.braking) return;
    if (path) return;
    const limit = Math.min(distance, result.progress + span + (gait === 'run' ? 3.2 : 1.5));
    let p = result.progress;
    while (p < limit && !blocked(p, 0)) p += sampleM;
    if (p >= limit) {
      if (!release) record('resume');
      release = true;
      return;
    }
    if (gait === 'run') {
      gait = 'walk';
      if (state.travel) {
        runner.pause();
        record('brake');
        release = false;
        return;
      }
    }
    let end = p;
    while (end < Math.min(distance, p + 3) && blocked(end, 0)) end += sampleM;
    path = bypass(p - .1, end, 1) ?? bypass(p - .1, end, -1);
    if (path) {
      record('bypass', path.side);
      release = true;
    } else if (release) {
      runner.pause();
      record('wait');
      release = false;
    }
  }
  function advance(ticks = 1) {
    if (!Number.isSafeInteger(ticks) || ticks < 1) throw new RangeError('Invalid physics ticks');
    for (let i = 0; i < ticks && result.status === 'moving'; i++) {
      if (result.time + 1e-8 >= next) {
        decide();
        next += .1;
      }
      if (!state.travel) origin = result.progress;
      if (path && state.travel && !state.travel.lateral) {
        const { lateral } = path;
        state.travel.lateral = p => lateral(p + origin);
      }
      runner.advance(1, release, gait, gait === 'walk' ? .94 : lane.brakeM);
      if (state.travel?.lateral && path && result.progress >= path.end + .8) {
        state.travel.lateral = null;
        path = null;
      }
    }
    return result;
  }
  return { state, result, actions, advance };
}
