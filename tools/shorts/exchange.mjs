import { buildBody } from '../../src/anatomy/body.mjs';
import { buildRig } from '../../src/anatomy/rig.mjs';
import { exchange } from '../../src/training/exchange.mjs';
import { sharedTrial } from '../../src/training/shared.mjs';
import { worldFrames } from '../../src/render/shared.mjs';
import { walkingView } from '../../src/render/walking.mjs';
import { createStudio, mint, amber } from './studio.mjs';

export function exchangeStory(recipe) {
  const body = buildBody(recipe.body), rig = buildRig(body), studio = createStudio();
  const stage = new OffscreenCanvas(1080, 900), view = walkingView(stage, rig);
  const cuts = [
    ['One shared ball', 'Two walkers approach.', 'Both can move the same ball.', 1.65, 1],
    ['First touch', 'Watch the left foot.', 'The ball starts at rest.', 2.82, .15],
    ['The return', 'A second foot strikes.', 'The ball changes direction.', 3.76, .15],
    ['Two contacts', 'Both walkers come to rest.', 'The ball keeps rolling.', 3.68, .85],
  ];
  let trial, trail;
  function ground(ctx, project) {
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    for (const color of [mint, amber]) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      for (const [x, z, tint] of trail) if (tint === color) ctx.lineTo(...project(x, .005, z));
      ctx.stroke();
    }
    ctx.restore();
  }
  return time => {
    const index = Math.floor(time / 3), close = index === 1 || index === 2;
    const [title, first, second, begin, rate] = cuts[index];
    const target = Math.round((begin + time % 3 * rate) * 240);
    if (!trial || target < trial.result.tick) {
      const scene = exchange();
      trial = sharedTrial(body, scene, scene.routes);
      trail = [];
    }
    const { actors, result, touches, field: { prop } } = trial;
    while (result.tick < target && result.status === 'moving') {
      trial.advance(Math.min(target - result.tick, 4 - result.tick % 4));
      if (result.tick % 4 === 0 && touches.length) {
        trail.push([prop.position[0], prop.position[2], touches.length === 1 ? mint : amber]);
      }
    }
    const color = index < 2 ? mint : amber;
    const focus = index === 1 ? 1.3 : 3.40;
    const mass = { x: .1, y: .9, z: close ? focus : index === 0 ? 2.75 : 2.33 };
    const cast = actors.map(a => worldFrames(rig, a));
    Object.assign(view.camera, { guides: false, yaw: close ? 1.34 : 1.85,
      tilt: close ? .43 : .49, zoom: close ? 1.8 : index === 0 ? .48 : .74, focusY: close ? .36 : .85 });
    view.render({ mass, prop, feet: [], drawGround: ground, cast }, 1080, 900);
    studio.begin();
    studio.context.drawImage(stage, 0, 446);
    studio.text('240 Hz    /    ' + rate + '×', 86, 416, 40, color);
    studio.text('Ball   ' + Math.hypot(...prop.velocity).toFixed(2) + ' m/s', 940, 416, 40, color, 600, 'right');
    return studio.finish(time, '41', title, [first, second], color);
  };
}
