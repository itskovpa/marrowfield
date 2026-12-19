import { compose, identity, rotate, transform } from '../geometry/frame.mjs';

const basis = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
function dot(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

// Floating base with world angular velocity, followed by relative revolute
// coordinates. All link geometry is specified in a common bind frame.
export function articulatedTree(links, probes) {
  const axes = basis.map(axis => ({ axis })).concat(basis.map(axis => ({ axis })));
  const joints = [];
  for (const link of links) {
    link.path = link.parent ? link.parent.path.slice() : [0, 1, 2, 3, 4, 5];
    for (const joint of link.joints) {
      joint.index = axes.length;
      axes.push(joint);
      joints.push(joint);
      link.path.push(joint.index);
    }
  }
  const n = axes.length, vector = () => new Float64Array(n);
  const matrix = () => Array.from({ length: n }, vector);
  const q = vector(), v = vector(), force = vector(), free = vector(), scratch = vector();
  const mass = matrix(), lower = matrix();
  const momentum = [0, 0, 0], previousCenter = [0, 0, 0];
  let gravityY = 0;
  const com = { kg: links.reduce((sum, link) => sum + link.kg, 0), position: [0, 0, 0], velocity: [0, 0, 0] };
  const root = links[0], rotation = identity.slice();
  function point(link, local, direction = false) {
    const J = [vector(), vector(), vector()];
    if (!direction) for (let i = 0; i < 3; i++) J[i][i] = 1;
    return { link, local, direction, J, velocity: [0, 0, 0] };
  }
  for (const link of links) {
    link.site = point(link, link.center);
    // Three material vectors reproduce the second moment of a solid
    // ellipsoid exactly, including its rotational kinetic energy.
    link.radii = basis.map((axis, j) => point(link, axis.map(x => x * link.spread[j]), true));
  }
  for (const p of probes) Object.assign(p, point(p.link, p.local), {
    response: [vector(), vector(), vector()], impulse: [0, 0, 0], inverse: [0, 0, 0], softness: 0,
  });
  for (const joint of joints) {
    joint.unit = vector();
    joint.unit[joint.index] = 1;
    joint.response = vector();
  }
  function locatePoint(p) {
    const { link, direction, J } = p;
    const pos = p.position = transform(link.frame, p.local, direction ? 0 : 1);
    for (const i of link.path) {
      if (i < 3) continue;
      const { axis, origin } = axes[i];
      const x = pos[0] - (direction ? 0 : origin[0]);
      const y = pos[1] - (direction ? 0 : origin[1]);
      const z = pos[2] - (direction ? 0 : origin[2]);
      J[0][i] = axis[1] * z - axis[2] * y;
      J[1][i] = axis[2] * x - axis[0] * z;
      J[2][i] = axis[0] * y - axis[1] * x;
    }
    for (let j = 0; j < 3; j++) p.velocity[j] = dot(J[j], v);
  }
  function locate() {
    const base = [q[0], q[1], q[2]];
    root.frame = rotation.slice();
    const offset = transform(rotation, root.pivot);
    for (let i = 0; i < 3; i++) {
      root.frame[4 * i + 3] = base[i] - offset[i];
      axes[i + 3].origin = base;
    }
    com.position.fill(0);
    com.velocity.fill(0);
    for (const link of links) {
      if (link.parent) link.frame = link.parent.frame;
      for (const joint of link.joints) {
        joint.origin = transform(link.frame, joint.pivot);
        joint.axis = transform(link.frame, joint.localAxis, 0);
        link.frame = compose(link.frame, rotate(joint.localAxis, q[joint.index], joint.pivot));
      }
      locatePoint(link.site);
      for (const p of link.radii) locatePoint(p);
      for (let j = 0; j < 3; j++) {
        com.position[j] += link.kg * link.site.position[j] / com.kg;
        com.velocity[j] += link.kg * link.site.velocity[j] / com.kg;
      }
    }
    for (const p of probes) locatePoint(p);
  }
  // With zero generalized acceleration each new rotation contributes its
  // centripetal acceleration and twice the parent/relative Coriolis term.
  function accumulate(p, gravity) {
    const { link, J } = p, { path, kg } = link;
    const r = p.direction ? p.position : sub(p.position, axes[3].origin);
    const omega = [v[3], v[4], v[5]];
    let [ax, ay, az] = cross(omega, cross(omega, r));
    let [wx, wy, wz] = omega;
    ay += gravity;
    for (const i of path) {
      if (i < 6) continue;
      const a = axes[i].axis, speed = v[i];
      const x = a[0] * speed, y = a[1] * speed, z = a[2] * speed;
      const dx = J[0][i] * speed, dy = J[1][i] * speed, dz = J[2][i] * speed;
      ax += (2 * wy + y) * dz - (2 * wz + z) * dy;
      ay += (2 * wz + z) * dx - (2 * wx + x) * dz;
      az += (2 * wx + x) * dy - (2 * wy + y) * dx;
      wx += x; wy += y; wz += z;
    }
    for (const i of path) {
      const x = kg * J[0][i], y = kg * J[1][i], z = kg * J[2][i];
      free[i] -= x * ax + y * ay + z * az;
      for (const j of path) mass[i][j] += x * J[0][j] + y * J[1][j] + z * J[2][j];
    }
    if (!p.direction) {
      p.bias ??= [0, 0, 0];
      p.bias[0] = ax;
      p.bias[1] = ay - gravity;
      p.bias[2] = az;
    }
  }
  function factor(dt) {
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let x = mass[i][j];
      if (i === j && i >= 6) x += dt * axes[i].damping;
      for (let k = 0; k < j; k++) x -= lower[i][k] * lower[j][k];
      lower[i][j] = i === j ? Math.sqrt(x) : x / lower[j][j];
    }
  }
  function solve(rhs, out) {
    for (let i = 0; i < n; i++) {
      let x = rhs[i];
      for (let j = 0; j < i; j++) x -= lower[i][j] * out[j];
      out[i] = x / lower[i][i];
    }
    for (let i = n - 1; i >= 0; i--) {
      let x = out[i];
      for (let j = i + 1; j < n; j++) x -= lower[j][i] * out[j];
      out[i] = x / lower[i][i];
    }
  }
  function prepare(gravity) {
    gravityY = gravity;
    for (const row of mass) row.fill(0);
    free.fill(0);
    for (const link of links) {
      accumulate(link.site, gravity);
      for (const p of link.radii) accumulate(p, 0);
    }
    force.set(free);
  }
  function apply(direction, amount) {
    for (let i = 0; i < n; i++) v[i] += direction[i] * amount;
  }
  // Contact directions are world vectors at the shared surface point.
  // The probe center has a different moment arm under tangential load.
  function contactRow(link, point, unit, row, response) {
    row.fill(0);
    row.set(unit);
    for (const i of link.path) {
      if (i < 3) continue;
      const { axis, origin } = axes[i];
      const x = point[0] - origin[0], y = point[1] - origin[1], z = point[2] - origin[2];
      row[i] = axis[0] * (y * unit[2] - z * unit[1]) +
        axis[1] * (z * unit[0] - x * unit[2]) + axis[2] * (x * unit[1] - y * unit[0]);
    }
    solve(row, response);
  }
  function contactImpulse(row, response, amount) {
    apply(response, amount);
    for (let k = 0; k < 3; k++) momentum[k] += row[k] * amount;
  }
  const contactBody = { probes, v, contactRow, contactImpulse };
  function push(site, impulse) {
    prepare(0);
    factor(0);
    for (let i = 0; i < n; i++) scratch[i] = site.J[0][i] * impulse[0] + site.J[1][i] * impulse[1] + site.J[2][i] * impulse[2];
    solve(scratch, scratch);
    apply(scratch, 1);
    locate();
  }
  const active = [], stops = [];
  // Integrate the three cyclic translation momenta in world coordinates.
  // Integrate the center coordinate with the same post-impulse momentum
  // used for velocity. Advancing the pelvis alone loses the finite change
  // of each rotating limb's lever. All relative positions and J stay fixed
  // under the common translation, including for welded child frames.
  function recoverTranslation(dt) {
    for (let k = 0; k < 3; k++) {
      for (const p of active) momentum[k] += p.impulse[k];
      const speed = momentum[k] / com.kg, delta = speed - com.velocity[k];
      const step = previousCenter[k] - com.position[k] + dt * speed;
      q[k] += step;
      axes[3].origin[k] += step;
      com.position[k] += step;
      v[k] += delta;
      com.velocity[k] = speed;
      for (const j of joints) j.origin[k] += step;
      for (const link of links) {
        if (link.frame !== link.parent?.frame) link.frame[4 * k + 3] += step;
        link.site.position[k] += step;
        link.site.velocity[k] += delta;
      }
      for (const p of probes) {
        p.position[k] += step;
        p.velocity[k] += delta;
      }
    }
  }
  // Phase boundaries allow a shared contact solve across multiple trees.
  function freeStep(dt) {
    for (let k = 0; k < 3; k++) momentum[k] = com.kg * com.velocity[k] + dt * (force[k] - free[k]);
    momentum[1] -= dt * gravityY * com.kg;
    factor(dt);
    for (const j of joints) force[j.index] -= j.damping * v[j.index];
    solve(force, scratch);
    apply(scratch, dt);
  }
  function prepareConstraints(dt, floor) {
    active.length = stops.length = 0;
    for (const j of joints) {
      const i = j.index, margin = .06 + Math.abs(v[i]) * dt;
      if (q[i] > j.min + margin && q[i] < j.max - margin) continue;
      j.low = (j.min - q[i]) * (q[i] < j.min ? .24 : 1) / dt;
      j.high = (j.max - q[i]) * (q[i] > j.max ? .24 : 1) / dt;
      solve(j.unit, j.response);
      stops.push(j);
    }
    for (const p of probes) {
      const gap = p.position[1] - p.radius - floor;
      if (gap > Math.max(.001, -dt * dot(p.J[1], v))) {
        p.impulse.fill(0);
        continue;
      }
      p.limit = -gap * (gap < 0 ? .22 : 1) / dt;
      // Backward Euler for a unilateral spring and damper. At a new
      // contact only the part of the predicted step below the plane
      // compresses the pad. All tangential loads use the solved normal.
      if (p.pad) {
        const { stiffness, damping } = p.pad;
        const c = damping + stiffness * dt;
        p.softness = 1 / (dt * c);
        if (gap < 0) p.limit = -gap * stiffness / c;
      } else p.softness = 0;
      for (let k = 0; k < 3; k++) {
        solve(p.J[k], p.response[k]);
        p.inverse[k] = 1 / (dot(p.J[k], p.response[k]) + (k === 1 ? p.softness : 0));
        p.impulse[k] *= .85;
        apply(p.response[k], p.impulse[k]);
      }
      active.push(p);
    }
  }
  function solveConstraints(friction) {
    for (const j of stops) {
      const rate = v[j.index], change = Math.max(j.low, Math.min(j.high, rate)) - rate;
      if (change) apply(j.response, change / j.response[j.index]);
    }
    for (const p of active) {
      const { J, impulse: u, inverse: inv, response: r } = p;
      const normal = Math.max(0, u[1] + (p.limit - dot(J[1], v) - p.softness * u[1]) * inv[1]);
      apply(r[1], normal - u[1]);
      u[1] = normal;
      const x = u[0] - dot(J[0], v) * inv[0] * .8;
      const z = u[2] - dot(J[2], v) * inv[2] * .8;
      const gain = Math.min(1, friction * normal / Math.max(1e-14, Math.hypot(x, z)));
      apply(r[0], x * gain - u[0]);
      apply(r[2], z * gain - u[2]);
      u[0] = x * gain;
      u[2] = z * gain;
    }
  }
  function finishStep(dt) {
    for (let k = 0; k < 3; k++) previousCenter[k] = com.position[k];
    for (let i = 6; i < n; i++) q[i] += dt * v[i];
    const spin = [v[3], v[4], v[5]], angle = Math.hypot(...spin) * dt;
    if (angle > 0) {
      const next = compose(rotate(spin, angle), rotation);
      for (let i = 0; i < 12; i++) rotation[i] = next[i];
    }
    locate();
    recoverTranslation(dt);
  }
  function advance(dt, friction, floor = 0, iterations = 24, contacts = null) {
    freeStep(dt);
    contacts?.begin(contactBody, dt, gravityY, floor, friction);
    prepareConstraints(dt, floor);
    for (let pass = 0; pass < iterations; pass++) {
      solveConstraints(friction);
      contacts?.solve();
    }
    contacts?.finish();
    finishStep(dt);
  }
  function reset() {
    q.fill(0);
    v.fill(0);
    for (let i = 0; i < 12; i++) rotation[i] = identity[i];
    q.set(root.pivot);
    for (const j of joints) q[j.index] = j.rest;
    for (const p of probes) p.impulse.fill(0);
    locate();
  }
  reset();
  return { q, v, rotation, mass, free, force, links, joints, probes, com, prepare, advance, reset, push, locate,
    contactBody, freeStep, prepareConstraints, solveConstraints, finishStep };
}
