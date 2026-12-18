import { compose, rotate } from '../geometry/frame.mjs';
import { standingFrames } from '../anatomy/standing.mjs';
import { anatomyLayers } from './layers.mjs';
import { createRaster } from './raster.mjs';

export function balanceView(canvas, rig) {
  const context = canvas.getContext('2d');
  const layer = new OffscreenCanvas(1, 1), raster = createRaster(layer);
  const draw = anatomyLayers(rig);
  const mint = '#85e4cd', amber = '#ffb677', ink = '#112425';
  let origin, floor, scale;
  const handPlane = 0.12 * rig.body.elbow[0];
  function line(start, end, color, width = 1) {
    context.beginPath();
    context.moveTo(...start);
    context.lineTo(...end);
    context.strokeStyle = color;
    context.lineWidth = width;
    context.stroke();
  }
  function dot(horizontal, vertical, radius, color) {
    context.beginPath();
    context.arc(horizontal, vertical, radius, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
  }
  function target(horizontal, vertical) {
    return { z: (horizontal - origin) / scale + handPlane, y: (floor - vertical) / scale };
  }
  function render(state, width, height, density, mode, guides, captions = true, showTarget = true) {
    const { model, side } = state, { com, contacts } = model;
    const pixels = Math.round(width * density), rows = Math.round(height * density);
    if (canvas.width !== pixels || canvas.height !== rows) {
      canvas.width = pixels;
      canvas.height = rows;
    }
    context.setTransform(density, 0, 0, density, 0, 0);
    context.clearRect(0, 0, width, height);
    scale = Math.min(width / 2.45, height / 2.27);
    floor = height * 0.88;
    const center = 0.18 + Math.max(0, com.z - 0.55) + Math.min(0, com.z + 0.25);
    origin = width / 2 - center * scale;
    const horizontal = value => origin + value * scale;
    const vertical = value => floor - value * scale;
    for (let index = 0; index <= 8; index++) {
      const row = vertical(index / 4);
      line([0, row], [width, row], index ? '#a0d4cb13' : '#9db9b8');
      if (captions && index && index % 2 === 0 && row > 50) {
        context.font = '12px Segoe UI, sans-serif';
        context.fillStyle = '#9fb7b5';
        context.fillText(index / 4 + ' m', 15, row - 5);
      }
    }
    for (let column = horizontal(state.travel) % (scale / 4); column < width; column += scale / 4) {
      line([column, floor], [column - scale * 0.09, height], '#a0d4cb25');
      line([column, floor], [column, floor + 5], '#a0d4cb88');
    }
    const facing = side === 'right' ? 1 : -1;
    const view = rotate([0, 1, 0], Math.PI / 2);
    view[0] = 0.12 * facing;
    view[10] = 0.12;
    view[2] = 1;
    view[8] = -facing;
    view[3] = -center;
    view[7] = (height / 2 - floor) / scale;
    raster.begin(pixels, rows);
    draw((mesh, matrix, color) => raster.draw(mesh, compose(view, matrix), scale * density, color, 1),
      standingFrames(rig, state), 0, mode);
    raster.finish();
    context.drawImage(layer, 0, 0, width, height);
    if (guides) {
      const column = horizontal(com.z), row = vertical(com.y);
      context.setLineDash([4, 5]);
      line([column, row], [column, floor], mint, 1.5);
      context.setLineDash([]);
      dot(column, row, 8, ink);
      dot(column, row, 5, mint);
      for (let index = 0; index < 4; index++) {
        const site = contacts[index];
        if (site.normalNs < 0.02) continue;
        const start = horizontal(site.z + (index < 2 ? 1 : -1) * 0.012 * facing);
        const length = Math.min(scale * 0.4, site.normalNs / state.dt / 2200 * scale);
        const end = floor - length;
        line([start, floor], [start, end], mint, 2);
        line([start - 4, end + 6], [start, end], mint, 2);
        line([start + 4, end + 6], [start, end], mint, 2);
      }
      if (captions) {
        context.fillStyle = mint;
        context.font = '13px Segoe UI, sans-serif';
        context.textAlign = 'right';
        line([column - 9, row], [column - 46, row], mint);
        context.fillText('Mass center', column - 51, row + 4);
        context.textAlign = 'left';
      }
    }
    if (showTarget && !state.fallen && state.active) {
      const hand = model.hands[side === 'left' ? 0 : 1];
      const column = horizontal(state.target.z - handPlane), row = vertical(state.target.y);
      const palm = [horizontal(hand.z - handPlane), vertical(hand.y)];
      if (state.reaching) {
        context.setLineDash([4, 5]);
        line(palm, [column, row], amber);
        context.setLineDash([]);
      }
      dot(...palm, state.kg ? 8 + state.kg : 4, amber);
      context.strokeStyle = amber;
      context.beginPath();
      context.arc(column, row, 14, 0, 2 * Math.PI);
      context.lineWidth = 2;
      context.stroke();
      dot(column, row, 3, amber);
      if (captions) {
        context.fillStyle = amber;
        context.font = '600 13px Segoe UI, sans-serif';
        context.textAlign = 'center';
        context.fillText('Target', column, row - 32);
        context.textAlign = 'left';
      }
    }
  }
  return { render, target };
}
