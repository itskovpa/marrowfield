import { buildBody } from '../../src/anatomy/body.mjs';
import { buildRig } from '../../src/anatomy/rig.mjs';
import { muscleGait, strideProfiles } from '../../src/motion/muscle-gait.mjs';
import { stance } from '../../src/motion/stance.mjs';
import { stepMetrics } from '../../src/motion/step-metrics.mjs';
import { walkingView } from '../../src/render/walking.mjs';
import { createStudio, mint, amber } from './studio.mjs';

export function heelStory(recipe) {
  const rig = buildRig(buildBody(recipe.body)), studio = createStudio();
  const canvas = new OffscreenCanvas(1080, 1000), view = walkingView(canvas, rig);
  const old = stance(rig, 240), runner = stance(rig, 240);
  const previous = stepMetrics(), current = stepMetrics();
  const knee = runner.muscles.pairs.find(p => p.joint.name === 'left:shin/pitch');
  // Reproduce the reference run from 0fd90d3 on the same body and floor.
  const profile = { ...strideProfiles.run, reference: recipe.cycle, period: .275, roll: .2, lift: .093,
    yawCompensation: .55, yawStiffness: 55, yawDamping: 18, phase: .35,
    armDelay: .39, twist: .75, swing: .72, wait: .08, height: .86 };
  const bend = angle => Math.round(angle * 180 / Math.PI) + '°';
  const shots = [
    ['A higher heel', 'Same target speed, 1.65 m/s.', 'Peak knee bend per step.'],
    ['Inside the stride', 'The knee folds in swing.', 'Watch the left hamstrings.'],
    ['Between steps', 'Both feet leave the floor.', 'Flight time per step.'],
    ['Braking', 'The last steps shorten.', 'Muscles steady the body.'],
  ];
  let tick;
  return time => {
    const shot = Math.floor(time / 3);
    const target = Math.round(240 * (2.55 + Math.min(time, 3) / 2 +
      Math.max(0, Math.min(time - 3, 3)) / 4 + Math.max(0, time - 6)));
    if (tick == null || tick > target) {
      runner.reset();
      old.reset();
      previous.reset();
      current.reset();
      runner.reference = recipe.cycle;
      runner.travelTo('run');
      tick = 0;
    }
    while (tick < target) {
      if (tick === 72) old.travel = muscleGait(old, 'run', 1.65, profile);
      if (tick < 972) {
        old.step();
        previous.sample(old);
      }
      if (tick === 1872) runner.travelTo(null);
      runner.step();
      current.sample(runner);
      tick++;
    }
    if (runner.bracing || old.bracing || (time > 11.8 && Math.abs(runner.mass.vz) > .02)) {
      throw new Error('Review running comparison and braking');
    }
    studio.begin();
    const [title, ...lines] = shots[shot];
    const label = (text, x, color) => studio.text(text, x, 424, 42, color, 600, 'center');
    Object.assign(view.camera, { guides: false, tilt: .1, zoom: shot ? 1.1 : 1.46,
      mode: shot === 1 ? 'muscles' : 'skin', yaw: shot === 3 ? .85 : 1.38 });
    if (!shot) {
      view.render(old, 540, 1000);
      studio.context.drawImage(canvas, 0, 370);
      label('Before  ' + bend(previous.values.knee), 270, amber);
      view.render(runner, 540, 1000);
      studio.context.drawImage(canvas, 540, 370);
      label('Now  ' + bend(current.values.knee), 810, mint);
    } else {
      view.render(runner, 1080, 1000);
      studio.context.drawImage(canvas, 0, 370);
      if (shot === 1) {
        label('Left hamstrings  ' + Math.round(knee.units[0].tensionN) + ' N', 540, mint);
      } else if (shot === 2) label(Math.round(1000 * current.values.flight) + ' ms airborne', 540, mint);
      else label(Math.abs(runner.mass.vz).toFixed(2) + ' m/s forward speed', 540, mint);
    }
    studio.text(['0.5×', '0.25×', '1×', '1×'][shot], 935, 1320, 36, mint, 600, 'right');
    return studio.finish(time, '45', title, lines, mint);
  };
}
