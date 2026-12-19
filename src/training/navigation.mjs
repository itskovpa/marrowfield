import { courseRunner } from './course.mjs';
import { overtaking } from './overtaking.mjs';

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
  const observe = world.traffic && overtaking(lane, body.scale);
  let gait = lane.gait ?? 'walk', release = true, origin = 0, startX = 0, next = 0, path;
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
  function clear(lateral, start, end) {
    for (let p = start; p < end; p += sampleM) if (blocked(p, lateral(p))) return false;
    return !blocked(end, lateral(end));
  }
  function smooth(t) {
    t = Math.max(0, Math.min(1, t));
    return t * t * (3 - 2 * t);
  }
  function bypass(first, last, side, from) {
    // At rest the first swing is still uncommitted. Shorten its approach
    // if needed, limiting the average sideways shift per metre forward.
    const change = side * offset - from;
    const nominal = Math.max(.25, span * Math.abs(change) / offset);
    const available = first - result.progress - .05;
    const ramp = state.travel ? nominal : Math.max(.25, Math.abs(change) / .55, Math.min(nominal, available));
    const start = first - ramp, end = last + span;
    if (start < result.progress + (state.travel ? .8 : .05) - 1e-8 || end > distance - .55) return;
    function lateral(p) {
      return p < first ? from + change * smooth((p - start) / ramp) :
        side * offset * smooth((end - p) / span);
    }
    if (!clear(lateral, result.progress, end)) return;
    return { lateral, end, side };
  }
  function wait() {
    if (release) {
      runner.pause();
      record('wait');
      release = false;
    }
  }
  function decide() {
    const traffic = observe && observe(world.traffic(), result);
    if (state.travel?.braking) return;
    if (traffic?.shift && !state.travel) {
      const { shift } = traffic;
      let room = true;
      const count = Math.ceil(Math.abs(shift) / sampleM);
      for (let i = 1; i <= count; i++) {
        if (blocked(result.progress, result.across + i * shift / count)) room = false;
      }
      if (room) {
        path = null;
        if (runner.sidestep(shift)) record('sidestep', Math.sign(shift));
        release = false;
        gait = 'walk';
        return;
      }
    }
    if (path) {
      if (result.progress < path.end && !clear(path.lateral, result.progress, path.end)) {
        // Keep the existing swing trajectory while braking. The next
        // plan starts at the measured stop, including lateral drift.
        wait();
        path = null;
      }
      return;
    }
    const from = state.travel || Math.abs(result.across) < .02 ? 0 : result.across;
    const horizon = span + (gait === 'run' ? 3.2 : 1.5) + (from ? span : 0);
    const limit = Math.min(distance, result.progress + horizon);
    let p = result.progress;
    while (p < limit && !blocked(p, 0)) p += sampleM;
    if (from && traffic && p < limit && Math.abs(traffic.departing - p) < .8 * body.scale) return wait();
    // From the shoulder, plan through the next barrier before attempting
    // a separate return that could use up all of the approach distance.
    if (from && (p >= limit || p < result.progress + span)) {
      const start = result.progress, ramp = Math.max(.6, Math.abs(from) / .55, Math.min(span, result.remaining - .6));
      const end = start + ramp;
      const lateral = p => from * (1 - smooth((p - start) / ramp));
      if (end < distance - .55 && clear(lateral, start, end)) {
        path = { lateral, end };
        record('return');
        release = true;
        return;
      }
    }
    if (p >= limit) {
      if (from) return wait();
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
    path = bypass(p - .1, end, 1, from) ?? bypass(p - .1, end, -1, from);
    if (path) {
      record('bypass', path.side);
      release = true;
    } else wait();
  }
  function advance(ticks = 1) {
    if (!Number.isSafeInteger(ticks) || ticks < 1) throw new RangeError('Invalid physics ticks');
    for (let i = 0; i < ticks && result.status === 'moving'; i++) {
      if (result.time + 1e-8 >= next) {
        decide();
        next += .1;
      }
      if (!state.travel) {
        origin = result.progress;
        startX = result.across;
      }
      if (path && state.travel && !path.bound) {
        const { lateral } = path;
        state.travel.lateral = p => lateral(p + origin) - startX;
        path.bound = true;
      }
      runner.advance(1, release, gait, gait === 'walk' && lane.gait === 'run' ? .94 : lane.brakeM);
      // The completed path still supplies the bias back to the original
      // center line. A new route can replace it after the trailing foot lands.
      if (path && result.progress >= path.end + .8) path = null;
    }
    return result;
  }
  return { state, result, actions, advance };
}
