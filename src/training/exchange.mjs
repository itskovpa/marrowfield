// Two ordinary walkers on a level pitch. The initial ball position
// intersects a swing path. Neither walker has an aiming controller.
export function exchange({ x = 0, y = 0, z = 0, yaw = 0, offset = .25, spacing = 5.5, kg = .45 } = {}) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  function point(u, v) {
    return { x: x + c * u + s * v, y, z: z + c * v - s * u };
  }
  const routes = [
    { id: 'out', ...point(0, 0), yaw, distance: 2.2 },
    { id: 'back', ...point(offset, spacing), yaw: yaw + Math.PI, distance: 2.2 },
  ];
  const p = point(.08, 1.3);
  const ball = { kg, radius: .12, position: [p.x, y + .12, p.z] };
  return { routes, ball, world: { height: () => y, blocked: () => false } };
}
