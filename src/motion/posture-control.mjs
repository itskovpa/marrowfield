// Reduced inverted pendulum around the loaded sole. A change of shape
// shifts the gravity lever. Corrections can only act during support.
export function postureControl(state) {
  const { mass, scale, momentum } = state;
  const balance = { strength: 1, x: 0, z: 0, utilization: 0, pitch: 0, roll: 0 };
  function measure(center, reference) {
    balance.x = reference ? center[0] - reference[0] : 0;
    balance.z = reference ? center[2] - reference[2] : 0;
  }
  function solve(normal, stiffness, ix, iz) {
    // Torque from the horizontal offset of the supported mass (N m).
    const h = Math.max(.4 * scale, momentum.center[1]);
    const tipX = normal * (balance.z + h * Math.sin(mass.pitch));
    const tipZ = normal * (-balance.x + h * Math.sin(mass.roll));
    // Keep the nominal gait controller for small errors. The combined
    // extra ankle/hip effort has a finite moment arm and a finite response.
    const tx = -ix * (stiffness * mass.pitch + 18 * mass.wx) - normal * h * Math.sin(mass.pitch);
    const tz = -iz * (stiffness * mass.roll + 18 * mass.wz) - normal * h * Math.sin(mass.roll);
    const budget = .22 * scale * normal * balance.strength;
    const demand = Math.hypot(tx, tz);
    const gain = Math.min(balance.strength, budget / Math.max(1e-10, demand));
    balance.utilization = demand / Math.max(1e-6, budget);
    balance.pitch = tipX + tx * gain;
    balance.roll = tipZ + tz * gain;
    return balance;
  }
  function reset() {
    measure();
    balance.utilization = balance.pitch = balance.roll = 0;
  }
  return Object.assign(balance, { measure, solve, reset });
}
