import { columnDot, compose, rotate } from '../geometry/frame.mjs';

export function poseGirdle(frames, key, body, arm) {
  const chest = frames[key + 'chest'];
  let girdle = chest;
  if (arm) {
    const lift = Math.max(0, 1 - columnDot(chest, 1, arm, 1));
    const reach = -columnDot(chest, 2, arm, 1);
    const unit = body.scale / 1000;
    const pivot = [24 * unit, 1444 * unit, 77 * unit];
    girdle = compose(chest, compose(rotate([0, 1, 0], -0.10 * reach, pivot),
      rotate([0, 0, 1], 0.105 * lift, pivot)));
  }
  frames[key + 'girdle'] = girdle;
}
