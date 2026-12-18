import { buildBody } from '../../src/anatomy/body.mjs';
import { buildRig } from '../../src/anatomy/rig.mjs';
import { balanceController } from '../../src/motion/balance.mjs';
import { balanceView } from '../../src/render/balance.mjs';
import { createStudio, mint, amber } from './studio.mjs';

export function balanceStory(recipe) {
  const studio = createStudio(), rig = buildRig(buildBody(recipe.body));
  const stage = new OffscreenCanvas(1080, 960), view = balanceView(stage, rig);
  const cuts = [
    ['No support', 'Turn off joint control.', 'Gravity takes over.'],
    ['One target', 'Reach with the right hand.', 'Watch the hips move back.'],
    ['No step', 'A push at the chest.', 'No recovery step allowed.'],
    ['One step', 'Same push. Same body.', 'This time it can step.'],
  ];
  let state, last = -1, tick;
  return time => {
    const shot = Math.floor(time / 3), target = Math.round((time % 3) * 240);
    if (shot !== last || target < tick) {
      state = balanceController(rig.body, 240, recipe.timing);
      state.target = { z: 0.5, y: 0.82 };
      last = shot;
      tick = 0;
    }
    while (tick < target) {
      if (tick === 120) {
        if (shot === 0) state.active = false;
        else if (shot === 1) state.reaching = true;
        else {
          state.stepping = shot === 3;
          state.push(32);
        }
      }
      if (shot === 1 && tick === 505) state.reaching = false;
      state.step();
      tick++;
    }
    studio.begin();
    view.render(state, 1080, 960, 1, 'skin', true, false, shot === 1);
    studio.context.drawImage(stage, 0, 385);
    if (shot >= 2 && tick >= 120 && tick < 320) studio.text('32 N·s', 90, 534, 48, amber);
    const [title, ...lines] = cuts[shot];
    return studio.finish(time, '23', title, lines, shot % 2 ? mint : amber);
  };
}
