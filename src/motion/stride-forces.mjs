import { bounded } from '../physics/centroid.mjs';

// Eliminate the unknown support wrench using the floating-base rows.
// Solve for base translation, yaw acceleration and two six-axis legs. Everything
// here is a recruitment estimate. Only muscles can apply joint torques.
function solve(rows) {
  const n = rows.length;
  for (let i = 0; i < n; i++) {
    let pick = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(rows[j][i]) > Math.abs(rows[pick][i])) pick = j;
    const r = rows[pick];
    rows[pick] = rows[i];
    rows[i] = r;
    if (Math.abs(r[i]) < 1e-7) return false;
    for (let j = i + 1; j < n; j++) {
      const row = rows[j], factor = row[i] / r[i];
      for (let k = i + 1; k <= n; k++) row[k] -= factor * r[k];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    const row = rows[i];
    for (let j = i + 1; j < n; j++) row[n] -= row[j] * rows[j][n];
    row[n] /= row[i];
  }
  return true;
}

export function strideForces(model) {
  const { q, v, joints, rotation: r, feet, free, mass, com } = model;
  const acc = q.slice(), demand = q.slice();
  const unknown = [0, 2, 4, 1, ...feet.flatMap(f => f.path.slice(6))];
  const n = unknown.length;
  const rows = Array.from({ length: n }, () => new Float64Array(n + 1));
  const angles = feet.map(() => Array.from({ length: 3 }, () => new Float64Array(q.length)));
  const rhs = q.slice();
  const [pitch, roll, spine] = model.byName.chest.joints;
  let counter = 0;
  function equation(row, coeff, target) {
    for (let j = 0; j < q.length; j++) target -= coeff[j] * acc[j];
    for (let j = 0; j < n; j++) row[j] = coeff[unknown[j]];
    // Chest yaw is relative to the pelvis. Substitute its counter-rotation
    // into the pelvis yaw column while that acceleration is still unknown.
    if (counter) row[2] -= counter * coeff[spine.index];
    row[n] = target;
  }
  function footTask(i, goal) {
    const foot = feet[i], { site, path, frame } = foot, axes = angles[i];
    const start = 4 + i * 6;
    let wx = 0, wy = 0, wz = 0, bx = 0, by = 0, bz = 0;
    for (const j of path) {
      if (j < 3) continue;
      const x = axes[0][j] = j < 6 ? +(j === 3) : joints[j - 6].axis[0];
      const y = axes[1][j] = j < 6 ? +(j === 4) : joints[j - 6].axis[1];
      const z = axes[2][j] = j < 6 ? +(j === 5) : joints[j - 6].axis[2];
      if (j >= 6) {
        bx += v[j] * (wy * z - wz * y);
        by += v[j] * (wz * x - wx * z);
        bz += v[j] * (wx * y - wy * x);
      }
      wx += v[j] * x;
      wy += v[j] * y;
      wz += v[j] * z;
    }
    const gain = 30;
    for (let k = 0; k < 3; k++) {
      const value = goal.a[k] + gain ** 2 * (goal.p[k] - site.position[k]) + 2 * gain * (goal.v[k] - site.velocity[k]);
      equation(rows[start + k], site.J[k], bounded(value, -75, 75) - site.bias[k]);
      if (k === 1) {
        // Trade some height tracking for flexion as the knee approaches
        // the straight-leg singularity of the ankle position Jacobian.
        const knee = path[9], a = bounded((.55 - q[knee]) * .25, 0, .17);
        rows[start + k][start + 3] += a;
        rows[start + k][n] += a * (500 * (.33 - q[knee]) - 40 * v[knee]);
      }
    }
    equation(rows[start + 3], axes[0], goal.alpha + 625 * (goal.pitch - Math.atan2(frame[9], frame[5])) + 50 * (goal.omega - wx) - bx);
    equation(rows[start + 4], axes[1], -400 * frame[2] - 40 * wy - by);
    equation(rows[start + 5], axes[2], 625 * frame[1] - 50 * wz - bz);
  }
  return function plan(task, target) {
    const { tracking } = task;
    counter = tracking && tracking.override !== spine ? task.yawCompensation : 0;
    acc.fill(0);
    acc[3] = -324 * r[9] - 36 * v[3];
    acc[5] = 324 * r[1] - 36 * v[5];
    for (const { index: i } of joints) {
      acc[i] = 196 * (target[i] - q[i]) - 28 * v[i];
      if (tracking) acc[i] += tracking.acceleration[i] + 28 * tracking.velocity[i];
    }
    for (const i of unknown) acc[i] = 0;
    if (tracking) {
      if (tracking.override !== pitch) acc[pitch.index] -= acc[3];
      if (tracking.override !== roll) acc[roll.index] -= acc[5];
    }
    for (let i = 0; i < 2; i++) footTask(i, task.feet[i]);
    let x = 0, z = 0;
    for (let i = 0; i < 2; i++) {
      x += task.feet[i].weight * feet[i].site.position[0];
      z += task.feet[i].weight * feet[i].site.position[2];
    }
    // Restrict the requested pressure shift to the nominal sole dimensions.
    const cx = x + bounded(task.x - x, -.034, .034);
    const cz = z + bounded(task.z - z, -.115, .079);
    for (const k of [0, 2]) {
      const arm = (k === 0 ? cx : cz) - q[k], sign = k === 0 ? 1 : -1;
      const axis = 5 - k;
      for (let j = 0; j < q.length; j++) rhs[j] = sign * mass[axis][j] - q[1] * mass[k][j] - arm * mass[1][j];
      equation(rows[k / 2], rhs, sign * free[axis] - q[1] * free[k] - arm * free[1]);
    }
    const ay = task.ay + 280 * (task.y - com.position[1]) + 32 * (task.vy - com.velocity[1]);
    equation(rows[3], mass[1], free[1] + com.kg * Math.max(0, task.gravity + ay));
    const turn = tracking ? bounded(-task.yawStiffness * r[2] - task.yawDamping * v[4], -22, 22) :
      bounded(-60 * r[2] - 8 * v[4], -17, 17);
    for (let j = 0; j < q.length; j++) rhs[j] = mass[4][j] - (cz - q[2]) * mass[0][j] + (cx - q[0]) * mass[2][j];
    equation(rows[2], rhs, free[4] - (cz - q[2]) * free[0] + (cx - q[0]) * free[2] + turn);
    if (solve(rows)) {
      for (let j = 0; j < n; j++) acc[unknown[j]] = bounded(rows[j][n], -450, 450);
      if (counter) acc[spine.index] -= counter * acc[4];
    }
    for (let i = 0; i < q.length; i++) {
      let value = -free[i];
      for (let j = 0; j < q.length; j++) value += mass[i][j] * acc[j];
      demand[i] = value;
    }
    const fx = demand[0], fy = bounded(demand[1], 0, 3 * com.kg * task.gravity), fz = demand[2];
    const yaw = demand[4] - (cz - q[2]) * fx + (cx - q[0]) * fz;
    for (let i = 0; i < 2; i++) {
      const { site, path } = feet[i], { J, position: p } = site;
      const tx = -p[1] * fz - (cz - z) * fy, tz = (cx - x) * fy + p[1] * fx;
      const ty = yaw + (cz - z) * fx - (cx - x) * fz;
      for (const j of path) if (j >= 6) {
        demand[j] -= task.feet[i].weight * (fx * J[0][j] + fy * J[1][j] + fz * J[2][j] +
          tx * angles[i][0][j] + ty * angles[i][1][j] + tz * angles[i][2][j]);
      }
    }
    for (const { index: i, peak, damping, rest } of joints) {
      // Leg targets are offsets from the foot task. Upper-body targets
      // are relative angles. Neither path bypasses muscle recruitment.
      const error = target[i] - (unknown.includes(i) ? rest : q[i]);
      demand[i] += damping * (v[i] + acc[i] * task.dt) + peak * .45 * error;
    }
    return demand;
  };
}
