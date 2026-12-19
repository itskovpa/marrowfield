import { buildBody } from '../../src/anatomy/body.mjs';
import { buildRig } from '../../src/anatomy/rig.mjs';
import { somaBinding, somaRig } from '../../src/motion/soma.mjs';
import { walkingView } from '../../src/render/walking.mjs';
import { createStudio, mint, amber } from './studio.mjs';

export function somaStory(recipe, { bodies, trials, hz, rest, axes }) {
  const rig = somaRig(buildRig(buildBody(recipe.body))), bind = somaBinding(rig, bodies, rest, axes);
  const studio = createStudio(), stage = new OffscreenCanvas(1080, 946);
  const view = walkingView(stage, rig);
  const shots = [
    [0, 60, -.52, 'A learned walk', 'ProtoMotions drives 52 joints.', 'Our skin follows the simulation.'],
    [1, 16, 1.22, 'Into a jog', 'The controller reads the body', 'and aims for upcoming poses.'],
    [10, 22, -.52, 'A push mid-step', 'The chest takes a 15 N·s push.', 'The walker regains its stride.'],
    [11, 22, -.52, 'Cut the power', 'Same walk. Motors switch off.', 'Gravity takes over.'],
  ];
  return time => {
    const n = Math.floor(time / 3), [trial, start, yaw, title, ...lines] = shots[n];
    const tick = start + Math.floor((time - 3*n) * hz + 1e-6);
    const frame = trials[trial].frames[tick];
    studio.begin();
    Object.assign(view.camera, { yaw, tilt: .13, zoom: 1.03, guides: false, mode: time < 1 ? 'bones' : 'skin' });
    view.render(bind(frame), 1080, 946);
    studio.context.drawImage(stage, 0, 394);
    const label = n < 2 ? 'MuJoCo   /   30 decisions per second' :
      tick <= 45 ? 'Walking' : n === 3 ? 'Motors off' : tick < 60 ? 'Chest push' : 'Tracking again';
    studio.text(label, 540, 442, 35, n > 1 && tick > 45 ? amber : mint, 600, 'center');
    return studio.finish(time, '47', title, lines, mint);
  };
}
