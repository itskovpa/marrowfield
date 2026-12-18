import { stepTension } from './muscle.mjs';

// A constant-radius pulley gives L(q) = L0 - r(q - q0) and torque
// equal to tension times signed moment arm. Opposing paths pull only.
function actuator(joint, sign) {
  const arm = sign * joint.arm, maxN = joint.peak / joint.arm;
  const optimalM = 4.5 * joint.arm, tendonM = 2 * joint.arm;
  return { name: sign > 0 ? joint.positive : joint.negative, arm, maxN, optimalM, tendonM,
    stiffness: maxN / (.075 * tendonM), lengthM: optimalM, activationS: .018, deactivationS: .032,
    path: { lengthM: optimalM + tendonM }, excitation: 0, activation: 0, tensionN: 0 };
}

export function antagonists(model) {
  const pairs = model.joints.map(joint => ({
    joint, units: [actuator(joint, 1), actuator(joint, -1)], torque: 0, request: 0,
  }));
  function reset() {
    for (const pair of pairs) {
      pair.torque = pair.request = 0;
      for (const u of pair.units) {
        u.activation = u.excitation = u.tensionN = 0;
        u.lengthM = u.optimalM;
        u.path.lengthM = u.optimalM + u.tendonM;
      }
    }
  }
  function drive(demand, strength, dt, initialize = false, disabled = '', feedback = 0) {
    for (const pair of pairs) {
      const { joint } = pair, i = joint.index;
      pair.request = demand[i];
      // Compensate for delayed activation using the last measured torque.
      // The resulting excitation is still bounded by the available drive.
      const request = pair.request + feedback * (pair.request - pair.torque);
      pair.torque = 0;
      for (const u of pair.units) {
        u.path.lengthM = u.optimalM + u.tendonM - u.arm * (model.q[i] - joint.rest);
        const requested = Math.max(0, request / (u.maxN * u.arm));
        u.excitation = disabled && joint.name.startsWith(disabled) ? 0 : strength * Math.min(1, requested);
        if (initialize) {
          u.activation = u.excitation;
          u.lengthM = u.path.lengthM - u.tendonM - u.activation * u.maxN / u.stiffness;
        }
        pair.torque += u.arm * stepTension(u, u.excitation, dt);
      }
      model.force[i] += pair.torque;
    }
  }
  return { pairs, drive, reset };
}
