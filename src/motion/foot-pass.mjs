import { muscleGait, strideProfiles } from './muscle-gait.mjs';
import { bounded } from '../physics/centroid.mjs';

// A short approach from quiet stance, facing +Z. This policy observes
// the prop but can only request foot placements and a swing trajectory.
export function footPass(state, ball, goal, aimed = true) {
  const walk = strideProfiles.walk;
  const [left, right] = state.model.feet;
  const center = .5 * (left.site.position[0] + right.site.position[0]);
  const start = ball.position[0] - center;
  const side = start >= 0 ? 1 : -1;
  const foot = side > 0 ? 'left' : 'right';
  const nominal = side * walk.width;
  function behind() {
    const dx = goal.x - ball.position[0], dz = goal.z - ball.position[2];
    if (!Number.isFinite(dx + dz) || dz <= 0) throw new RangeError('Expected a forward pass target');
    // Offset opposite the desired direction. The effective lever also
    // allows for the toe radius and deflection as the ball rolls away.
    return ball.position[0] - center - nominal - (ball.radius + .067) * dx / Math.hypot(dx, dz);
  }
  // Share the offset between approach and swing. Keep the inside edge
  // clear of the support foot when the strike goes away from the body.
  const request = { foot, approach: 0, bend: 0, approachLocked: false, committed: false };
  let first = 0, second = 0, firstLocked = false;
  function replan() {
    if (!aimed || request.approachLocked) return;
    const bias = behind() - (start - nominal);
    const desired = start - nominal + bias - side * Math.max(-.024, side * .65 * bias);
    // Keep an airborne foot's landing and all earlier supports. Limit
    // how far the next foot may move toward the opposite support.
    if (!firstLocked) first = desired * (gait.forward(1) / .54);
    second = side * Math.max(side * first - .035, side * desired * (gait.forward(2) / .54));
    request.approach = desired;
  }
  function shapeSwing(target, index, step, u, duration) {
    firstLocked = true;
    if (step >= 1) request.approachLocked = true;
    if (step !== 3) return;
    if (!request.committed) {
      // Read the latest target at liftoff. Keep the planned plant fixed.
      const bend = side * (behind() - request.approach);
      request.bend = aimed ? side * bounded(bend, -.024, .085) : 0;
      request.committed = true;
    }
    const a = u * (1 - u), v = 1 - 2 * u, scale = 64 * request.bend;
    // Unit peak, zero value, slope and curvature at both ends.
    target.p[0] += scale * a ** 3;
    target.v[0] += scale * 3 * a ** 2 * v / duration;
    target.a[0] += scale * 6 * a * (v * v - a) / (duration * duration);
  }
  const gait = muscleGait(state, 'walk', .755, {
    ...walk, landings: 6, firstSwing: side > 0 ? 'right' : 'left',
    lateral: (distance, n) => n === 0 ? 0 : n === 1 ? first : n === 2 ? second : request.approach,
    shapeSwing,
  });
  replan();
  return { gait, request, replan };
}
