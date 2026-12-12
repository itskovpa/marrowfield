import { compose, rotate, transform } from '../../src/geometry/frame.mjs';
import { createRaster } from '../../src/render/raster.mjs';
import { radians } from '../../examples/arm.mjs';

export const bone = [248, 231, 197], orange = [255, 139, 62], green = [98, 210, 192];
export const paper = '#fff6e5', amber = '#ffae66', mint = '#85e4cd', coral = '#ff7465';

export function ease(time, start, end) {
  const fraction = Math.max(0, Math.min(1, (time - start) / (end - start)));
  return fraction * fraction * (3 - 2 * fraction);
}

export function createStudio() {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const context = canvas.getContext('2d', { alpha: false });
  const layer = new OffscreenCanvas(1080, 1080);
  const raster = createRaster(layer);
  const background = context.createRadialGradient(510, 850, 0, 510, 850, 940);
  background.addColorStop(0, '#284443');
  background.addColorStop(0.65, '#122425');
  background.addColorStop(1, '#0b1618');
  const image = layer.getContext('2d');
  const masks = [0.048, 0.12].map(start => {
    const mask = image.createLinearGradient(0, 0, 0, 1080);
    mask.addColorStop(start, 'transparent');
    mask.addColorStop(start + 0.08, 'black');
    mask.addColorStop(0.865, 'black');
    mask.addColorStop(0.97, 'transparent');
    return mask;
  });
  const logo = new Path2D('M3 25V8l7 6 6-10 6 10 7-6v17l-7-5-6 8-6-8zM10 14v6m12-6v6M3 8l13 11L29 8');

  function text(value, left, baseline, size, color = paper, weight = 600, align = 'left') {
    context.font = `${weight} ${size}px "Segoe UI", sans-serif`;
    context.letterSpacing = `${-size * 0.024}px`;
    context.textAlign = align;
    context.fillStyle = color;
    context.fillText(value, left, baseline);
  }

  function begin() {
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#b2ecdf35';
    for (let row = 405; row < 1330; row += 45) {
      for (let column = 45; column < 1080; column += 45) context.fillRect(column, row, 2, 2);
    }
  }

  function finish(time, number, title, caption, accent = amber) {
    context.save();
    context.translate(82, 158);
    context.scale(1.7, 1.7);
    context.strokeStyle = amber;
    context.lineWidth = 2;
    context.lineJoin = 'round';
    context.stroke(logo);
    context.restore();
    text('Marrowfield', 154, 199, 40);
    text(`Build log   /   ${number}`, 940, 197, 34, '#a3bbb6', 500, 'right');
    text(title, 82, 333, 88, paper, 700);
    text(caption[0], 85, 1420, 55, paper, 600);
    text(caption[1], 85, 1487, 55, accent, 600);
    context.fillStyle = '#354849';
    context.fillRect(86, 1550, 818, 6);
    context.fillStyle = accent;
    context.fillRect(86, 1550, 818 * time / 12, 6);
    return canvas;
  }

  function view(target, scale, yaw, roll = 0, tilt = 0) {
    const camera = compose(rotate([0, 0, 1], roll * radians),
      compose(rotate([1, 0, 0], tilt * radians), rotate([0, 1, 0], yaw * radians)));
    const center = transform(camera, target);
    camera[3] = -center[0];
    camera[7] = -center[1];
    camera[11] = -center[2];
    raster.begin(1080, 1080);
    function point(position) {
      const [across, up] = transform(camera, position);
      return [540 + scale * across, 850 - scale * up];
    }
    function draw(part, frame, color = bone, offset = [0, 0, 0]) {
      const moved = [...frame];
      for (let axis = 0; axis < 3; axis++) moved[axis * 4 + 3] += offset[axis];
      raster.draw(part, compose(camera, moved), scale, color, 1);
    }
    function paint(withReadout = false) {
      raster.finish();
      image.globalCompositeOperation = 'destination-in';
      image.fillStyle = masks[Number(withReadout)];
      image.fillRect(0, 0, 1080, 1080);
      image.globalCompositeOperation = 'source-over';
      context.drawImage(layer, 0, 310);
    }
    return { point, draw, paint };
  }

  function label(name, [across, up], left, top, color) {
    const sign = left < across ? 1 : -1;
    context.strokeStyle = color;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(left, top + 16);
    context.lineTo(left + sign * 120, top + 16);
    context.lineTo(across, up);
    context.stroke();
    context.beginPath();
    context.arc(across, up, 7, 0, 2 * Math.PI);
    context.fillStyle = '#0b1618';
    context.fill();
    context.stroke();
    text(name, left, top, 40, color, 600, sign > 0 ? 'left' : 'right');
  }

  return { context, text, label, begin, finish, view };
}
