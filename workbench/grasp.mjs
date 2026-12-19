import { controls, radians } from '../examples/pose.mjs';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { somaBinding, somaRig, somaFrame } from '../src/motion/soma.mjs';
import { Surface } from '../src/geometry/surface.mjs';
import { walkingView } from '../src/render/walking.mjs';
import { boxGeometry } from '../src/render/obstacles.mjs';

const el = id => document.getElementById(id);
const { body, hz, bodies, rest, axes, table, origin } = JSON.parse(el('data').textContent);
const rig = somaRig(buildRig(buildBody(body))), bind = somaBinding(rig, bodies, rest, axes);
const thumb = controls.thumb.map(([name, label, low, high]) => {
  const row = document.createElement('label'), output = document.createElement('output');
  row.append(label, output);
  el('thumb').append(row);
  return { output, index: axes.indexOf('Right:'+name), range: '° / '+low+'…'+high+'°' };
});
const canvas = el('stage'), { camera, render } = walkingView(canvas, rig);
Object.assign(camera, { guides: false, yaw: -.38, tilt: .38 });
const [x, y, z, dx, dy, dz] = table;
function box(width, height, depth) {
  const mesh = boxGeometry({ width, height, depth });
  delete mesh.colors;
  return mesh;
}
function item(mesh, color, forward, across, height) {
  return { mesh, color, x: across, z: forward, frame: somaFrame([forward, across, height, 1, 0, 0, 0]) };
}
function round(r, halfHeight) {
  const mesh = new Surface();
  if (halfHeight) mesh.sweep([[0,-halfHeight,0],[0,halfHeight,0]], r, 48);
  else mesh.oval([0,0,0], r,r,r, 36);
  return mesh.compile();
}
const objects = [item(box(2*dy, 2*dz, 2*dx), [95,129,140], x,y,z),
  item(round(.041,.0003), [117,231,195], origin[0],origin[1]+.105,z+dz),
  item(round(.025,.0004), [53,129,125], origin[0],origin[1]+.105,z+dz)];
for (const a of [-1,1]) for (const b of [-1,1]) {
  objects.push(item(box(.035,z-dz,.035), [63,94,105], x+a*(dx-.028),y+b*(dy-.028),(z-dz)/2));
}
const prop = item(null, [255,163,43], ...origin, z);
objects.push(prop);
const shapes = ['cube','cylinder','ball'];
let shape, frame, playing, close = true, dirty = true, drop, version = 0, reset;
let last = performance.now(), pending = 0;
function play(value) {
  playing = value;
  el('play').textContent = playing ? 'Pause · P' : frame?.done ? 'Retry · P' : 'Play · P';
}
function select(name) {
  shape = name;
  for (const key of shapes) el(key).setAttribute('aria-pressed', key === name);
  version++;
  drop = false;
  reset = { reset: shape, learned: el('policy').value === 'xl', slick: el('friction').value === 'slick' };
  pending = 0;
  play(true);
}
for (const key of shapes) el(key).onclick = () => select(key);
el('policy').onchange = el('friction').onchange = el('reset').onclick = () => select(shape);
el('play').onclick = () => frame?.done && !reset ? select(shape) : play(!playing);
el('drop').onclick = () => { drop = true; el('drop').disabled = true; };
el('view').onclick = () => {
  close = !close;
  el('thumbPanel').hidden = !close;
  Object.assign(camera, close ? { zoom: 1.16, yaw: -1.32, tilt: .25 } : { zoom: 1.14, yaw: .68, tilt: .22 });
  el('view').textContent = close ? 'Full body · V' : 'Hand view · V';
  el('viewLabel').textContent = close ? 'Hand view' : 'Full body';
  dirty = true;
};
el('layer').onchange = () => { camera.mode = el('layer').value; dirty = true; };
window.onkeydown = e => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
  const id = { 1:'cube',2:'cylinder',3:'ball',p:'play',0:'reset',v:'view',g:'drop' }[e.key.toLowerCase()];
  if (id) { e.preventDefault(); el(id).click(); }
};
canvas.onpointerdown = e => canvas.setPointerCapture(e.pointerId);
canvas.onpointermove = e => {
  if (!canvas.hasPointerCapture(e.pointerId)) return;
  camera.yaw += e.movementX * .009;
  camera.tilt = Math.min(1.48, Math.max(.02, camera.tilt + e.movementY * .009));
  dirty = true;
};
canvas.onwheel = e => {
  e.preventDefault();
  camera.zoom = Math.max(.45, Math.min(2.4, camera.zoom * Math.exp(-e.deltaY * .001)));
  dirty = true;
};
new ResizeObserver(() => dirty = true).observe(canvas);

function draw() {
  const state = bind(frame);
  prop.frame = somaFrame(frame.prop);
  state.control = { field: { boxes: objects } };
  if (close) state.fit = [[[origin[1]+.05,z+dz+.10,origin[0]],.205]];
  render(state, canvas.clientWidth, canvas.clientHeight, Math.min(1.25,devicePixelRatio));
  el('time').textContent = frame.time.toFixed(2)+' s';
  el('contacts').value = frame.contacts.filter(Boolean).length+' / 5 digits';
  for (const field of ['peak','gap','distance']) el(field).value = (1000*frame[field]).toFixed(1)+' mm';
  el('correction').value = (frame.correction*180/Math.PI).toFixed(1)+'°';
  for (const { output, index, range } of thumb) output.value = (frame.angle[index]/radians).toFixed(1)+range;
  const [turn, flex, deviation] = frame.wrist;
  el('turn').value = turn.toFixed(1)+'° / 0…125°';
  el('flex').value = flex.toFixed(1)+'° / −45…50°';
  el('deviation').value = deviation.toFixed(1)+'° / −30…20°';
  el('drop').disabled = drop || frame.done;
  const held = frame.contacts[4] && frame.contacts.slice(0,4).some(Boolean) && frame.gap > .01;
  el('status').textContent = frame.done ? frame.placed ? 'Placed on target' : 'Trial missed' :
    frame.drop ? 'Hand opened' : frame.missed ? 'Grip lost · withdrawing' :
    held ? 'Held above table' : frame.carried ? 'Releasing' :
    frame.time > 3.9 ? 'Grip lost' : frame.contacts.some(Boolean) ? 'Contact' : 'Approach';
}

async function tick(now) {
  if (playing) pending = Math.min(2, pending+(now-last)*hz*Number(el('speed').value)/1000);
  last = now;
  if (reset || playing && pending >= 1) {
    const current = version;
    const next = await window.somaStep(reset ?? { drop });
    if (version !== current) return requestAnimationFrame(tick);
    if (reset) {
      const [r,h] = next.size;
      prop.mesh = shape === 'cube' ? box(2*r,2*r,2*r) : round(r,h);
    }
    pending = reset ? 0 : pending-1;
    reset = null;
    frame = next;
    dirty = true;
    if (frame.done) play(false);
  }
  if (dirty && frame) { draw(); dirty = false; }
  requestAnimationFrame(tick);
}
el('view').click();
select('cube');
requestAnimationFrame(tick);
