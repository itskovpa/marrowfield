import { navigator } from './navigation.mjs';

export const initialBypass = { offset: .62, span: 1.6 };
export const trainedBypass = { offset: .94, span: 2.4 };

// Repeatable training fixtures. The barrier appears during travel. One side
// may have a wall. A temporary barrier spans the whole corridor.
export function corridor(seed, gait = 'walk', kind = 'detour') {
  let bits = seed >>> 0;
  const random = () => ((bits = (Math.imul(bits, 1664525) + 1013904223) >>> 0) / 4294967296);
  const side = random() < .5 ? 1 : -1;
  const z = (gait === 'run' ? 8 : 5) + random() * .8;
  const box = { width: kind === 'detour' ? .44 + .54 * random() : 4, depth: .35 + .3 * random(),
    height: .88, x: 0, z, yaw: 0 };
  const lane = { x: 0, y: 0, z: 0, distance: z + 4.9 + random(), brakeM: gait === 'run' ? 1.16 : .94, gait };
  const appear = 2.2 + random() * .55, clear = kind === 'wait' ? 8 + random() * 2 : Infinity;
  let active = false;
  const world = {
    height: () => 0,
    blocked(a, y, p, r) {
      return Math.abs(a) + r > 1.55 || (active && Math.abs(z - p) < r + box.depth / 2 &&
        (Math.abs(a) < r + box.width / 2 || a * side < 0));
    },
  };
  return { lane, world, box, side, tick(time) { active = kind !== 'empty' && time >= appear && time < clear; },
    get active() { return active; } };
}

// The host steps at 30 Hz. The controller gets only geometry queries.
// Outcome scoring uses measured progress, displacement and muscle activation.
export function navigateEpisode(body, scene, policy, hz = 240) {
  if (!Number.isInteger(hz / 30)) throw new RangeError('Expected a multiple of 30 Hz');
  const { lane, world } = scene;
  const agent = navigator(body, world, { ...lane, hz }, policy);
  const { result, state, actions } = agent;
  let effort = 0, peak = 0, slip = 0;
  while (result.status === 'moving') {
    scene.tick(result.time);
    agent.advance(hz / 30);
    peak = Math.max(peak, Math.abs(state.model.com.position[0]));
    for (const pair of state.muscles.pairs) {
      for (const u of pair.units) effort += u.activation ** 2 / 30;
    }
    for (const p of state.model.probes) {
      if (p.side != null) slip += p.impulse[1] * hz * Math.hypot(p.velocity[0], p.velocity[2]) /
        (30 * state.model.com.kg * state.gravity);
    }
  }
  const error = Math.hypot(result.remaining, state.model.com.position[0]);
  const passed = result.status === 'stopped' && error < .08;
  const cost = result.time + 4 * slip + .1 * effort + 2 * error;
  return { status: result.status, passed, time: result.time, error, peak, effort, slip, actions,
    cost: passed ? cost : 1000 + Math.abs(result.remaining) };
}
