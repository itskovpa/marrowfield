// The articulated solver uses a local level frame. Place its probes in
// the common Y-up frame without changing any generalized coordinates.
export function placedBody(model, origin, fx, fz, id) {
  const probes = model.probes.map(({ link, radius }) => ({ id, link, radius, position: [0, 0, 0] }));
  const bounds = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
  function locate() {
    bounds.minX = bounds.minZ = Infinity;
    bounds.maxX = bounds.maxZ = -Infinity;
    for (let i = 0; i < probes.length; i++) {
      const p = probes[i], local = model.probes[i].position;
      const x = p.position[0] = origin[0] + fz * local[0] + fx * local[2];
      p.position[1] = origin[1] + local[1];
      const z = p.position[2] = origin[2] + fz * local[2] - fx * local[0];
      if (p.J) {
        const J = model.probes[i].J;
        for (const k of p.link.path) {
          p.J[0][k] = fz * J[0][k] + fx * J[2][k];
          p.J[2][k] = fz * J[2][k] - fx * J[0][k];
        }
      }
      bounds.minX = Math.min(bounds.minX, x - p.radius);
      bounds.maxX = Math.max(bounds.maxX, x + p.radius);
      bounds.minZ = Math.min(bounds.minZ, z - p.radius);
      bounds.maxZ = Math.max(bounds.maxZ, z + p.radius);
    }
  }
  // Only allocate world velocity rows when a shared prop is present.
  // Transform the surface point and impulse direction back to the
  // solver frame, keeping its mass factorization and response unchanged.
  function contactPort() {
    const { v, contactImpulse } = model.contactBody;
    for (let i = 0; i < probes.length; i++) {
      probes[i].J = [new Float64Array(v.length), model.probes[i].J[1], new Float64Array(v.length)];
    }
    locate();
    const local = [0, 0, 0], unit = [0, 0, 0];
    function contactRow(link, point, n, row, response) {
      const x = point[0] - origin[0], z = point[2] - origin[2];
      local[0] = fz * x - fx * z;
      local[1] = point[1] - origin[1];
      local[2] = fx * x + fz * z;
      unit[0] = fz * n[0] - fx * n[2];
      unit[1] = n[1];
      unit[2] = fx * n[0] + fz * n[2];
      model.contactBody.contactRow(link, local, unit, row, response);
    }
    return { probes, v, contactRow, contactImpulse };
  }
  locate();
  return { probes, bounds, locate, contactPort };
}

export function probesOverlap(a, b) {
  const u = a.bounds, v = b.bounds;
  if (u.minX > v.maxX || u.maxX < v.minX || u.minZ > v.maxZ || u.maxZ < v.minZ) return false;
  for (const p of a.probes) for (const q of b.probes) {
    const x = p.position[0] - q.position[0], y = p.position[1] - q.position[1], z = p.position[2] - q.position[2];
    const radius = p.radius + q.radius;
    if (x * x + y * y + z * z < radius * radius) return true;
  }
  return false;
}
