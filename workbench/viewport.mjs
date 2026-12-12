import { poseArm } from '../src/anatomy/arm.mjs';
import { buildScaffold } from '../src/anatomy/skeleton.mjs';
import { compose, rotate, transform } from '../src/geometry/frame.mjs';
import { createRaster } from '../src/render/raster.mjs';
import { attachment, poseAngle, radians } from '../examples/arm.mjs';

const colors = {
  ivory: [255, 242, 211], copper: [300, 158, 66], context: [144, 166, 162], ghost: [136, 219, 211],
};
const views = { orbit: [48, 9], front: [0, 0], side: [90, 0], top: [0, 90] };
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function extent(mesh, matrix, box) {
  const { positions } = mesh;
  for (let offset = 0; offset < positions.length; offset += 3) {
    const posX = positions[offset], posY = positions[offset + 1], posZ = positions[offset + 2];
    const horizontal = matrix[0] * posX + matrix[1] * posY + matrix[2] * posZ + matrix[3];
    const vertical = matrix[4] * posX + matrix[5] * posY + matrix[6] * posZ + matrix[7];
    box.left = Math.min(horizontal, box.left);
    box.right = Math.max(horizontal, box.right);
    box.bottom = Math.min(vertical, box.bottom);
    box.top = Math.max(vertical, box.top);
  }
}

function labelPoints(context, width, height, labels) {
  context.font = '12px Segoe UI, sans-serif';
  context.textBaseline = 'middle';
  labels.sort((first, second) => first.pos[1] - second.pos[1]);
  let last = -32;
  for (const [index, { pos, name, focus }] of labels.entries()) {
    const [horizontal, vertical] = pos;
    if (horizontal < 0 || horizontal > width || vertical < 0 || vertical > height) continue;
    const measure = context.measureText(name).width;
    const direction = horizontal > width * 0.54 ? -1 : 1;
    const reach = Math.min(108, Math.max(30, width * 0.35 - measure));
    const end = clamp(horizontal + reach * direction, direction === 1 ? 12 : measure + 20,
      direction === 1 ? width - measure - 20 : width - 12);
    const baseline = clamp(vertical - 30 + index * 24, Math.max(16, last + 25), height - 14 - 25 * (labels.length - index - 1));
    last = baseline;
    context.lineWidth = 1;
    context.strokeStyle = focus ? '#ffbc80' : '#a9bab6';
    context.beginPath();
    context.moveTo(horizontal, vertical);
    context.lineTo(horizontal + (end - horizontal) * 0.47, baseline);
    context.lineTo(end, baseline);
    context.stroke();
    context.beginPath();
    context.arc(horizontal, vertical, focus ? 5 : 3.5, 0, Math.PI * 2);
    context.fillStyle = '#172122';
    context.fill();
    context.lineWidth = 1.8;
    context.stroke();
    context.textAlign = direction === 1 ? 'left' : 'right';
    context.fillStyle = focus ? '#ffbf8d' : '#dfebe6';
    context.lineWidth = 4;
    context.strokeStyle = '#182223';
    context.strokeText(name, end + 6 * direction, baseline);
    context.fillText(name, end + 6 * direction, baseline);
  }
}

function line(context, start, end, color) {
  context.beginPath();
  context.strokeStyle = color;
  context.lineWidth = 1.6;
  context.moveTo(...start);
  context.lineTo(...end);
  context.stroke();
}

function compass(context, matrix, width, height) {
  const center = [width - 51, height - 42];
  context.font = 'bold 11px Segoe UI, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  for (const [index, color] of ['#fb9c89', '#99d6ac', '#8dcfee'].entries()) {
    const tip = length => [center[0] + matrix[index] * length, center[1] - matrix[index + 4] * length];
    line(context, center, tip(20), color);
    context.fillStyle = color;
    context.fillText('XYZ'[index], ...tip(30));
  }
}

export function createViewport(canvas, overlay, onPick, onOrbit) {
  const raster = createRaster(canvas);
  const context = overlay.getContext('2d');
  let yaw = 48, pitch = 9, zoom = 1, panX = 0, panY = 0;
  let session, options, scaffold, backdropKey, drag, pending, bounds, lastSide;

  function invalidate(refit = false) {
    if (refit) bounds = null;
    if (!pending) pending = requestAnimationFrame(render);
  }

  function render() {
    pending = undefined;
    if (!session) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const density = Math.min(2, Math.sqrt(1700000 / (width * height)));
    const { arm, recipe, lift } = session;
    const { side, turnDeg, yawDeg, selected, offsets, frame } = recipe.workbench;
    const { body, isolate, marks, axes, compare, marker, animate } = options;
    const includeBody = body && !isolate;
    const view = compose(rotate([1, 0, 0], pitch * radians), rotate([0, 1, 0], yaw * radians * (side === 'left' ? 1 : -1)));
    const projectArm = (angle, active = true) => {
      const current = active ? side : side === 'left' ? 'right' : 'left';
      const frames = poseArm(arm, current, angle, turnDeg * radians, yawDeg * radians);
      for (const key of Object.keys(frames)) frames[key] = compose(view, frames[key]);
      return frames;
    };
    const active = projectArm(poseAngle(session));
    const reference = compare ? projectArm(lift.clip.angle[frame]) : null;
    const opposite = includeBody ? projectArm(0, false) : null;
    const focus = arm.parts.find(part => part.id === selected);
    const visible = part => !isolate || part === focus;
    if (includeBody) {
      const key = `${lift.body.scale}/${lift.body.shoulder[0]}`;
      if (key !== backdropKey) {
        scaffold = buildScaffold(lift.body);
        backdropKey = key;
      }
    }
    if (!bounds) {
      bounds = { left: Infinity, bottom: Infinity, right: -Infinity, top: -Infinity };
      const poses = animate ? [0, 45, 90, 110].map(degrees => projectArm(degrees * radians)) : [active];
      if (includeBody) {
        extent(scaffold, view, bounds);
        poses.push(opposite);
      }
      if (reference) poses.push(reference);
      for (const part of arm.parts) {
        if (visible(part)) for (const pose of poses) extent(part, pose[part.frame], bounds);
      }
    }
    const scale = zoom * Math.min(width * 0.83 / (bounds.right - bounds.left), height * 0.87 / (bounds.top - bounds.bottom));
    const centerX = (bounds.right + bounds.left) / 2 - panX / scale;
    const centerY = (bounds.top + bounds.bottom) / 2 + panY / scale;
    function center(matrix) {
      matrix[3] -= centerX;
      matrix[7] -= centerY;
    }
    for (const pose of [active, reference, opposite]) if (pose) Object.values(pose).forEach(center);
    center(view);
    raster.begin(Math.round(width * density), Math.round(height * density));
    if (reference && Math.abs(lift.clip.angle[frame] - poseAngle(session)) > 0.005) {
      for (const part of arm.parts) {
        if (visible(part) && part.id !== 'humerus') raster.draw(part, reference[part.frame], scale * density, colors.ghost, 0, 100);
      }
      raster.clearDepth();
    }
    if (includeBody) {
      raster.draw(scaffold, view, scale * density, colors.context, 0);
      for (const part of arm.parts) raster.draw(part, opposite[part.frame], scale * density, colors.context, 0);
    }
    for (const [index, part] of arm.parts.entries()) {
      if (visible(part)) raster.draw(part, active[part.frame], scale * density, part === focus ? colors.copper : colors.ivory, index + 1);
    }
    raster.finish();
    if (overlay.width !== canvas.width || overlay.height !== canvas.height) {
      overlay.width = canvas.width;
      overlay.height = canvas.height;
    }
    context.setTransform(density, 0, 0, density, 0, 0);
    context.clearRect(0, 0, width, height);
    function screen(matrix, point) {
      const [horizontal, vertical] = transform(matrix, point);
      return [width / 2 + horizontal * scale, height / 2 - vertical * scale];
    }
    if (axes) {
      context.setLineDash([6, 4]);
      line(context, screen(active.hinge, [-0.095, 0, 0]), screen(active.hinge, [0.095, 0, 0]), '#91e6cc');
      line(context, screen(active.ulna, arm.rotation.pivot), screen(active.ulna, arm.rotation.end), '#8acfff');
      context.setLineDash([]);
    }
    if (marks) {
      const labels = focus.landmarks.map(({ name }, index) => ({
        name, focus: index === marker, pos: screen(active[focus.frame], attachment(focus, index, offsets)),
      }));
      labelPoints(context, width, height, labels);
    }
    compass(context, view, width, height);
  }

  function fit() {
    panX = panY = 0;
    zoom = 1;
    invalidate(true);
    onOrbit(zoom);
  }
  function magnify(ratio) {
    zoom = clamp(zoom * ratio, 0.4, 8);
    invalidate();
    onOrbit(zoom);
  }
  function orbit(horizontal, vertical) {
    yaw += horizontal * (lastSide === 'left' ? 1 : -1);
    pitch = clamp(pitch + vertical, -90, 90);
    invalidate(true);
    onOrbit(zoom, 'free');
  }
  canvas.onpointerdown = event => {
    if (event.button !== 0 || drag) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, posX: event.clientX, posY: event.clientY, pan: event.shiftKey, moved: false };
  };
  canvas.onpointermove = event => {
    if (!drag || drag.id !== event.pointerId) return;
    const horizontal = event.clientX - drag.posX, vertical = event.clientY - drag.posY;
    if (!drag.moved && Math.hypot(horizontal, vertical) < 3) return;
    drag.moved = true;
    if (drag.pan) {
      panX += horizontal;
      panY += vertical;
      invalidate();
    } else orbit(horizontal * 0.45, vertical * 0.45);
    drag.posX = event.clientX;
    drag.posY = event.clientY;
  };
  canvas.onpointerup = event => {
    if (drag?.id !== event.pointerId) return;
    if (!drag.moved) {
      const index = raster.pick(event.offsetX, event.offsetY) - 1;
      if (index >= 0) onPick(session.arm.parts[index].id);
    }
    drag = null;
  };
  canvas.onlostpointercapture = event => { if (drag?.id === event.pointerId) drag = null; };
  canvas.onwheel = event => {
    event.preventDefault();
    magnify(Math.exp(-event.deltaY * 0.0015));
  };
  canvas.onkeydown = event => {
    const keys = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] };
    if (Object.hasOwn(keys, event.key)) orbit(...keys[event.key]);
    else if (['+', '='].includes(event.key)) magnify(1.25);
    else if (event.key === '-') magnify(0.8);
    else if (event.key.toLowerCase() === 'f') fit();
    else return;
    event.preventDefault();
  };
  new ResizeObserver(() => invalidate(true)).observe(canvas);
  return {
    fit, magnify,
    orient(preset) { [yaw, pitch] = views[preset]; fit(); },
    update(next, settings, refit = false) {
      const side = next.recipe.workbench.side;
      const reset = settings.body !== options?.body || settings.isolate !== options?.isolate || side !== lastSide;
      const motionChange = options?.animate !== settings.animate || options?.compare !== settings.compare;
      session = next;
      lastSide = side;
      options = settings;
      if (reset) fit();
      else invalidate(refit || motionChange);
    },
  };
}
