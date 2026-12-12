import { createLane } from '../src/world/lane.mjs';
import { advanceBall, createBall } from '../src/physics/ball.mjs';
import { footContact } from '../src/physics/foot.mjs';

export function readTarget(settings = {}) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new RangeError('Invalid target settings');
  const { seed = 8, massKg = 0.43, gustN = 0, edits = {} } = settings;
  if (![massKg, gustN].every(Number.isFinite) || massKg < 0.2 || massKg > 2 || Math.abs(gustN) > 0.6 ||
      !edits || typeof edits !== 'object' || Array.isArray(edits)) throw new RangeError('Invalid target recipe');
  createLane(seed, edits);
  return { seed, massKg, gustN, edits: { ...edits } };
}

export function scoreShot(shot, frame) {
  if (!shot.impulse[frame]) return frame === shot.forward.length - 1 ? 'No contact' : 'Ready';
  if (shot.speed[frame] > 1e-10) return shot.wind[frame] ? 'In gust' : 'In motion';
  const error = shot.forward[frame] - shot.goal;
  if (Math.abs(error) <= shot.tolerance) return 'On target';
  return error < 0 ? 'Short' : 'Too far';
}

export function createTarget(body, leg, settings, frames, rate) {
  const { scale } = body;
  const { seed, massKg, gustN, edits } = settings;
  const lane = createLane(seed, edits);
  const material = { friction: 0.15, restitution: 0.42 };
  const foot = footContact(body, leg.map(chain => chain.hinge));
  const radius = 0.102 * scale;
  const ball = createBall(massKg, radius, body.footM * 0.71 + 0.3 * scale, radius);
  const track = () => new Float64Array(frames);
  const shot = { lane, scale, radius, across: (leg[0].side === 'left' ? 1 : -1) * body.ankle[0],
    forward: track(), up: track(), speed: track(), wind: track(), impulse: track(), hitTime: null,
    goal: 1.75, tolerance: 0.25, gustStart: 0.8, gustEnd: 1.35 };
  let total = 0;
  function interact(states, tick, dt) {
    const time = tick / rate, frame = tick / (rate / 60);
    const wind = time >= 2 && time < 3.75 && ball.forward >= shot.gustStart && ball.forward < shot.gustEnd ? gustN : 0;
    if (Number.isInteger(frame)) {
      shot.forward[frame] = ball.forward;
      shot.up[frame] = ball.up;
      shot.speed[frame] = Math.hypot(ball.speed, ball.rise);
      shot.wind[frame] = wind;
      shot.impulse[frame] = total;
    }
    const impulse = states ? foot.step(states, ball, 0.52, dt) : 0;
    if (impulse && shot.hitTime === null) shot.hitTime = time;
    total += impulse;
    advanceBall(ball, lane, material, wind, dt);
  }
  return { shot, interact, ball };
}
