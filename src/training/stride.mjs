import { muscleBalance } from '../motion/muscle-balance.mjs';
import { muscleGait } from '../motion/muscle-gait.mjs';

// Each candidate gets a fresh body, the same flat floor and a fixed clock.
// Fitness can observe the simulation, but can change only stride parameters.
export function evaluateStride(body, gait, profile, {
  speed = profile.speed, hz = 240, seconds = 5, friction = .85, push = 0,
} = {}) {
  const s = muscleBalance(body, hz), { model, dt } = s;
  s.friction = friction;
  for (let i = 0; i < .5 * hz; i++) s.step();
  s.travel = muscleGait(s, gait, speed, profile);
  let launch = 0, distance = 0, gap = 0, flights = 0, air = 0, side = null, steps = 0;
  let effort = 0, sway = 0, slip = 0, error = 0, duration = 0;
  const weight = model.com.kg * s.gravity;
  for (let tick = 0; tick < Math.round(seconds * hz); tick++) {
    if (tick === 2 * hz && push) s.push('chest', push, 0);
    s.step();
    if (s.bracing || !Number.isFinite(model.com.position[2])) break;
    duration = (tick + 1) * dt;
    if (tick === 2 * hz - 1) launch = model.com.position[2];
    if (tick < 2 * hz) continue;
    distance = model.com.position[2] - launch;
    let left = 0, right = 0, total = 0;
    for (const p of model.probes) {
      const load = p.impulse[1] / dt;
      total += load;
      if (p.side === 0) left += load;
      if (p.side === 1) right += load;
      slip += dt * load / weight * Math.hypot(p.velocity[0], p.velocity[2]);
    }
    const foot = left > right ? 0 : 1;
    if (Math.max(left, right) > .65 * weight && foot !== side) {
      if (side !== null) steps++;
      side = foot;
    }
    if (!total) gap += dt;
    else {
      if (gap >= .015) flights++;
      air += gap;
      gap = 0;
    }
    for (const pair of s.muscles.pairs) {
      for (const unit of pair.units) effort += dt * unit.activation ** 2;
    }
    sway += dt * Math.hypot(model.rotation[1], model.rotation[9]);
    error += dt * Math.abs(speed - model.com.velocity[2]);
  }
  const time = seconds - 2;
  const completed = duration >= seconds - dt / 2 && steps >= Math.floor(time * 1.4) &&
    (gait === 'run' ? flights >= .65 * steps : air < .02) && Math.abs(distance / time - speed) < .1;
  // A fast skid, a single leap or standing still cannot qualify.
  const score = (completed ? 20 : 0) + 2 * duration + Math.min(distance, time * speed) -
    8 * slip - 2 * error - 2 * sway - .1 * effort - (gait === 'run' ? Math.abs(.16 * time - air) : 5 * air);
  return { score: Number.isFinite(score) ? score : -100, completed, duration, distance,
    steps, flights, air, slip, effort, sway, error };
}
