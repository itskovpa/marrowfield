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
  function obstruction(lateral, start, end) {
    for (let p = start; p < end; p += sampleM) if (blocked(p, lateral(p))) return p - start;
    return blocked(end, lateral(end)) ? end - start : Infinity;
  }
  function sideClear(shift) {
    const count = Math.ceil(Math.abs(shift) / sampleM);
    for (let i = 1; i <= count; i++) {
      if (blocked(result.progress, result.across + i * shift / count)) return false;
    }
    return true;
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
    const ramp = state.travel ? nominal : Math.max(.25, Math.abs(change) / .45, Math.min(nominal, available));
    // At the mouth of an opening a settled pair of feet may already
    // be aligned. Keep that offset up to the far edge of the obstacle.
    const aligned = !state.travel && Math.abs(change) < .035;
    // Keep the final straight for settling. A shorter exit can still fit
    // a return if it needs at most half a metre sideways per metre forward.
    const minimum = 2 * Math.abs(aligned ? from : offset);
    let exit = Math.min(span, distance - .55 - last);
    if (exit < span && exit < minimum) {
      // The first free sample can overshoot the far edge by up to 10 cm.
      // Test the latest feasible turn directly within that final interval.
      const limit = distance - .55 - minimum;
      if (minimum > span || limit <= last - sampleM || blocked(limit, 0)) return;
      last = limit;
      exit = minimum;
    }
    if (exit <= 0) return;
    const start = first - ramp, end = last + exit;
    if (!aligned && start < result.progress + (state.travel ? .8 : .05) - 1e-8) return;
    function lateral(p) {
      if (aligned) return from * smooth((end - p) / exit);
      return p < first ? from + change * smooth((p - start) / ramp) :
        side * offset * smooth((end - p) / exit);
    }
    if (obstruction(lateral, result.progress, end) < Infinity) return;
    return { lateral, end, side };
  }
  function wait(remaining) {
    if (release) {
      runner.pause(remaining);
      record('wait');
      release = false;
    }
  }
  function decide(hold) {
    const traffic = observe && observe(world.traffic(), result);
    if (hold) {
      // Stop forward progress, but keep observing overtakers. A settled
      // walker can clear their path sideways while the leader still waits.
      // Running needs the full braking strides to stay upright.
      wait(gait === 'run' ? undefined : 0);
      path = null;
    }
    if (state.travel?.braking) {
      const shift = state.travel.sideStepM;
      if (shift && state.travel.active && !sideClear(startX + shift - result.across)) state.travel.stop();
      return;
    }
    if (traffic?.shift && !state.travel) {
      const { shift } = traffic;
      if (sideClear(shift)) {
        path = null;
        if (runner.sidestep(shift, traffic.eta)) record('sidestep', Math.sign(shift));
        release = false;
        gait = 'walk';
        return;
      }
    }
    if (hold) return;
    if (path) {
      const gap = result.progress < path.end ? obstruction(path.lateral, result.progress, path.end) : Infinity;
      if (gap < Infinity) {
        // Keep the existing swing trajectory while braking. The next
        // plan starts at the measured stop, including lateral drift.
        // Within two braking distances, request the shortest legal stop.
        wait(gap < 2 * lane.brakeM ? 0 : undefined);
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
      if (end < distance - .55 && obstruction(lateral, start, end) === Infinity) {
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
    } else {
      wait();
      if (state.travel) return;
      // Too close for a forward turn. Check the entire crossing and exit,
      // then step only far enough to leave room for a gentle forward turn.
      for (const side of from < 0 ? [-1, 1] : [1, -1]) {
        const target = side * offset, shift = target - result.across;
        if (Math.abs(shift) < .035 || !bypass(p - .1, end, side, target) || !sideClear(shift)) continue;
        const room = p - result.progress - .25;
        const turn = room > .25 ? Math.min(Math.max(0, Math.abs(shift) - .08), .42 * room) : 0;
        const step = Math.sign(shift) * (Math.abs(shift) - turn);
        if (Math.abs(step) <= 2 && runner.sidestep(step)) record('align', Math.sign(step));
        break;
      }
    }
  }
  function command(hold = false, observeNow = result.time + 1e-8 >= next) {
    if (result.status !== 'moving') return;
    // Capture the settled origin before decide() can launch a sidestep.
    if (!state.travel) {
      origin = result.progress;
      startX = result.across;
    }
    if (observeNow) {
      decide(hold);
      next += .1;
    }
    if (path && state.travel && !path.bound) {
      const { lateral } = path;
      state.travel.lateral = p => lateral(p + origin) - startX;
      path.bound = true;
    }
    runner.command(!hold && release, gait, gait === 'walk' && lane.gait === 'run' ? .94 : lane.brakeM);
  }
  function measure() {
    runner.measure();
    // Keep the bias back to center until the trailing foot lands.
    if (path && result.progress >= path.end + .8) path = null;
  }
  function advance(ticks = 1) {
    if (!Number.isSafeInteger(ticks) || ticks < 1) throw new RangeError('Invalid physics ticks');
    for (let i = 0; i < ticks && result.status === 'moving'; i++) {
      command();
      state.step();
      measure();
    }
    return result;
  }
  // Only announce a committed lateral plan. Returning from a stop uses
  // the measured offset and the original center line.
  function plannedOffset() {
    if (!path) return null;
    return path.side ? path.side * offset : 0;
  }
  return { state, result, actions, advance, command, measure, plannedOffset };
}
