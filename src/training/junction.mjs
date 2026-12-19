// Portable test junction. All changes happen on the host clock.
// The barrier can span the approach, or leave a side open for a bypass.
export function junction({
  north = 5, east = 5, angle = Math.PI / 2, gait = 'walk', crossGait = gait,
  gate = 'open', third = false, changeAt = 2.4, reopenAt = 9,
} = {}) {
  if (!['open', 'temporary', 'sealed', 'detour'].includes(gate) ||
      ![north, east, angle, changeAt, reopenAt].every(Number.isFinite) ||
      north <= 0 || east <= 0 || changeAt < 0 || reopenAt < changeAt) throw new RangeError('Invalid junction');
  const routes = [
    { id: 'north', priority: 0, x: 0, z: -north, distance: north + 3, gait },
    { id: 'east', priority: 1, x: -east * Math.sin(angle), z: -east * Math.cos(angle),
      yaw: angle, distance: east + 3, gait: crossGait },
  ];
  if (third) routes.push({ id: 'south', priority: 2, x: -1.05, z: north, yaw: Math.PI, distance: north + 3, gait });
  const barrier = { x: 0, z: -2, width: gate === 'detour' ? .6 : 4, depth: .3, height: .88, yaw: 0 };
  const boxes = [];
  function tick(time) {
    const active = time >= changeAt && gate !== 'open' && (gate !== 'temporary' || time < reopenAt);
    boxes.length = 0;
    if (active) boxes.push(barrier);
  }
  const world = {
    height: () => 0,
    blocked(x, y, z, radius) {
      return !!boxes.length && Math.abs(z - barrier.z) < radius + barrier.depth / 2 &&
        Math.abs(x - barrier.x) < radius + barrier.width / 2;
    },
  };
  return { world, routes, tick, boxes };
}
