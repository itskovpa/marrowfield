import { buildBody } from '../../src/anatomy/body.mjs';
import { buildRig } from '../../src/anatomy/rig.mjs';
import { stance } from '../../src/motion/stance.mjs';
import { walkingView } from '../../src/render/walking.mjs';
import { createStudio, mint, amber, coral } from './studio.mjs';

export function referenceStory(recipe) {
  const rig = buildRig(buildBody(recipe.body)), studio = createStudio();
  const stage = new OffscreenCanvas(1080, 1000), view = walkingView(stage, rig);
  const state = stance(rig, 240), comparison = stance(rig, 240);
  const cuts = [
    ['Same speed', 'Both walk at 0.8 m/s.', 'Watch the head and elbows.', amber],
    ['A longer stride', 'The walk guides the muscles.', 'The soles push on the floor.', mint],
    ['Into a run', 'The chest leans forward.', 'The arms balance the legs.', mint],
    ['Release the drive', 'The same running command.', 'Muscle activation fades.', coral],
  ];
  let shot, tick;
  return time => {
    const index = Math.floor(time / 3), running = index >= 2;
    const target = 840 + Math.round((time % 3) * (index === 2 ? 120 : 240));
    if (shot !== index || target < tick) {
      state.reset();
      state.strength = 1;
      state.reference = index === 0 ? undefined : recipe.cycle;
      state.travelTo(running ? 'run' : 'walk');
      if (!index) {
        comparison.reset();
        comparison.reference = recipe.cycle;
        comparison.travelTo('walk');
      }
      shot = index;
      tick = 0;
    }
    while (tick < target) {
      if (index === 3 && tick === 1020) state.strength = 0;
      state.step();
      if (!index) comparison.step();
      tick++;
    }
    if (index !== 3 && state.bracing) throw new Error('Review reference gait');
    Object.assign(view.camera, { guides: false, zoom: index === 3 ? .85 : 1.12,
      tilt: .13, yaw: running ? 1.19 : .9, mode: 'skin' });
    studio.begin();
    const [title, caption, line, color] = cuts[index];
    if (!index) {
      view.camera.zoom = 1.48;
      view.render(state, 540, 1000);
      studio.context.drawImage(stage, 0, 370);
      view.render(comparison, 540, 1000);
      studio.context.drawImage(stage, 540, 370);
      studio.text('First walk', 270, 425, 42, amber, 600, 'center');
      studio.text('Revised walk', 810, 425, 42, mint, 600, 'center');
      return studio.finish(time, '44', title, [caption, line], color);
    }
    view.render(state, 1080, 1000);
    studio.context.drawImage(stage, 0, 370);
    const force = state.support.points.reduce((sum, p) => sum + p.normal, 0);
    studio.text('Drive ' + Math.round(100 * state.strength) + '%', 86, 425, 42, color);
    studio.text('Foot load ' + Math.round(force) + ' N', 940, 425, 42, color, 600, 'right');
    studio.text(index === 2 ? '0.5×' : '1×', 940, 1320, 36, color, 600, 'right');
    return studio.finish(time, '44', title, [caption, line], color);
  };
}
