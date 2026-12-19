import { buildBody } from '../../src/anatomy/body.mjs';
import { buildRig } from '../../src/anatomy/rig.mjs';
import { junction } from '../../src/training/junction.mjs';
import { trafficScene } from '../../src/training/traffic-scenes.mjs';
import { guardedTraffic } from '../../src/training/right-of-way.mjs';
import { sharedReplay } from '../../src/training/shared-replay.mjs';
import { junctionView } from '../../src/render/junction.mjs';
import { createStudio, mint, amber, coral } from './studio.mjs';

export function junctionStory(recipe, detour = false) {
  const body = buildBody(recipe.body), studio = createStudio();
  const stage = new OffscreenCanvas(1080, 900), view = junctionView(stage, buildRig(body));
  const scene = () => detour ? trafficScene({ kind: 'detour', seed: 3231199606 }) : junction();
  const before = sharedReplay(body, scene(), detour ? {} : { decide: () => null });
  const after = sharedReplay(body, scene(), detour ? { traffic: guardedTraffic } : {});
  const stop = before.advance(900), finish = after.advance(900);
  if (stop.status !== 'overlap' || finish.status !== 'stopped' || finish.separation < .9 * body.scale) {
    throw new Error('Review crossing footage after dynamics change');
  }
  const cuts = detour ? [
    ['A moving target', 'Mint goes around the barrier.', 'Orange brakes too late.', coral, -.74, 5.7],
    ['The return path', 'Mint turns back into the lane.', 'The safety check stops the run.', coral, .37, 12.1],
    ['Reserve the turn', 'Same start. Same barrier.', 'Orange brakes earlier.', amber, -.74, 5],
    ['Room to rejoin', 'Mint passes the waiting walker.', 'Both reach their goals.', mint, .36, 9.8],
  ] : [
    ['Who goes first?', 'They ignore each other.', 'The gap hits the safety limit.', coral, -.74],
    ['Same crossing', 'Now they track each other.', 'Orange starts to brake.', amber, -.74],
    ['Room to pass', 'Orange waits at the crossing.', 'Mint keeps walking.', mint, .48],
    ['Back in stride', 'The path clears. Orange moves.', 'Both reach their goals.', amber, .68],
  ];
  return time => {
    const cut = Math.floor(time / 3), record = cut < (detour ? 2 : 1) ? before : after;
    const [title, first, second, color, yaw, start] = cuts[cut];
    const arrival = time >= (detour ? 11 : 10.5);
    const clock = detour ? arrival ? 20 + time - 11 : start + time % 3 :
      time + (cut === 0 ? 5.1 : arrival ? 5.9 : 1.5);
    const index = Math.min(record.frames.length - 1, Math.round(clock * 30));
    const frame = record.frames[index];
    view.draw(record, index, 1080, 900, { yaw: arrival ? -.74 : yaw });
    studio.begin();
    studio.context.drawImage(stage, 0, 446);
    studio.text('240 Hz   /   ' + frame.time.toFixed(2) + ' s', 86, 416, 40, color);
    studio.text('Closest centers   ' + frame.separation.toFixed(2) + ' m', 940, 416, 40, color, 600, 'right');
    return studio.finish(time, detour ? '43' : '42', title, [first, second], color);
  };
}
