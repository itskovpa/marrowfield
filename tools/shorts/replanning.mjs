import { articulatedBody } from '../../src/anatomy/articulation.mjs';
import { buildBody } from '../../src/anatomy/body.mjs';
import { buildRig } from '../../src/anatomy/rig.mjs';
import { navigationView, routeView } from '../../src/render/navigation.mjs';
import { trainedBypass } from '../../src/training/corridor.mjs';
import { changingGate } from '../../src/training/gates.mjs';
import { createStudio, mint, amber } from './studio.mjs';

export function replanningStory(recipe, before) {
  const rig = buildRig(buildBody(recipe.body)), studio = createStudio();
  const stage = new OffscreenCanvas(1080, 1000), view = navigationView(stage, rig);
  const old = routeView(stage, rig), scene = changingGate('redirect');
  const replay = articulatedBody(rig.body);
  const cuts = [
    ['The gate moves', 'The opening changes sides.', 'The old route is blocked.'],
    ['Brake first', 'The gate switches again.', 'Now the walker stops short.'],
    ['Step sideways', 'The right foot leads.', 'The left foot follows.'],
    ['Through the gap', 'The walker clears the gate', 'and heads for the center line.'],
  ];
  let previous = -1;
  return time => {
    const index = Math.floor(time / 3), phase = time % 3;
    const rate = [1.25, 1.25, 1.5, 1.75][index];
    const t = [4.5, 4.5, 8.5, 13.95][index] + rate * phase;
    const camera = { yaw: [2.91, 2.91, 3.14, 3.72][index], tilt: [.61, .61, .56, .8][index],
      zoom: [.56, .56, .72, .6][index], ahead: [1, 1, .52, .69][index] };
    let label;
    if (!index) {
      // Reconstruct the recorded pose on a display-only articulated body.
      const i = Math.min(before.frames.length - 1, Math.round(30 * t));
      const frame = before.frames[i];
      replay.q.set(frame.q);
      Object.assign(replay.rotation, frame.rotation);
      replay.locate();
      scene.tick(before.frames[i - 1].time);
      Object.assign(old.camera, camera);
      old.render(replay, before.origin, scene.boxes, scene.lane.distance, 1080, 1000);
      label = i === before.frames.length - 1 ? 'Before   /   Blocked' : 'Before';
    } else {
      if (previous < 3 || previous > time) view.reset(0, 'walk', 'redirect', trainedBypass);
      Object.assign(view.camera, camera);
      const s = view.draw(t, 1080, 1000);
      label = index === 2 ? 'Offset   ' + s.offset.toFixed(2) + ' m' :
        (index === 1 ? 'After   /   ' : 'Speed   ') + s.speed.toFixed(2) + ' m/s';
    }
    previous = time;
    studio.begin();
    studio.context.drawImage(stage, 0, 90, 1080, 910, 0, 446, 1080, 910);
    const color = index ? mint : amber;
    studio.text(label, 86, 416, 40, color);
    studio.text(rate + '× speed', 940, 416, 40, color, 600, 'right');
    const [title, ...lines] = cuts[index];
    return studio.finish(time, '38', title, lines, color);
  };
}
