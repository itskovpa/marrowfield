import { bounded } from '../physics/centroid.mjs';

// Step-to-step feedback for a running biped. Gains are tuning choices.
// Work in the runner's lateral direction and keep all distances in metres.
export function stepFeedback(state) {
  const { mass, dt, scale } = state;
  const response = { offset: 0, lean: 0, effort: 0, reserve: 1, planted: 0 };
  let referenceX = mass.vx, referenceZ = mass.vz, peak = 0, previous = 0;
  function touchdown() {
    response.planted = response.offset;
    response.offset = 0;
    previous = Math.max(.6 * previous, peak);
    peak = 0;
    // Leave room for unexpected pushes on the following contact.
    const available = Math.min(state.friction / .52, 1 - .55 * Math.max(0, previous - .8));
    response.reserve = state.adaptive ? bounded(available, 0, 1) : 1;
  }
  function load(force, normal, desiredX, desiredZ) {
    referenceX = desiredX;
    referenceZ = desiredZ;
    const capacity = state.friction * normal;
    response.effort = capacity > 0 ? Math.min(1, force / capacity) : 0;
    peak = Math.max(peak, response.effort);
  }
  function sense(remaining, side) {
    const { momentum, gravity } = state;
    if (!state.adaptive) {
      // Retire a correction smoothly if feedback is switched off mid-step.
      const decay = Math.exp(-dt / .045);
      response.lean *= decay;
      response.offset *= decay;
      return;
    }
    const c = Math.cos(mass.yaw), s = Math.sin(mass.yaw);
    const height = Math.max(.4 * scale, momentum?.center[1] ?? mass.y);
    const tau = Math.sqrt(height / gravity);
    const vx = momentum ? momentum.linear[0] / momentum.kg : mass.vx;
    const vz = momentum ? momentum.linear[2] / momentum.kg : mass.vz;
    const lateral = (vx - referenceX) * c - (vz - referenceZ) * s;
    const tilt = mass.roll * c + mass.pitch * s;
    const rate = mass.wz * c + mass.wx * s;
    // Extrapolate the off-course component only. Ignore normal sway and
    // ease out of corrections too late to move the foot before impact.
    const error = tau * lateral - height * (tilt + tau * rate);
    const excess = Math.sign(error) * Math.max(0, Math.abs(error) - .012 * scale);
    const goal = side * bounded(side * excess, -.033 * scale, .135 * scale);
    const gain = (1 - Math.exp(-dt / .055)) * bounded(remaining / .075, 0, 1);
    response.offset += (goal - response.offset) * gain;
    // In flight there is no support torque. Counter-rotate the torso
    // against the moving leg so the foot can actually reach the target.
    const leanGain = state.running?.airTick >= 0 ? -.38 : .42;
    response.lean += (bounded(leanGain * excess / height, -.14, .14) - response.lean) * gain;
  }
  function supportMoment(normal, phase, yaw) {
    if (!state.adaptive || !response.planted) return 0;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const tilt = mass.roll * c + mass.pitch * s;
    const rate = mass.wz * c + mass.wx * s;
    // As the body returns upright, transfer pressure back toward the
    // original support line. Holding the full moment would overcorrect.
    const lever = bounded(-1.6 * scale * (tilt + .08 * rate),
      Math.min(0, response.planted), Math.max(0, response.planted));
    return lever * normal * state.dynamics.kg * Math.sin(Math.PI * phase) ** 2;
  }
  return Object.assign(response, { touchdown, load, sense, supportMoment });
}
