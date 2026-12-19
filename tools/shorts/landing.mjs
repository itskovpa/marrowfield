import { buildBody } from '../../src/anatomy/body.mjs';
import { buildRig } from '../../src/anatomy/rig.mjs';
import { stance } from '../../src/motion/stance.mjs';
import { walkingView } from '../../src/render/walking.mjs';
import { createStudio, mint, amber } from './studio.mjs';

export function landingStory(recipe) {
  const rig = buildRig(buildBody(recipe.body)), studio = createStudio();
  const canvas = new OffscreenCanvas(1080, 1000), view = walkingView(canvas, rig);
  const old = stance(rig, 240), runner = stance(rig, 240, { runningShoes: true });
  const shots = [
    ['Longer strides', 'Same speed, 1.65 m/s.', 'Distance between footfalls.'],
    ['Heel to toe', 'The heel touches first.', 'The knee bends under load.'],
    ['Softer landings', 'Peak vertical floor force', 'in body weights at 240 Hz.'],
    ['Back to full speed', 'Fewer steps per minute.', 'Both feet still leave the floor.'],
  ];
  const step = s => Math.round(100 * (s.trail.at(-1).z - s.trail.at(-2).z)) + ' cm';
  const force = s => s.model.probes.reduce((a, p) => a + p.impulse[1], 0) * 240 / (s.model.com.kg * s.gravity);
  let tick, peak, before;
  return time => {
    const shot = Math.floor(time / 3);
    const target = 840 + Math.round(120 * Math.min(3, time) +
      30 * Math.max(0, Math.min(3, time - 3)) + 120 * Math.max(0, Math.min(3, time - 6)) +
      240 * Math.max(0, time - 9));
    if (tick == null || tick > target) {
      tick = peak = before = 0;
      for (const s of [old, runner]) {
        s.reset();
        s.reference = null;
        s.travelTo('run');
      }
    }
    while (tick < target) {
      old.step();
      runner.step();
      if (++tick >= 720) {
        peak = Math.max(peak, force(runner));
        before = Math.max(before, force(old));
      }
    }
    if (old.bracing || runner.bracing) throw new Error('Review landing trial');
    studio.begin();
    const [title, ...lines] = shots[shot];
    const label = (text, x, color) => studio.text(text, x, 424, 42, color, 600, 'center');
    const compare = shot === 0 || shot === 2;
    Object.assign(view.camera, { guides: false, tilt: .06, zoom: compare ? 1.42 : 1.1,
      mode: shot === 1 ? 'muscles' : 'skin', yaw: shot === 3 ? 1.02 : 1.53 });
    if (compare) {
      view.render(old, 540, 1000);
      studio.context.drawImage(canvas, 0, 370);
      label('Before  ' + (shot ? before.toFixed(2) + '×' : step(old)), 270, amber);
      view.render(runner, 540, 1000);
      studio.context.drawImage(canvas, 540, 370);
      label('Now  ' + (shot ? peak.toFixed(2) + '×' : step(runner)), 810, mint);
    } else {
      view.render(runner, 1080, 1000);
      studio.context.drawImage(canvas, 0, 370);
      label(shot === 1 ? 'Floor force  ' + force(runner).toFixed(2) + '× body weight' :
        (runner.flight ? 'In flight' : runner.feet[0].planted ? 'Left support' : 'Right support'), 540, mint);
    }
    studio.text(['½ speed', '⅛ speed', '½ speed', '1×'][shot], 935, 1320, 36, mint, 600, 'right');
    return studio.finish(time, '46', title, lines, mint);
  };
}
