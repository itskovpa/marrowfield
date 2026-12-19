import { buildBody } from '../../src/anatomy/body.mjs';
import { buildRig } from '../../src/anatomy/rig.mjs';
import { passingTrial } from '../../src/training/passing.mjs';
import { passView } from '../../src/render/passing.mjs';
import { createStudio, mint, amber } from './studio.mjs';

export function passStory(recipe) {
  const body = buildBody(recipe.body), studio = createStudio();
  const stage = new OffscreenCanvas(1080, 900), view = passView(stage, buildRig(body));
  const cuts = [
    ['Walking straight', 'The target is 60 cm right.', 'Orange traces the miss.'],
    ['A different step', 'The target stays put.', 'Watch the left foot adjust.'],
    ['The aimed pass', 'Same ball. Same target.', 'The walker aims with the foot.'],
    ['A heavier ball', 'Same approach with 12 kg.', 'The ball takes longer to arrive.'],
  ];
  let shot, trial;
  return time => {
    const index = Math.floor(time / 3), phase = time % 3, close = index === 1;
    const rate = close ? .2 : .8, begin = close ? 2.71 : index === 3 ? 2.9 : 1.94;
    const tick = Math.round((begin + phase * rate) * 240);
    if (shot !== index || trial.result.tick > tick) {
      shot = index;
      trial = passingTrial(body, { aimed: index !== 0, kg: index === 3 ? 12 : .7 });
      view.attach(trial);
    }
    const { result, ball } = trial;
    view.advance(tick - result.tick);
    Object.assign(view.camera, close ? { yaw: -1.78, tilt: .44, zoom: 2.03, focusY: .35 } :
      { yaw: 2.18, tilt: .76, zoom: .99, focusY: .8 });
    view.draw(1080, 900, 1, close ? { x: .07, y: .28, z: 1.21 } : null);
    studio.begin();
    studio.context.drawImage(stage, 0, 446);
    const color = index === 0 || index === 3 ? amber : mint;
    const [title, first, second] = cuts[index];
    const crossing = result.crossing;
    const label = crossing ? 'Off center   ' + (Math.abs(crossing.error) * 100).toFixed(1) + ' cm' :
      'Ball   ' + Math.hypot(...ball.velocity).toFixed(2) + ' m/s';
    studio.text(ball.kg + ' kg    /    ' + rate + '×', 86, 416, 40, color);
    studio.text(label, 940, 416, 40, color, 600, 'right');
    return studio.finish(time, '40', title, [first, second], color);
  };
}
