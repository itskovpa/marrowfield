import { framesAt, handStudy } from '../../examples/pose.mjs';
import { poseRig } from '../../src/anatomy/pose.mjs';
import { compose, rotate, transform } from '../../src/geometry/frame.mjs';
import { anatomyLayers } from '../../src/render/layers.mjs';
import { createRaster } from '../../src/render/raster.mjs';
import { amber, createStudio, mint, paper } from './studio.mjs';

export function muscleStory(session, still) {
  const { rig, contraction } = session;
  const before = anatomyLayers(rig, contraction, []), after = anatomyLayers(rig, contraction);
  const frame = 180, pose = framesAt(session, frame);
  if (still) return () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1440;
    canvas.height = 1260;
    const context = canvas.getContext('2d');
    context.fillStyle = '#0e2022';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.font = '600 37px Segoe UI';
    context.fillStyle = paper;
    context.fillText('Marrowfield   /   Muscle paths', 44, 66);
    const layer = new OffscreenCanvas(960, 2080), raster = createRaster(layer);
    for (const [index, title] of ['Reduced model', 'Added paths · front', 'Added paths · back'].entries()) {
      const view = rotate([0, 1, 0], index === 2 ? Math.PI - 0.13 : -0.13);
      view[7] = -0.89;
      const render = index ? after : before;
      raster.begin(layer.width, layer.height);
      render((mesh, matrix, color) => raster.draw(mesh, compose(view, matrix), 1090, color, 1), pose, frame, 'muscles');
      raster.finish();
      context.fillStyle = index === 1 ? '#203e40' : '#193235';
      context.fillRect(480 * index, 100, 480, 1040);
      context.drawImage(layer, 480 * index, 100, 480, 1040);
      context.font = '600 28px Segoe UI';
      context.fillStyle = index ? mint : amber;
      context.fillText(title, 480 * index + 44, 1207);
    }
    return canvas;
  };
  const studio = createStudio(), moving = anatomyLayers(rig);
  const arm = rig.parts.filter(part => part.side === 'left' && ['arm', 'hand'].includes(part.area));
  return time => {
    studio.begin();
    const shot = Math.floor(time / 3), phase = time % 3;
    const current = shot === 3 ? poseRig(rig, { left: handStudy(phase, rig.body) }) : shot === 2 ? framesAt(session, Math.round(phase * 60)) : pose;
    const render = [before, after, after, moving][shot];
    const view = shot < 2 ? studio.view([0, 1.3, 0], 1020, -18 + phase * 12) :
      shot === 2 ? studio.view([0, 1.28, 0], 1040, 158 + phase * 13) :
        studio.view(transform(current['left:hand'], [0.008, -rig.body.forearmM - 0.04, 0.015]), 2860, 4 + phase * 13, 177, 9);
    render((mesh, matrix, color) => view.draw(mesh, matrix, color), current, shot === 2 ? Math.round(phase * 60) : frame, 'muscles', shot === 3 ? arm : rig.parts);
    view.paint();
    const [title, ...lines] = [
      ['Before', 'The elbows could lift.', 'The chest was still bare.'],
      ['Across the chest', 'The pectorals fan out', 'from arm to breastbone.'],
      ['Around the back', 'The new paths change', 'shape as the arms move.'],
      ['Into the fingers', 'Follow the ivory tendons', 'as the fingers curl.'],
    ][shot];
    return studio.finish(time, '22', title, lines, shot ? mint : amber);
  };
}
