import { corridor } from './corridor.mjs';

// A shared lane with separate stopping marks. The rear walker has less
// space to return to the center line after the same moving obstruction.
export function convoy(seed, gait = 'walk', setback = 1.6) {
  if (seed !== (seed >>> 0) || !['walk', 'run'].includes(gait) || !Number.isFinite(setback) || setback <= 0) {
    throw new RangeError('Invalid convoy');
  }
  const scene = corridor(seed, gait);
  const { lane, side, box, world } = scene;
  const gap = 1.5 + (seed % 111) / 100;
  if (lane.distance - setback <= lane.brakeM) throw new RangeError('Invalid setback');
  const routes = [
    { ...lane, id: 'lead', z: gap, distance: lane.distance - gap },
    { ...lane, id: 'rear', priority: 1, distance: lane.distance - setback },
  ];
  const width = 1.55 + box.width / 2;
  const barrier = { ...box, width, x: -side * (width - box.width) / 2 };
  const boxes = [];
  function tick(time) {
    scene.tick(time);
    boxes.length = 0;
    if (scene.active) boxes.push(barrier);
  }
  return { routes, world, boxes, tick };
}
