import { compose, rotate, transform } from '../geometry/frame.mjs';
import { walkingFrames } from '../anatomy/walking.mjs';
import { anatomyLayers } from './layers.mjs';
import { createRaster } from './raster.mjs';
import { drawObstacle } from './obstacles.mjs';
import { drawSphere } from './sphere.mjs';

export const footColors = ['#84e1cb', '#ffb578'];

export function walkingView(canvas, rig, cycle) {
  const context = canvas.getContext('2d');
  const layer = new OffscreenCanvas(1, 1), raster = createRaster(layer);
  const draw = anatomyLayers(rig);
  const camera = { yaw: 0.85, tilt: 0.28, zoom: 1, guides: true, mode: 'skin' };
  let scale, centerX, centerY, view;
  function project(across, height, forward) {
    const [horizontal, vertical] = transform(view, [across, height, forward]);
    return [centerX + scale * horizontal, centerY - scale * vertical];
  }
  function path(points, color, width = 1, fill = null) {
    context.beginPath();
    for (const point of points) context.lineTo(...point);
    if (fill) {
      context.closePath();
      context.fillStyle = fill;
      context.fill();
    }
    context.lineWidth = width;
    context.strokeStyle = color;
    context.stroke();
  }
  function dot(point, radius, color) {
    context.beginPath();
    context.arc(...point, radius, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
  }
  function print(foot, index, active) {
    const sine = Math.sin(foot.yaw), cosine = Math.cos(foot.yaw);
    const points = [[-0.037, -0.06], [0.037, -0.06], [0.054, 0.113], [0.034, 0.184], [-0.037, 0.18], [-0.054, 0.11]];
    const color = footColors[index];
    path(points.map(([across, along]) => project(foot.x + across * cosine + along * sine, 0,
      foot.z - across * sine + along * cosine)), color + (active ? 'dd' : '48'), 1.5, color + (active ? '50' : '17'));
  }
  function render(state, width, height, density = 1) {
    const pixels = Math.round(width * density), rows = Math.round(height * density);
    if (!pixels || !rows) return;
    if (canvas.width !== pixels || canvas.height !== rows) {
      canvas.width = pixels;
      canvas.height = rows;
    }
    context.setTransform(density, 0, 0, density, 0, 0);
    context.clearRect(0, 0, width, height);
    const { mass, support } = state;
    const lift = state.aerial?.focus ?? 0;
    scale = Math.min(width / 1.94, height / (2.45 + .62 * lift)) * camera.zoom;
    centerX = width / 2;
    centerY = height / 2;
    view = compose(rotate([1, 0, 0], camera.tilt), rotate([0, 1, 0], camera.yaw));
    const focus = camera.focusY ?? Math.min(0.85, mass.y + 0.32) + .27 * lift + .14 * (state.running?.lift ?? 0);
    const origin = transform(view, [mass.x, focus, mass.z]);
    // Fit optional world-space sites and their bounding radii in the
    // orthographic view. Keep the ordinary follow camera unchanged.
    if (state.fit?.length) {
      let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
      for (const [point, radius] of state.fit) {
        const [u, v] = transform(view, point);
        left = Math.min(left, u - radius);
        right = Math.max(right, u + radius);
        bottom = Math.min(bottom, v - radius);
        top = Math.max(top, v + radius);
      }
      scale = camera.zoom * Math.min(width / (right - left), height / (top - bottom));
      origin[0] = (left + right) / 2;
      origin[1] = (bottom + top) / 2;
    }
    for (let axis = 0; axis < 3; axis++) view[axis * 4 + 3] = -origin[axis];
    const across = Math.floor(mass.x), forward = Math.floor(mass.z);
    const shade = context.createLinearGradient(0, height * 0.12, 0, height * 0.95);
    shade.addColorStop(0, '#9ccabc00');
    shade.addColorStop(1, '#9ccabc48');
    for (let tick = -24; tick <= 24; tick++) {
      const column = across + tick / 2, row = forward + tick / 2;
      path([project(column, 0, forward - 12), project(column, 0, forward + 12)], shade);
      path([project(across - 12, 0, row), project(across + 12, 0, row)], shade);
    }
    state.drawGround?.(context, project, scale);
    if (state.lane) {
      const { x, z, distance, halfWidth } = state.lane;
      const mark = (side, p) => project(x + side, 0, z + p);
      for (const edge of [-halfWidth, halfWidth]) {
        path([mark(edge, -1), mark(edge, distance + 1)], '#b3d2c995', 2);
      }
      for (let p = 0; p < distance; p += .65) path([mark(0, p), mark(0, p + .28)], '#b3d2c97a', 2);
      path([mark(-halfWidth, distance), mark(halfWidth, distance)], '#85e4cd', 4);
    }
    if (camera.guides && !state.actionFrames) {
      for (const foot of state.trail) print(foot, foot.index, false);
      if (support.hull.length) {
        path(support.hull.map(point => project(point.x, 0, point.z)), '#d3ecdf8c', 1, '#d3ecdf1a');
      }
    }
    for (const [index, foot] of state.feet.entries()) {
      if (state.fallen || state.actionFrames) break;
      const shadow = project(foot.x, 0, foot.z);
      context.beginPath();
      context.ellipse(...shadow, scale * 0.15, scale * 0.043, 0, 0, Math.PI * 2);
      context.fillStyle = foot.planted ? '#040a0abe' : '#040a0a50';
      context.fill();
      if (camera.guides && foot.planted) print(foot, index, true);
    }
    const cast = state.cast ?? [walkingFrames(rig, state, cycle)];
    const prop = state.prop ?? state.contacts?.prop;
    if (state.actionFrames || state.fallen || state.lane || prop || state.cast) {
      const { body } = rig;
      const shadeAt = (x, z, radius, opacity) => {
        const [u, v] = project(x, 0, z);
        const size = radius * scale, gradient = context.createRadialGradient(u, v, 0, u, v, size);
        gradient.addColorStop(0, 'rgba(0,6,6,' + opacity + ')');
        gradient.addColorStop(1, 'rgba(0,6,6,0)');
        context.save();
        context.translate(0, v);
        context.scale(1, Math.max(0.18, Math.sin(camera.tilt)));
        context.translate(0, -v);
        context.fillStyle = gradient;
        context.fillRect(u - size, v - size, 2 * size, 2 * size);
        context.restore();
      };
      const shadow = (frame, site, radius) => {
        const [x, y, z] = transform(frame, site);
        if (y <= .45) shadeAt(x, z, radius, .6 * (1 - y / .45));
      };
      for (const frames of cast) {
        for (const key of ['left:', 'right:']) {
          shadow(frames[key + 'foot'], body.ankle, 0.17);
          shadow(frames[key + 'foot'], [body.ankle[0], 0.02, 0.15], 0.13);
          shadow(frames[key + 'hand'], [0, -body.forearmM - 0.07, 0], 0.13);
          shadow(frames[key + 'shin'], body.knee, 0.14);
        }
        shadow(frames.pelvis, [0, body.hip[1], 0], 0.32);
        shadow(frames.chest, [0, body.shoulder[1] - 0.12, 0], 0.34);
      }
      if (prop) {
        const [x, y, z] = prop.position;
        const height = Math.max(0, y - prop.radius);
        shadeAt(x, z, prop.radius * (1.45 + height), .76 / (1 + 4 * height));
      }
      if (state.aerial?.support === 'Airborne') {
        const spot = project(mass.x, 0, mass.z);
        context.beginPath();
        context.ellipse(...spot, .25 * scale, .075 * scale, 0, 0, Math.PI * 2);
        context.fillStyle = 'rgba(0,6,6,.22)';
        context.fill();
      }
    }
    raster.begin(pixels, rows);
    if (prop) drawSphere(raster, view, scale * density, prop);
    for (const box of state.control?.field?.boxes ?? []) {
      if (Math.hypot(box.x - mass.x, box.z - mass.z) < 12) drawObstacle(raster, view, scale * density, box);
    }
    for (const frames of cast) {
      draw((mesh, matrix, color) => raster.draw(mesh, compose(view, matrix), scale * density, color, 1),
        frames, 0, camera.mode);
    }
    raster.finish();
    context.drawImage(layer, 0, 0, width, height);
    const event = state.control?.last;
    if (event && state.time - event.time < .8 && !state.actionFrames) {
      const part = state.momentum.parts.find(p => p.name === event.name);
      const [x, y, z] = part.position, s = Math.sin(mass.yaw), c = Math.cos(mass.yaw);
      const length = .32 * state.scale / Math.hypot(event.x, event.z);
      const a = project(x, y, z);
      const b = project(x + length * (c * event.x + s * event.z), y, z + length * (c * event.z - s * event.x));
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const tip = t => [b[0] - 10 * Math.cos(angle + t), b[1] - 10 * Math.sin(angle + t)];
      const color = event.type === 'Move' ? '#95ebd1' : '#ffae69';
      context.globalAlpha = Math.min(1, (.8 - state.time + event.time) * 4);
      path([a, b, tip(.48), b, tip(-.48)], '#162121', 6);
      path([a, b, tip(.48), b, tip(-.48)], color, 3);
      dot(a, 8, '#172121');
      dot(a, 5, color);
      context.globalAlpha = 1;
    }
    if (camera.part && (!state.actionFrames || state.aerial)) {
      const part = state.momentum.parts.find(p => p.name === camera.part);
      const a = project(...part.position);
      const b = project(...part.position.map((x, i) => x + part.velocity[i] * .06));
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      path([a, b], '#102a28', 5);
      path([a, b], '#85e4cd', 2.5);
      if (Math.hypot(b[1] - a[1], b[0] - a[0]) > 10) {
        const head = t => [b[0] - 9 * Math.cos(angle + t), b[1] - 9 * Math.sin(angle + t)];
        path([head(.5), b, head(-.5)], '#85e4cd', 2.5);
      }
      dot(a, 6, '#102a28');
      dot(a, 4, '#85e4cd');
    }
    if (!camera.guides || state.fallen || state.actionFrames) return;
    const [x, y, z] = state.momentum?.center ?? [mass.x, mass.y, mass.z];
    const center = project(x, y, z), base = project(x, 0, z);
    context.setLineDash([4, 5]);
    path([center, base], '#edf8ebcc', 1.4);
    context.setLineDash([]);
    dot(center, 7, '#132121');
    dot(center, 4, '#fff5db');
    dot(base, 3, '#fff5db');
    for (const point of support.points) {
      if (point.normal < 2) continue;
      const begin = project(point.x, 0, point.z);
      const end = project(point.x + point.fx / 2300, point.normal / 2300, point.z + point.fz / 2300);
      path([begin, end], footColors[point.side], 2);
      dot(end, 2.8, footColors[point.side]);
    }
    if (support.points.length) dot(project(support.pressure.x, 0, support.pressure.z), 4, '#ffe08d');
  }
  return { camera, render, project };
}
