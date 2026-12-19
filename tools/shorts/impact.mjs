import { buildBody } from '../../src/anatomy/body.mjs';
import { buildRig } from '../../src/anatomy/rig.mjs';
import { articulatedFrames } from '../../src/anatomy/articulation.mjs';
import { muscleBalance } from '../../src/motion/muscle-balance.mjs';
import { muscleGait } from '../../src/motion/muscle-gait.mjs';
import { solidSphere } from '../../src/physics/sphere.mjs';
import { sphereContacts } from '../../src/physics/sphere-contact.mjs';
import { walkingView } from '../../src/render/walking.mjs';
import { createStudio, mint, amber } from './studio.mjs';

function strike(body, kg) {
  const actor = muscleBalance(body, 240), { model } = actor;
  const prop = solidSphere({ kg, radius: .12, position: [.098, .12, 1.5] });
  const field = actor.contacts = sphereContacts(prop);
  const forward = () => model.links.reduce((sum, link) => sum + link.kg * link.site.velocity[2], 0);
  let tick = 0, ballImpulse = 0, bodyImpulse = 0;
  function sample(time) {
    const target = Math.round(time * 240);
    if (!tick || target < tick) {
      actor.reset();
      tick = ballImpulse = bodyImpulse = 0;
      for (let i = 0; i < 120; i++) actor.step();
      actor.travel = muscleGait(actor, 'walk');
    }
    while (tick < target) {
      const initial = forward();
      actor.step();
      const floor = model.probes.reduce((sum, p) => sum + p.impulse[2], 0);
      bodyImpulse += forward() - initial - floor;
      ballImpulse += field.fromBody[2];
      tick++;
    }
    if (Math.abs(bodyImpulse + ballImpulse) > 1e-7) throw new Error('Unbalanced strike');
    return { model, prop, bodyImpulse, ballImpulse };
  }
  return sample;
}

export function impactStory(recipe) {
  const rig = buildRig(buildBody(recipe.body)), studio = createStudio();
  const stage = new OffscreenCanvas(1080, 1000), view = walkingView(stage, rig);
  view.camera.guides = false;
  const light = strike(rig.body, .7), heavy = strike(rig.body, 12);
  const cuts = [
    ['A ball in the way', 'The walker takes a normal step.', 'The foot sets the ball rolling.'],
    ['A closer look', 'Watch the seams turn.', 'Friction gives the ball spin.'],
    ['Same stride', 'Only the ball mass changes.', 'The heavier ball moves slower.'],
    ['Forward impulse', 'The ball and the body receive', 'equal and opposite impulses.'],
  ];
  return time => {
    const index = Math.floor(time / 3), phase = time % 3;
    const close = index === 1 || index === 2;
    const rate = close ? .125 : index ? .25 : .5;
    const t = (close ? 2.42 : index ? 2.54 : 1.8) + phase * rate;
    const { model, prop, ballImpulse, bodyImpulse } = (index < 2 ? light : heavy)(t);
    const [x, y, z] = model.com.position;
    Object.assign(view.camera, close ? { yaw: -1.29, tilt: .21, zoom: 2.03, focusY: .36 } :
      { yaw: index ? -1.98 : -1.32, tilt: .22, zoom: .95, focusY: .79 });
    view.render({ mass: { x, y, z: z + (close ? .39 : .29) }, prop, feet: [],
      segmentFrames: articulatedFrames(rig, model) }, 1080, 1000);
    studio.begin();
    studio.context.drawImage(stage, 0, 90, 1080, 910, 0, 446, 1080, 910);
    const color = index < 2 ? mint : amber;
    const speed = Math.hypot(...prop.velocity).toFixed(2);
    const signed = value => (value < -.005 ? '−' : '+') + Math.abs(value).toFixed(2) + ' N·s';
    const left = index === 3 ? 'Ball   ' + signed(ballImpulse) : prop.kg + ' kg    /    ' + rate + '×';
    const right = index === 3 ? 'Body   ' + signed(bodyImpulse) : 'Ball   ' + speed + ' m/s';
    if (index === 3) studio.text(rate + '×', 520, 416, 36, mint, 600, 'center');
    studio.text(left, 86, 416, 40, color);
    studio.text(right, 940, 416, 40, color, 600, 'right');
    const [title, ...lines] = cuts[index];
    return studio.finish(time, '39', title, lines, color);
  };
}
