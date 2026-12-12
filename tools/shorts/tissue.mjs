import { framesAt, radians } from '../../examples/pose.mjs';
import { compose, rotate, transform } from '../../src/geometry/frame.mjs';
import { downwardForce, inScope } from '../../src/physics/field.mjs';
import { anatomyLayers } from '../../src/render/layers.mjs';
import { createRaster } from '../../src/render/raster.mjs';
import { createStudio, ease, amber, mint, coral, paper } from './studio.mjs';

function study(session, render, arm) {
  const canvas = document.createElement('canvas');
  canvas.width = 1800;
  canvas.height = 1000;
  const context = canvas.getContext('2d');
  context.fillStyle = '#0e2022';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = paper;
  context.font = '600 42px Segoe UI';
  context.fillText(session.rig.body.humerus ? 'Marrowfield   /   Landmark fit' : 'Marrowfield   /   Muscle lift', 52, 70);
  context.font = '26px Segoe UI';
  context.fillStyle = mint;
  context.textAlign = 'right';
  const { frame } = session.recipe.workbench;
  const { focus } = session.contraction;
  context.fillText(`Left palm   ${session.recipe.field.downN} N      /      Elbow   ${(focus.angle[frame] / radians).toFixed(1)}°      /      ${session.lift.times[frame].toFixed(2)} s`, 1748, 66);
  const layer = new OffscreenCanvas(720, 1480), raster = createRaster(layer);
  const frames = framesAt(session);
  const layers = [['bones', 'Skeleton', '206 proxy bones'], ['ligaments', 'Ligaments', 'Gold under tension'],
    ['muscles', 'Muscle & tendon', `${focus.muscles[0].force[frame].toFixed(0)} N biceps tension`],
    ['fascia', 'Fascia', 'Gold shows motion'], ['skin', 'Coupled skin', '14 simplified joints']];
  for (const [index, [name, title, caption]] of layers.entries()) {
    const detail = index > 0 && index < 4;
    const center = index === 1 ? transform(frames[focus.parent], focus.hinge.pivot) :
      detail ? [0.235, 1.24, 0.078] : [-0.022, 0.889, 0];
    const camera = rotate([0, 1, 0], (detail ? 83 : -24) * radians);
    const target = transform(camera, center);
    camera[3] = -target[0];
    camera[7] = -target[1];
    raster.begin(layer.width, layer.height);
    const zoom = index === 1 ? 6320 : detail ? 2410 : 745;
    const draw = (mesh, frame, color) => raster.draw(mesh, compose(camera, frame), zoom, color, 1);
    render(draw, frames, frame, name, detail ? arm : session.rig.parts);
    raster.finish();
    const left = index * 360;
    context.fillStyle = index % 2 ? '#1b3435' : '#162d30';
    context.fillRect(left, 112, 360, 740);
    context.drawImage(layer, left, 112, 360, 740);
    context.textAlign = 'center';
    context.font = '600 32px Segoe UI';
    context.fillStyle = paper;
    context.fillText(title, left + 180, 917);
    context.font = '24px Segoe UI';
    context.fillStyle = '#afc9c6';
    context.fillText(caption, left + 180, 956);
  }
  return canvas;
}

export function tissueStory(session, still) {
  const { rig, contraction, recipe } = session;
  const render = anatomyLayers(rig, contraction);
  const { focus } = contraction;
  const arm = rig.parts.filter(part => part.side === focus.side && ['arm', 'hand'].includes(part.area));
  if (still) return () => study(session, render, arm);
  const studio = createStudio();
  return time => {
    studio.begin();
    const frame = Math.round(time * 30);
    const frames = framesAt(session, frame);
    const elbow = transform(frames[focus.parent], focus.hinge.pivot);
    const view = time < 3 ? studio.view(elbow, 4680, 62 + time * 10) :
      time < 9 ? studio.view([0.245, 1.235, 0.15], 1560, 90 - 38 * ease(time, 3, 9)) :
        studio.view([0, 0.886, 0], 455, -42 + 62 * ease(time, 9, 12), 0, 4);
    const layer = time < 0.7 ? 'bones' : time < 3 ? 'ligaments' : time < 6 ? 'muscles' : time < 9 ? 'fascia' : 'skin';
    render((mesh, matrix, color) => view.draw(mesh, matrix, color), frames, frame, layer, time < 9 ? arm : rig.parts);
    view.paint();
    if (time < 3) return studio.finish(time, '06', 'Inside the elbow', ['Ligaments only pull.', 'Gold means tension.'], amber);
    if (time < 6) return studio.finish(time, '06', 'Muscles pull', [`${recipe.field.downN} N load at the palm.`,
      `${focus.muscles[0].force[frame].toFixed(0)} N in the biceps.`], coral);
    if (time < 9) return studio.finish(time, '06', 'Fascia shifts', ['Muscle volume stays fixed.', 'Gold shows tissue motion.'], mint);
    return studio.finish(time, '06', 'Skin follows', ['14 simplified joints.', 'No motor on the elbow.'], mint);
  };
}

export function calibrationStory(session) {
  const { rig, contraction, recipe, lift } = session;
  const { focus } = contraction;
  const biceps = focus.muscles.find(unit => unit.name === 'Biceps');
  const { field } = recipe;
  if (!inScope(recipe.actor, field) || field.startS !== 1.5 || field.endS !== 3.25 || !field.downN ||
      !biceps || Math.max(...biceps.force) > biceps.maxN) throw new Error('Review calibration captions');
  const render = anatomyLayers(rig, contraction);
  const arm = rig.parts.filter(part => part.side === focus.side && ['arm', 'hand'].includes(part.area));
  const studio = createStudio();
  return time => {
    studio.begin();
    const frame = Math.round(time * 30);
    const frames = framesAt(session, frame);
    const load = downwardForce(field, lift.times[frame]);
    const closing = time >= 9;
    const view = time < 3 ? studio.view([0.228, 1.29, 0.06], 2700, 15 + 60 * ease(time, 0, 3)) :
      closing ? studio.view([0, 0.884, 0], 455, -42 + 62 * ease(time, 9, 12)) :
        studio.view([0.245, 1.23, 0.185], 1460, 87 - 34 * ease(time, 3, 9));
    render((mesh, matrix, color) => view.draw(mesh, matrix, color), frames, frame, closing ? 'skin' : 'muscles', closing ? rig.parts : arm);
    view.paint(!closing);
    if (closing) {
      studio.text('Arm26  /  OpenSim Development Team  /  CC BY 3.0', 86, 1622, 31, mint);
      return studio.finish(time, '08', 'The same lift', ['Muscle forces move the rig.', 'The skin follows.'], mint);
    }
    const tension = biceps.force[frame];
    studio.text(`Biceps tension   ${tension.toFixed(0)} N`, 86, 433, 46, amber);
    studio.text(`${biceps.maxN.toFixed(0)} N reference`, 904, 433, 36, mint, 500, 'right');
    studio.context.fillStyle = '#465957';
    studio.context.fillRect(86, 456, 818, 12);
    studio.context.fillStyle = amber;
    studio.context.fillRect(86, 456, 818 * tension / biceps.maxN, 12);
    if (time < 3) {
      const start = transform(frames[focus.parent], biceps.path.fixed);
      const end = transform(frames[`${focus.side}:radius`], biceps.path.moving);
      const middle = start.map((value, index) => value + 0.4 * (end[index] - value));
      studio.label('Biceps', view.point(middle), 890, 785, amber);
      return studio.finish(time, '08', 'How hard to pull?', ['Two biceps heads in Arm26.', 'One actuator in our rig.']);
    }
    return studio.finish(time, '08', load ? 'Under load' : 'Load released', [load ? `${load} N pushing on the palm.` : 'The palm is free again.',
      `Elbow bend: ${(focus.angle[frame] / radians).toFixed(1)}°`], load ? amber : mint);
  };
}
