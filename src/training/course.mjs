import { muscleBalance } from '../motion/muscle-balance.mjs';
import { muscleGait, muscleSidestep, referenceProfile, strideProfiles } from '../motion/muscle-gait.mjs';

// Screen candidate starts against a host snapshot. The tick checks below
// still decide whether the actual moving feet have support and clearance.
export function clearLane(body, world, { x, y, z, yaw = 0, distance }) {
  if (![x, y, z, yaw, distance].every(Number.isFinite) || distance <= 0) return false;
  const steps = Math.ceil(distance / (.1 * body.scale));
  const dx = Math.sin(yaw) * distance / steps, dz = Math.cos(yaw) * distance / steps;
  for (let i = 0; i <= steps; i++) {
    const a = x + i * dx, b = z + i * dz;
    const floor = world.height(a, y, b);
    if (!Number.isFinite(floor) || Math.abs(floor - y) > .005 ||
        world.blocked(a, y, b, .4 * body.scale, 1.8 * body.scale)) return false;
  }
  return true;
}

// Shadow trials on level, straight lanes. The host supplies a clearance
// query and a support height in metres. Only read the host, never steer
// its actors. An obstruction ends the trial before scoring the finish.
export function courseRunner(body, world, {
  x, y, z, yaw = 0, distance, brakeM, gait = 'walk', hz = 240, reference,
}) {
  if (![x, y, z, yaw, distance, brakeM].every(Number.isFinite) || !(distance > brakeM && brakeM >= 0)) {
    throw new RangeError('Invalid lane or braking distance');
  }
  const state = muscleBalance(body, hz), { model, dt } = state;
  const soles = model.probes.filter(p => p.side != null);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const [x0, , z0] = model.com.position;
  const result = { x, y, z, across: 0, progress: 0, remaining: distance, status: 'moving', time: 0 };
  let quiet = 0, pausing = false;
  function pause(remaining) {
    if (!state.travel?.active || state.travel.braking) return;
    state.travel.stop(remaining);
    pausing = true;
  }
  function sidestep(shift, warningS) {
    // Match the decision clock tolerance. A missed threshold would defer
    // this command for an entire 100 ms observation period.
    if (result.status !== 'moving' || state.travel || state.time + 1e-8 < .3) return false;
    state.travel = muscleSidestep(state, shift, warningS);
    pausing = true;
    return true;
  }
  function sample() {
    const [across, , forward] = model.com.position;
    result.x = x + (across - x0) * c + (forward - z0) * s;
    result.z = z + (forward - z0) * c - (across - x0) * s;
    result.across = across - x0;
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
    if (quiet > .25 && !pausing) return 'stopped';
    if (state.time >= 30) return 'timeout';
    return 'moving';
  }
  // Shared worlds issue every command before integrating any body.
  function command(release = true, motion = gait, brake = brakeM) {
    if (result.status !== 'moving') return;
    // The trailing foot closes a lateral step in double support.
    if (pausing && quiet > (state.travel.sideStepM ? .25 : .65)) {
      state.travel = null;
      quiet = 0;
      pausing = false;
    }
    if (release && !state.travel && state.time >= .5) {
      const speed = strideProfiles[motion].speed;
      state.travel = muscleGait(state, motion, speed, referenceProfile(motion, speed, reference, true));
    }
    if (state.travel?.active && !state.travel.braking && result.remaining <= brake) state.travel.stop(result.remaining);
  }
  function measure() {
    quiet = state.travel?.braking && !state.travel.active && Math.hypot(...model.com.velocity) < .02 ? quiet + dt : 0;
    result.status = sample();
  }
  function advance(ticks = 1, release = true, motion = gait, brake = brakeM) {
    if (!Number.isSafeInteger(ticks) || ticks < 1) throw new RangeError('Invalid physics ticks');
    if (result.status !== 'moving') return result;
    for (let i = 0; i < ticks; i++) {
      command(release, motion, brake);
      state.step();
      measure();
      if (result.status !== 'moving') break;
    }
    return result;
  }
  return { state, result, advance, pause, sidestep, command, measure };
}
