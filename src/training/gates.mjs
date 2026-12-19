// Scheduled changes are private to the host. A navigator sees only
// support and clearance at the present tick. Positive X is lane left.
export function changingGate(kind = 'switch', side = 1, gait = 'walk') {
  if (!['switch', 'cross', 'close', 'late', 'sealed'].includes(kind) ||
      ![1, -1].includes(side) || !['walk', 'run'].includes(gait)) throw new RangeError('Invalid gate');
  const lead = gait === 'run' ? 3 : 0;
  const lane = { x: 0, y: 0, z: 0, distance: 11 + lead, gait, brakeM: lead ? 1.16 : .94 };
  const boxes = [];
  function barrier(x, z, width, depth = .46) {
    return { x, z: z + lead, width, depth, height: .88, yaw: 0 };
  }
  const first = barrier(-side * .625, 5.3, 1.85);
  const reverse = barrier(-first.x, 5.3, 1.85);
  const wall = barrier(0, 5.3, 3.1);
  const cross = barrier(side * .95, 6.1, .6, .5);
  const late = barrier(0, 7.5, 3.1, .5);
  function tick(time) {
    boxes.length = 0;
    if (time < 2.4) return;
    // The running start needs time to brake and start walking.
    const t = time - (lead ? 3.8 : 0);
    if (kind === 'switch' && t >= 3.3) boxes.push(reverse);
    else if (t >= 4.9 && (kind === 'sealed' || (kind === 'close' && t < 11))) boxes.push(wall);
    else boxes.push(first);
    if (kind === 'cross' && t >= 5.4 && t < 12) boxes.push(cross);
    if (kind === 'late' && t >= 7.9 && t < 12) boxes.push(late);
  }
  const world = {
    height: () => 0,
    blocked(x, y, z, r) {
      if (Math.abs(x) + r > 1.55) return true;
      for (const b of boxes) {
        if (Math.abs(z - b.z) < r + b.depth / 2 && Math.abs(x - b.x) < r + b.width / 2) return true;
      }
      return false;
    },
  };
  return { lane, world, boxes, tick };
}
