import { compose, identity, rotate } from '../geometry/frame.mjs';
import { angularVelocity, segmentMotion } from './segments.mjs';

// For successive poses let C = sum(m r_next r_previous^T), including
// each segment's rotating covariance axes. The skew part gives L * dt.
// Solve for the small common rotation which restores that angular impulse.
function increment(C, R, impulse) {
  const x = R[0] * impulse[0] + R[4] * impulse[1] + R[8] * impulse[2];
  const y = R[1] * impulse[0] + R[5] * impulse[1] + R[9] * impulse[2];
  const z = R[2] * impulse[0] + R[6] * impulse[1] + R[10] * impulse[2];
  let Q = identity;
  const M = new Float64Array(9);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) {
      M[3 * j + k] = Q[4 * j] * C[k] + Q[4 * j + 1] * C[k + 3] + Q[4 * j + 2] * C[k + 6];
    }
    const dx = x - M[7] + M[5], dy = y - M[2] + M[6], dz = z - M[3] + M[1];
    if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 1e-11) break;
    const trace = M[0] + M[4] + M[8];
    for (let j = 0; j < 9; j++) M[j] = (j % 4 === 0 ? trace : 0) - M[j];
    const axis = angularVelocity(M, dx, dy, dz);
    Q = compose(rotate(axis, Math.hypot(...axis)), Q);
  }
  return compose(R, Q);
}

// Solve a single takeoff momentum that reaches the planned touchdown
// orientation. Only internal joint motion is prescribed between contacts.
export function flightTurns(body, kg, start, count, sample, release) {
  const model = segmentMotion(body, kg), steps = [];
  model.sample(start);
  for (let i = 1; i <= count; i++) {
    const correlation = new Float64Array(9);
    model.sample(sample(i), 0, correlation);
    steps.push(correlation);
  }
  function integrate(impulse, path) {
    let R = identity;
    for (const C of steps) {
      R = increment(C, R, impulse);
      if (path) path.push(R);
    }
    return [(R[9] - R[6]) / 2, (R[2] - R[8]) / 2, (R[4] - R[1]) / 2];
  }
  const impulse = [0, 0, 0], J = new Float64Array(9);
  // Seed the solve on the requested winding. A zero-momentum seed can
  // also match both end orientations by cancelling an entire somersault.
  for (const C of steps) {
    impulse[0] += (C[7] - C[5]) / count;
    impulse[1] += (C[2] - C[6]) / count;
    impulse[2] += (C[3] - C[1]) / count;
  }
  const h = 1e-6 * kg * body.scale ** 2 / count;
  for (let pass = 0; pass < 5; pass++) {
    const error = integrate(impulse);
    if (Math.hypot(...error) < 1e-9) break;
    for (let j = 0; j < 3; j++) {
      impulse[j] += h;
      const perturbed = integrate(impulse);
      impulse[j] -= h;
      for (let k = 0; k < 3; k++) J[3 * k + j] = (perturbed[k] - error[k]) / h;
    }
    const correction = angularVelocity(J, ...error);
    for (let j = 0; j < 3; j++) impulse[j] -= correction[j];
  }
  const path = [identity];
  integrate(impulse, path);
  release?.set(impulse);
  return path;
}

// An unexpected joint target invalidates the remaining predicted frames.
// Solve from the last actual pose and the released angular momentum times dt.
export function disturbedTurn(model, previous, frames, impulse) {
  const correlation = new Float64Array(9);
  model.sample(previous);
  model.sample(frames, 0, correlation);
  return increment(correlation, identity, impulse);
}

export function turnAboutCenter(frames, turn, center) {
  const transform = turn.slice();
  for (let j = 0; j < 12; j += 4) {
    transform[j + 3] = center[j / 4] - turn[j] * center[0] - turn[j + 1] * center[1] - turn[j + 2] * center[2];
  }
  for (const key of Object.keys(frames)) frames[key] = compose(transform, frames[key]);
}
