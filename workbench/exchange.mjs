import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { somaBinding, somaRig, somaFrame } from '../src/motion/soma.mjs';
import { walkingView } from '../src/render/walking.mjs';
import { boxGeometry } from '../src/render/obstacles.mjs';
import { compose } from '../src/geometry/frame.mjs';

const el = id => document.getElementById(id);
const { body, hz, bodies, rest, axes, boxes, frames, imported, detour, carry, mass, case: isCase } = JSON.parse(el('data').textContent);
const rig = somaRig(buildRig(buildBody(body))), bind = somaBinding(rig, bodies, rest, axes);
const canvas = el('stage'), { camera, render } = walkingView(canvas, rig);
const objects = boxes.map(({ name, half: [x,y,z], pose, moving }) => {
  const mesh = boxGeometry({ width: 2*y, height: 2*z, depth: 2*x });
  const container = name.startsWith('Container');
  if (container) {
    for (let i=0; i<mesh.colors.length; i+=3) {
      mesh.colors.splice(i, 3, ...(mesh.colors[i] === 255 ? [78,124,134] : [51,86,98]));
    }
  } else if (name !== 'freight') delete mesh.colors;
  const color = name === 'cargo' || moving ? (name === 'beam' ? [240,116,43] : [255,192,60]) :
    ['table','start','finish'].includes(name) ? [111,155,167] :
    name.startsWith('leg') ? [62,93,106] : [46,73,83];
  return { name, mesh, container, color, x: pose[1], z: pose[0], frame: somaFrame(pose),
    local: moving ? somaFrame(pose) : null };
});
const cargo = objects.find(o => o.name === 'cargo');
const floor = boxes.find(o => o.name === 'deck' || o.name === 'Floor_OpenDeck');
// Project the actual deck top below the cast shadows. Painted stripes have no thickness.
function deck(ctx, project) {
  const [x,y,z] = floor.pose, [dx,dy,dz] = floor.half;
  function stripe(a,b,color) {
    ctx.beginPath();
    for (const [u,v] of [[a,x-dx],[b,x-dx],[b,x+dx],[a,x+dx]]) ctx.lineTo(...project(u,z+dz,v));
    ctx.fillStyle = color;
    ctx.fill();
  }
  stripe(y-dy,y+dy,'#263f4a');
  for (let lane=y-dy;lane<y+dy;lane+=.5) stripe(lane,lane+.006,'#304d57');
  for (const side of [-1,1]) stripe(side*1.29,side*1.32,'#cc9855');
}
const scrub = el('scrub');
const handView = carry ? 'Hands · V' : 'Table · V';
if (carry) {
  el('title').textContent = 'Carry relay · '+Math.round(mass*1000)+' g '+(isCase ? 'case' : 'bar');
  el('angles').hidden = el('align').hidden = false;
  el('drop').hidden = !!frames;
  el('view').textContent = handView;
}
el('source').textContent = (imported ? 'Upper deck' : 'Test floor') + (frames ? ' / Replay' : ' / Live');
el('hold').hidden = !!frames;
scrub.hidden = !frames;
if (frames) scrub.max = frames.length-1;

let playing = true, dirty = true, reset = true, hold = false, close = false;
let last = performance.now(), pending = 0, version = 0, frame, drop = false, guides = false;
function play(on) {
  playing = on;
  el('play').textContent = on ? 'Pause · P' : frame?.done ? 'Retry · P' : 'Play · P';
}
function cameraHome() {
  Object.assign(camera, { guides: false, zoom: 1, yaw: carry ? (close ? 2.04 : 1.49) : 1.77,
    tilt: carry ? (close ? .91 : .38) : close ? .58 : detour ? .67 : .32 });
  dirty = true;
}
cameraHome();
el('view').onclick = () => {
  close = !close;
  cameraHome();
  el('view').textContent = close ? 'Wide · V' : handView;
};
el('restart').onclick = () => {
  version++;
  drop = false;
  if (carry) {
    hold = false;
    el('hold').setAttribute('aria-pressed', false);
    el('hold').textContent = 'Withhold ready · H';
  }
  reset = true;
  pending = 0;
  play(true);
};
el('play').onclick = () => frame?.done ? el('restart').click() : play(!playing);
el('hold').onclick = () => {
  hold = !hold;
  el('hold').setAttribute('aria-pressed', hold);
  el('hold').textContent = hold ? 'Signal ready · H' : 'Withhold ready · H';
};
el('layer').onchange = () => { camera.mode = el('layer').value; dirty = true; };
el('drop').onclick = () => { drop = true; el('drop').disabled = true; };
el('align').onclick = () => {
  guides = !guides;
  el('align').setAttribute('aria-pressed', guides);
  dirty = true;
};
scrub.oninput = () => {
  reset = false;
  frame = frames[+scrub.value];
  play(false);
  draw();
};
window.onkeydown = e => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
  const id = { p:'play', v:'view', h:'hold', g:'drop', t:'align', 0:'restart' }[e.key.toLowerCase()];
  if (id && !el(id).hidden) { e.preventDefault(); el(id).click(); }
};
canvas.onpointerdown = e => canvas.setPointerCapture(e.pointerId);
canvas.onpointermove = e => {
  if (!canvas.hasPointerCapture(e.pointerId)) return;
  camera.yaw += e.movementX*.009;
  camera.tilt = Math.min(1.48, Math.max(.02, camera.tilt+e.movementY*.009));
  dirty = true;
};
canvas.onwheel = e => {
  e.preventDefault();
  camera.zoom = Math.max(.45, Math.min(2.4, camera.zoom*Math.exp(-e.deltaY*.001)));
  dirty = true;
};
new ResizeObserver(() => dirty = true).observe(canvas);

function posture(ctx, project) {
  const point = ([x,y,z]) => project(y,z,x);
  ctx.save();
  for (const [i,person] of frame.people.entries()) {
    const [hip, neck, head] = ['Hips','Neck1','Head'].map(name => person.pose[bodies.indexOf(name)]);
    const [x,y,z] = hip;
    ctx.beginPath();
    ctx.setLineDash([5,4]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffffce';
    ctx.moveTo(...point(hip));
    ctx.lineTo(...point([x,y,z+.84]));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.strokeStyle = i ? '#ffbd5b' : '#77fadb';
    ctx.lineWidth = 3;
    for (const joint of [hip,neck,head]) ctx.lineTo(...point(joint));
    ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.font = 'bold 15px system-ui';
    const [u,v] = point([x,y,z+.84]);
    ctx.fillText(i ? 'B' : 'A',u+5,v);
  }
  ctx.restore();
}

function draw() {
  const actors = frame.people.map(person => bind(person));
  const state = actors[0];
  state.cast = actors.map(a => a.segmentFrames);
  const root = somaFrame(frame.prop);
  if (carry) {
    for (const o of objects) if (o.local) o.frame = compose(root,o.local);
  } else cargo.frame = root;
  let project;
  state.drawGround = (ctx, fn) => { project = fn; deck(ctx,fn); };
  // Cut away tall foreground containers only in the viewer.
  const visible = objects.filter(o => o.name !== floor.name &&
    (!o.container || o.x*Math.sin(camera.yaw)-o.z*Math.cos(camera.yaw) > 0));
  state.control = { field: { boxes: visible } };
  state.fit = close ? [[[0,1.02,0],.42]] : actors.flatMap(({ mass: {x,z} }) =>
    [[[x,.13,z],.41],[[x,1.7,z],.45]]);
  if (carry) {
    const [x,y,z] = frame.prop;
    state.fit = close ? [[[y,z,x],.34]] : actors.flatMap(({ mass: {x,z} }) =>
      [[[x,.05,z],.41],[[x,1.8,z],.52]]);
    if (!close) state.fit.push([[y,z,x],.24]);
  }
  if (detour && !close) {
    const weight = Math.max(0, Math.min(1, (actors[1].mass.z-.65)/.8));
    state.fit.push([[-.25*weight,.4,2*weight],.63*weight]);
  }
  render(state, canvas.clientWidth, canvas.clientHeight, Math.min(devicePixelRatio,1.25));
  el('time').textContent = frame.time.toFixed(2)+' s';
  el('status').textContent = frame.status;
  if (carry) {
    if (guides && !close) posture(canvas.getContext('2d'), project);
    frame.posture.forEach(([height,lean,tilt,offset],i) => {
      const cells = el('angles').rows[i+1].cells;
      cells[1].textContent = lean.toFixed(1)+'°';
      cells[2].textContent = tilt.toFixed(1)+'°';
      cells[3].textContent = Math.round(offset*1000)+' mm';
      cells[4].textContent = Math.round(height*100)+' cm';
    });
    el('travel').textContent = 'Height '+(frame.prop[2]*100).toFixed(1)+' cm';
    el('impulses').textContent = 'Lift  A '+frame.force[0].toFixed(2)+' N  /  B '+frame.force[1].toFixed(2)+' N';
    el('drop').disabled = drop || frame.done;
    el('hold').disabled = frame.done || !frame.canHold;
    dirty = false;
    return;
  }
  el('travel').textContent = 'Parcel '+(100*frame.prop[0]).toFixed(1)+' cm';
  el('impulses').textContent = 'A / B  '+frame.impulse.map(n => n.toFixed(2)).join(' / ')+' N·s';
  el('hold').disabled = frame.done || ['Sending','Returning'].includes(frame.status);
  dirty = false;
}

async function tick(now) {
  if (playing) pending = Math.min(2, pending+(now-last)*hz*Number(el('speed').value)/1000);
  last = now;
  if (reset || playing && pending >= 1) {
    const current = version;
    if (frames) {
      scrub.value = reset ? 0 : Math.min(frames.length-1, +scrub.value+Math.floor(pending));
      frame = frames[+scrub.value];
    } else {
      const next = await window.somaStep(reset ? { reset: true, hold } : { hold, drop });
      if (current !== version) return requestAnimationFrame(tick);
      frame = next;
    }
    pending = reset ? 0 : pending-(frames ? Math.floor(pending) : 1);
    reset = false;
    if (frame.done) play(false);
    dirty = true;
  }
  if (dirty && frame) draw();
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
