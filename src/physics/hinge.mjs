export function stepHinge(state, hinge, torqueNm, dt) {
  state.speed += dt * torqueNm / hinge.inertiaKgM2;
  advanceHinge(state, hinge, dt);
}

export function advanceHinge(state, hinge, dt) {
  state.angle += dt * state.speed;
  if (state.angle <= hinge.minRad) {
    state.angle = hinge.minRad;
    state.speed = Math.max(0, state.speed);
  } else if (state.angle >= hinge.maxRad) {
    state.angle = hinge.maxRad;
    state.speed = Math.min(0, state.speed);
  }
}

export function trackingTorque(state, target, hinge, gravity, gain, damping, limit) {
  const feedForward = hinge.inertiaKgM2 * target.acceleration +
    gravity * hinge.massMomentKgM * Math.sin(target.angle);
  const correction = gain * (target.angle - state.angle) + damping * (target.speed - state.speed);
  return Math.max(-limit, Math.min(limit, feedForward + correction));
}
