import { compose, rotate, transform } from '../geometry/frame.mjs';
import { stepHinge } from '../physics/hinge.mjs';

export function elbowResponse({ body, arm, digits = [] }, side, stiffness = 32, damping = 3.2) {
  if (!['left', 'right'].includes(side) || ![stiffness, damping].every(value => Number.isFinite(value) && value > 0)) {
    throw new RangeError('Expected side and positive spring and damping coefficients');
  }
  const state = { angle: 0, speed: 0 };
  const hinge = { ...body.hinge };
  const downstream = ['ulna', 'radius', 'hand', 'scaphoid', 'lunate', ...digits.flat().map(joint => joint.id)]
    .map(name => `${side}:${name}`);
  function advance(frames, torqueNm, dt) {
    if (!Number.isFinite(torqueNm) || !Number.isFinite(dt) || dt <= 0) throw new RangeError('Invalid torque or time step');
    if (!torqueNm && !state.angle && !state.speed) return;
    const upper = frames[side + ':humerus'], lower = frames[side + ':ulna'];
    const flexion = Math.atan2(-upper[2] * lower[1] - upper[6] * lower[5] - upper[10] * lower[9],
      upper[1] * lower[1] + upper[5] * lower[5] + upper[9] * lower[9]);
    hinge.minRad = body.hinge.minRad - flexion;
    hinge.maxRad = body.hinge.maxRad - flexion;
    stepHinge(state, hinge, torqueNm - stiffness * state.angle - damping * state.speed, dt);
    if (!torqueNm && Math.abs(state.angle) < 1e-5 && Math.abs(state.speed) < 1e-4) state.angle = state.speed = 0;
  }
  function apply(frames) {
    if (!state.angle) return frames;
    const upper = frames[side + ':humerus'];
    const axis = transform(upper, arm.flexion.axis, 0);
    const rotation = rotate(axis, side === 'left' ? state.angle : -state.angle, transform(upper, arm.flexion.pivot));
    const result = { ...frames };
    for (const key of downstream) if (frames[key]) result[key] = compose(rotation, frames[key]);
    return result;
  }
  return { advance, apply, get angle() { return state.angle; }, get speed() { return state.speed; } };
}
