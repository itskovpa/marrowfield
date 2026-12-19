import { buildBody } from '../../src/anatomy/body.mjs';
import { buildRig } from '../../src/anatomy/rig.mjs';
import { junction } from '../../src/training/junction.mjs';
import { sharedReplay } from '../../src/training/shared-replay.mjs';
import { junctionView } from '../../src/render/junction.mjs';
import { createStudio, mint, amber, coral } from './studio.mjs';

export function junctionStory(recipe) {
  const body = buildBody(recipe.body), studio = createStudio();
  const stage = new OffscreenCanvas(1080, 900), view = junctionView(stage, buildRig(body));
  const blind = sharedReplay(body, junction(), { decide: () => null });
  const aware = sharedReplay(body, junction());
  const stop = blind.advance(900), finish = aware.advance(900);
  if (stop.status !== 'overlap' || finish.status !== 'stopped' || finish.separation < .9 * body.scale) {
    throw new Error('Review crossing footage after dynamics change');
  }
  const cuts = [
    ['Who goes first?', 'They ignore each other.', 'The gap hits the safety limit.', coral, -.74],
    ['Same crossing', 'Now they track each other.', 'Orange starts to brake.', amber, -.74],
    ['Room to pass', 'Orange waits at the crossing.', 'Mint keeps walking.', mint, .48],
    ['Back in stride', 'The path clears. Orange moves.', 'Both reach their goals.', amber, .68],
  ];
  return time => {
    const cut = Math.floor(time / 3), record = cut === 0 ? blind : aware;
    const [title, first, second, color, yaw] = cuts[cut];
    const arrival = time >= 10.5;
    const start = cut === 0 ? 5.1 : arrival ? 5.9 : 1.5;
    const index = Math.min(record.frames.length - 1, Math.round((start + time) * 30));
    const frame = record.frames[index];
    view.draw(record, index, 1080, 900, { yaw: arrival ? -.74 : yaw });
    studio.begin();
    studio.context.drawImage(stage, 0, 446);
    studio.text('240 Hz   /   ' + frame.time.toFixed(2) + ' s', 86, 416, 40, color);
    studio.text('Closest centers   ' + frame.separation.toFixed(2) + ' m', 940, 416, 40, color, 600, 'right');
    return studio.finish(time, '42', title, [first, second], color);
  };
}
