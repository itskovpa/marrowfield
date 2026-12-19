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
      bounds.minX = Math.min(bounds.minX, x - p.radius);
      bounds.maxX = Math.max(bounds.maxX, x + p.radius);
      bounds.minZ = Math.min(bounds.minZ, z - p.radius);
      bounds.maxZ = Math.max(bounds.maxZ, z + p.radius);
    }
  }
  locate();
  return { probes, bounds, locate };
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
