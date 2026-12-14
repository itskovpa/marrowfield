import { compose, identity, rotate, transform } from '../src/geometry/frame.mjs';
import { buildSkin, regionIndices } from '../src/anatomy/skin.mjs';
import { createRaster } from '../src/render/raster.mjs';
import { anatomyLayers } from '../src/render/layers.mjs';
import { laneRenderer } from '../src/render/lane.mjs';
import { drawFiber, fiberColors } from '../src/render/fibers.mjs';
import { fiberTorque } from '../src/physics/fiber.mjs';
import { attachment } from '../examples/arm.mjs';
import { framesAt, poseAngle, radians, referenceAngle, regionParts } from '../examples/pose.mjs';

const colors = {
  ivory: [255, 242, 211], copper: [300, 158, 66], ghost: [136, 219, 211],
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
  for (const [index, { pos, name, focus, leaderOnly }] of labels.entries()) {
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
    if (!leaderOnly) {
      context.beginPath();
      context.arc(horizontal, vertical, focus ? 5 : 3.5, 0, Math.PI * 2);
      context.fillStyle = '#172122';
      context.fill();
      context.lineWidth = 1.8;
      context.stroke();
    }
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
  const skins = new WeakMap();
  const layers = new WeakMap();
  const lanes = new WeakMap();
  let pickParts;
  const context = overlay.getContext('2d');
  let yaw = 48, pitch = 9, zoom = 1, panX = 0, panY = 0;
  let session, options, drag, pending, bounds, lastSide, lastScope, drawn;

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
    const { side, selected, offsets, frame, take, scope } = recipe.workbench;
    const { isolate, marks, axes, compare, marker, animate } = options;
    const shot = scope === 'body' && !isolate && session.contraction?.shot;
    const view = compose(rotate([1, 0, 0], pitch * radians), rotate([0, 1, 0], yaw * radians * (lastSide === 'left' ? 1 : -1)));
    const project = (sample, reference) => {
      const frames = framesAt(session, sample, reference);
      for (const key of Object.keys(frames)) frames[key] = compose(view, frames[key]);
      return frames;
    };
    const active = project(frame);
    const reference = compare ? project(frame, true) : null;
    const region = regionParts(session);
    const focus = region.find(part => part.bone === selected && (!part.side || part.side === side));
    drawn = isolate ? [focus] : region;
    if (scope === 'elbow') {
      const [across, up] = transform(active[`${side}:hinge`], arm.flexion.pivot);
      const radius = 0.065 * lift.body.scale;
      bounds = { left: across - radius, right: across + radius, top: up + radius, bottom: up - radius };
    } else if (!bounds) {
      bounds = { left: Infinity, bottom: Infinity, right: -Infinity, top: -Infinity };
      const poses = [active];
      if (animate) {
        const samples = take === 'stride' ? [0, 9, 18, 27, 36, 45, 54, 63] :
          take === 'passive' ? [0, 15, 30, 45, 60, 90, 120, 180, 360] : [0, 65, 85, 100, 120, 236, 265];
        for (const sample of samples) poses.push(project(sample));
      }
      if (reference) poses.push(reference);
      for (const part of drawn) {
        for (const pose of poses) extent(part, pose[part.frame], bounds);
      }
      if (shot) {
        const end = Math.max(shot.goal + shot.tolerance + 0.25, Math.max(...shot.forward) + shot.radius);
        extent({ positions: [-0.53, 0, -0.5, 0.53, 0, -0.5, -0.53, 0, end, 0.53, 0, end] }, view, bounds);
      }
    }
    const scale = zoom * Math.min(width * 0.83 / (bounds.right - bounds.left), height * 0.87 / (bounds.top - bounds.bottom));
    const centerX = (bounds.right + bounds.left) / 2 - panX / scale;
    const centerY = (bounds.top + bounds.bottom) / 2 + panY / scale;
    function center(matrix) {
      matrix[3] -= centerX;
      matrix[7] -= centerY;
    }
    for (const pose of [active, reference]) if (pose) Object.values(pose).forEach(center);
    center(view);
    raster.begin(Math.round(width * density), Math.round(height * density));
    if (reference && (take === 'stride' || take === 'hands' || Math.abs(referenceAngle(session, frame) - poseAngle(session)) > 0.005)) {
      for (const part of drawn) {
        const target = session.contraction ? recipe.workbench.loadSide : side;
        if (take === 'stride' || (part.side === target && ['arm', 'hand'].includes(part.area) && part.bone !== 'humerus')) {
          raster.draw(part, reference[part.frame], scale * density, colors.ghost, 0, 100);
        }
      }
      raster.clearDepth();
    }
    pickParts = drawn;
    if (shot) {
      if (!lanes.has(shot)) lanes.set(shot, laneRenderer(shot));
      lanes.get(shot)((mesh, matrix, color) => raster.draw(mesh, compose(view, matrix), scale * density, color, 0), frame);
    }
    const showMuscles = !recipe.workbench.skin && recipe.workbench.layer === 'muscles' && ['body', 'hand'].includes(scope);
    if ((session.contraction || showMuscles) && !isolate) {
      const { contraction, rig } = session;
      const key = contraction ?? rig;
      if (!layers.has(key)) layers.set(key, anatomyLayers(rig, contraction));
      pickParts = rig.parts;
      const draw = (mesh, matrix, color, id) => raster.draw(mesh, matrix, scale * density, color, id);
      layers.get(key)(draw, active, frame, recipe.workbench.layer, drawn, focus);
    } else if (recipe.workbench.skin && ['body', 'hand'].includes(scope) && !isolate) {
      if (!skins.has(session.rig)) skins.set(session.rig, buildSkin(session.rig));
      const skin = skins.get(session.rig), mesh = skin.deform(active);
      if (scope === 'hand') {
        skin[side] ??= regionIndices(skin, session.rig.parts, part => part.side === side &&
          (part.area === 'hand' || part.bone === 'ulna' || part.bone === 'radius'));
        pickParts = session.rig.parts;
        raster.draw({ ...mesh, indices: skin[side] }, identity, scale * density);
      } else raster.draw(mesh, identity, scale * density);
    } else {
      for (const [index, part] of drawn.entries()) {
        raster.draw(part, active[part.frame], scale * density, part === focus ? colors.copper : colors.ivory, index + 1);
      }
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
      const { scale, hip, knee, ankle } = lift.body;
      function axis(matrix, [across, height, depth], length = 0.066) {
        const tip = sign => screen(matrix, [across + sign * length * scale, height, depth]);
        line(context, tip(-1), tip(1), '#91e6cc');
      }
      const areas = new Set(drawn.map(part => part.area));
      if (areas.has('arm')) {
        axis(active[`${side}:hinge`], [0, 0, 0], 0.095);
        const ulna = active[`${side}:ulna`];
        line(context, screen(ulna, arm.rotation.pivot), screen(ulna, arm.rotation.end), '#8acfff');
      }
      if (areas.has('hand')) axis(active[`${side}:hand`], [0, -lift.body.forearmM, 0], 0.04);
      if (areas.has('leg')) {
        axis(active[`${side}:thigh`], hip);
        axis(active[`${side}:shin`], knee);
      }
      if (areas.has('foot')) axis(active[`${side}:foot`], ankle);
      if (areas.has('head')) axis(active.head, [0, 1.611 * scale, 0.005 * scale]);
      if (areas.has('trunk')) axis(active.L5, [0, 1.031 * scale, -0.03 * scale]);
      context.setLineDash([]);
    }
    if (session.release && !isolate && ['body', 'arm', 'elbow'].includes(scope)) {
      const { fibers, angle, speed } = session.release;
      fiberTorque(fibers, angle[frame], speed[frame]);
      for (const [index, fiber] of fibers.entries()) {
        drawFiber(context, screen(active[`${side}:humerus`], fiber.fixed), screen(active[`${side}:ulna`], fiber.moving),
          fiberColors[index], fiber.tensionN, clamp(scale / 1800, 0.55, 1.4));
      }
    }
    if (options.probe) {
      const { first, second, label, crossing } = options.probe;
      const start = screen(view, first), end = screen(view, second);
      const ink = crossing ? '#ffb677' : '#89e4cf';
      const middle = start.map((value, axis) => (value + end[axis]) / 2);
      labelPoints(context, width, height, [{ pos: middle, name: label, focus: crossing, leaderOnly: true }]);
      line(context, start, end, ink);
      for (const point of [start, end]) {
        context.beginPath();
        context.arc(...point, 4, 0, Math.PI * 2);
        context.fillStyle = ink;
        context.fill();
        context.lineWidth = 1.5;
        context.strokeStyle = '#101718';
        context.stroke();
      }
    } else if (marks) {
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
      const part = pickParts?.[index];
      if (part) onPick(part.bone, part.side);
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
    orient(preset, scope = lastScope) {
      [yaw, pitch] = preset === 'target' ? [-61, 16] : preset === 'orbit' && scope === 'body' ? [21, 4] :
        preset === 'orbit' && scope === 'hand' ? [18, 8] : views[preset];
      fit();
    },
    update(next, settings, refit = false) {
      const { scope } = next.recipe.workbench;
      const side = ['body', 'head', 'trunk'].includes(scope) && !settings.isolate ? 'left' : next.recipe.workbench.side;
      const reset = scope !== lastScope || settings.isolate !== options?.isolate || side !== lastSide;
      const motionChange = options?.animate !== settings.animate || options?.compare !== settings.compare;
      session = next;
      lastSide = side;
      lastScope = scope;
      options = settings;
      if (reset) fit();
      else invalidate(refit || motionChange);
    },
  };
}
