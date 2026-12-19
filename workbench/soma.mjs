import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { somaBinding } from '../src/motion/soma.mjs';
import { walkingView } from '../src/render/walking.mjs';

const el = id => document.getElementById(id);
const { body, hz, bodies, axes, names, trials } = JSON.parse(el('data').textContent);
const rig = buildRig(buildBody(body)), bind = somaBinding(rig, bodies);
const canvas = el('stage'), { camera, render } = walkingView(canvas, rig);
const live = !trials, clip = el('clip'), scrub = el('scrub');
camera.guides = false;
for (const name of live ? names : trials.map(t => t.name)) clip.add(new Option(name));
for (const name of axes) el('axis').add(new Option(name));
el('axis').value = 'LeftShin_x';
el('engine').textContent = live ? 'Live · MuJoCo' : 'Simulation replay';
el('hint').textContent = live ? 'Apply 15 N·s to the chest or cut power until restart. A new motion resets the simulation.' :
  'T and U replay matched walks. At 1.5 s the chest receives 15 N·s or the motors lose power.';
scrub.disabled = live;
let index = 0, tick = 0, frame, playing = true, remaining = 0, drive = true, reset = true, dirty = true;
let previous = performance.now(), pending = 0, version = 0;
function play(value) {
  playing = value;
  el('play').textContent = playing ? 'Pause · P' : 'Play · P';
}
function select(i) {
  index = clip.selectedIndex = (i + clip.length) % clip.length;
  version++;
  tick = pending = remaining = 0;
  drive = reset = dirty = true;
  camera.yaw = [-.52, 1.24, 1, 2.72, 2.8, 1.25, 1.12, 2.8, .55, 2.8][index] ?? -.52;
  camera.zoom = index === 3 || index === 9 ? .8 : index === 4 || index === 7 ? .9 : 1;
  camera.focusY = index === 3 || index === 9 ? 1.13 : undefined;
  camera.tilt = .16;
  if (!live) scrub.max = trials[index].frames.length - 1;
  play(true);
}
clip.onchange = () => select(clip.selectedIndex);
el('reset').onclick = () => select(index);
el('play').onclick = () => {
  if (!playing && (live ? frame?.done : tick === +scrub.max)) select(index);
  else play(!playing);
};
el('push').onclick = () => live ? remaining = 3 : select(names.length);
el('off').onclick = () => live ? drive = false : select(names.length + 1);
scrub.oninput = () => { play(false); tick = +scrub.value; dirty = true; };
el('layer').onchange = () => { camera.mode = el('layer').value; dirty = true; };
el('axis').onchange = () => dirty = true;
window.onkeydown = event => {
  if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
  const key = event.key.toLowerCase(), button = { p: 'play', '0': 'reset', t: 'push', u: 'off' }[key];
  if (button) el(button).click();
  if (key === 'arrowright' || key === 'arrowleft') {
    if (event.target.matches('select,input')) return;
    event.preventDefault();
    select(index + (key === 'arrowright' ? 1 : -1));
  }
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
  const j = el('axis').selectedIndex;
  for (const id of ['angle', 'target']) el(id).value = (frame[id][j] * 180 / Math.PI).toFixed(1) + '°';
  el('torque').value = frame.torque[j].toFixed(1) + ' N·m';
  el('error').value = (frame.error * 100).toFixed(1) + ' cm';
  el('time').textContent = frame.time.toFixed(2) + ' s';
  el('event').textContent = !drive || (index === names.length + 1 && tick > 45) ? 'Motors off' :
    (live ? frame.push : index === names.length && tick > 45 && tick < 61) ? 'Chest push' : '';
  if (!live) scrub.value = tick;
  el('off').disabled = live && (!drive || frame.done);
  el('push').disabled = live && frame.done;
  render(bind(frame), canvas.clientWidth, canvas.clientHeight, Math.min(1.5, devicePixelRatio));
}
async function advance(now) {
  if (playing) pending = Math.min(2, pending + (now - previous) * hz * +el('speed').value / 1000);
  previous = now;
  if (reset || playing && pending >= 1) {
    if (live) {
      const current = version, push = remaining > 0 && !reset;
      if (push) remaining--;
      const next = await window.somaStep(reset ? { reset: index } : { drive, force: [push ? 150 : 0, 0, 0] });
      if (current !== version) return requestAnimationFrame(advance);
      frame = next;
      frame.push = push;
      tick = Math.round(frame.time * hz);
      if (frame.done) play(false);
    } else {
      if (!reset) tick = Math.min(+scrub.max, tick + Math.floor(pending));
      if (tick === +scrub.max) play(false);
    }
    pending = reset ? 0 : pending - (live ? 1 : Math.floor(pending));
    reset = false;
    dirty = true;
  }
  if (dirty) {
    if (!live) frame = trials[index].frames[tick];
    draw();
    dirty = false;
  }
  requestAnimationFrame(advance);
}
select(0);
requestAnimationFrame(advance);
