import { buildBody } from '../../src/anatomy/body.mjs';
import { buildRig } from '../../src/anatomy/rig.mjs';
import { fallSurface } from '../../src/anatomy/walking.mjs';
import { locomotion } from '../../src/motion/locomotion.mjs';
import { walkingView } from '../../src/render/walking.mjs';
import { createStudio, mint, amber } from './studio.mjs';

export function walkingStory(recipe) {
  const studio = createStudio(), rig = buildRig(buildBody(recipe.body));
  const stage = new OffscreenCanvas(1080, 960), view = walkingView(stage, rig, recipe.cycle);
  const state = locomotion(rig.body, 240, fallSurface(rig, recipe.cycle));
  const titles = [
    ['First steps', 'Each foot stays planted', 'until the heel lifts.'],
    ['Weight shift', 'Watch the ground forces', 'pass from foot to foot.'],
    ['Turning', 'The next step changes', 'where the body goes.'],
    ['Side push', 'A sideways push to the chest.', 'One step catches the fall.'],
  ];
  let last = -1, tick = 0;
  return time => {
    const shot = Math.floor(time / 3), phase = time % 3;
    const target = Math.round((phase + (shot === 3 ? 0 : 0.86)) * 240);
    if (shot !== last || target < tick) {
      state.reset();
      if (shot < 3) state.steer(shot === 2 ? 0.83 : 1, shot === 2 ? 0.72 : 0);
      last = shot;
      tick = 0;
    }
    while (tick < target) {
      if (shot === 3 && tick === 170) state.push(32, 0);
      state.step();
      tick++;
    }
    studio.begin();
    view.camera.yaw = [1.32 - 0.21 * phase, -0.18 + 0.1 * phase, -0.85, 0.18][shot];
    view.camera.tilt = [0.18, 0.37, 0.8, 0.23][shot];
    view.camera.guides = shot !== 0;
    view.camera.zoom = shot === 2 ? 1.04 : 1.12;
    view.render(state, 1080, 960);
    studio.context.drawImage(stage, 0, 385);
    if (shot === 1) {
      const load = [0, 0];
      for (const point of state.support.points) load[point.side] += point.normal;
      for (const [index, color] of [mint, amber].entries()) {
        const column = index ? 92 : 946;
        const length = load[index] * 0.52;
        studio.context.fillStyle = '#354849';
        studio.context.fillRect(column, 615, 38, 510);
        studio.context.fillStyle = color;
        studio.context.fillRect(column, 1125 - length, 38, length);
        studio.text(index ? 'Right' : 'Left', column + 19, 1185, 37, color, 600, 'center');
      }
    }
    if (shot === 3 && tick >= 170 && tick < 380) studio.text('32 N·s', 90, 534, 48, amber);
    const [title, ...lines] = titles[shot];
    return studio.finish(time, '24', title, lines, shot % 2 ? mint : amber);
  };
}
