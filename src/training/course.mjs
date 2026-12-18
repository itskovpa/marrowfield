import { muscleBalance } from '../motion/muscle-balance.mjs';
import { muscleGait } from '../motion/muscle-gait.mjs';

// Shadow trials on level, straight lanes. The host supplies a clearance
// query and a support height in metres. Only read the host, never steer
// its actors. An obstruction ends the trial before scoring the finish.
export function courseRunner(body, world, {
  x, y, z, yaw = 0, distance, brakeM, gait = 'walk', hz = 240,
}) {
  if (![x, y, z, yaw, distance, brakeM].every(Number.isFinite) || !(distance > brakeM && brakeM >= 0)) {
    throw new RangeError('Invalid lane or braking distance');
  }
  const state = muscleBalance(body, hz), { model, dt } = state;
  const soles = model.probes.filter(p => p.side != null);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const [x0, , z0] = model.com.position;
  const result = { x, y, z, progress: 0, remaining: distance, status: 'moving', time: 0 };
  let quiet = 0;
  function sample() {
    const [across, , forward] = model.com.position;
    result.x = x + (across - x0) * c + (forward - z0) * s;
    result.z = z + (forward - z0) * c - (across - x0) * s;
    result.progress = forward - z0;
    result.remaining = distance - result.progress;
    result.time = state.time;
    if (state.fallen || state.bracing) return 'fell';
    if (world.blocked(result.x, y, result.z, .35 * body.scale, 1.8 * body.scale)) return 'blocked';
    for (const p of soles) {
      if (!p.impulse[1]) continue;
      const a = p.position[0] - x0, b = p.position[2] - z0;
      const floor = world.height(x + a * c + b * s, y, z + b * c - a * s);
      if (!Number.isFinite(floor) || Math.abs(floor - y) > .005) return 'uneven';
    }
    if (quiet > .25) return 'stopped';
    if (state.time >= 30) return 'timeout';
    return 'moving';
  }
  function advance(ticks = 1) {
    if (!Number.isSafeInteger(ticks) || ticks < 1) throw new RangeError('Invalid physics ticks');
    if (result.status !== 'moving') return result;
    for (let i = 0; i < ticks; i++) {
      if (!state.travel && state.time >= .5) state.travel = muscleGait(state, gait);
      if (state.travel?.active && result.remaining <= brakeM) state.travel.stop(result.remaining);
      state.step();
      quiet = state.travel?.braking && !state.travel.active && Math.hypot(...model.com.velocity) < .02 ? quiet + dt : 0;
      result.status = sample();
      if (result.status !== 'moving') break;
    }
    return result;
  }
  return { state, result, advance };
}
