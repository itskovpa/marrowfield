import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { somaBinding, somaRig } from '../src/motion/soma.mjs';
import { walkingView } from '../src/render/walking.mjs';
import { somaFit } from '../src/motion/soma-fit.mjs';
import { drawFit } from '../src/render/soma-fit.mjs';
import { handControls } from './soma-hands.mjs';

const el = id => document.getElementById(id);
const { body, hz, bodies, rest, axes, limits, names, trials } = JSON.parse(el('data').textContent);
const rig = somaRig(buildRig(buildBody(body))), bind = somaBinding(rig, bodies, rest, axes);
const canvas = el('stage'), { camera, render, project } = walkingView(canvas, rig);
const fit = somaFit(rig.body, bodies, rest);
for (const joint of fit.joints) el('landmark').add(new Option(joint.name));
el('fit').onchange = el('landmark').onchange = () => dirty = true;
const live = !trials, clip = el('clip'), scrub = el('scrub');
camera.guides = false;
for (const name of live ? names : trials.map(t => t.name)) clip.add(new Option(name));
if (live) clip.add(new Option('Free control · WASD'));
for (const name of axes) el('axis').add(new Option(name));
el('axis').value = 'LeftShin_x';
el('engine').textContent = live ? 'Live · MuJoCo' : 'Simulation replay';
el('hint').textContent = live ? 'Apply 15 N·s to the chest or cut power until restart. A new motion resets the simulation.' :
  'T and U replay matched walks. At 1.5 s the chest receives 15 N·s or the motors lose power.';
scrub.disabled = live;
let index = 0, tick = 0, frame, playing = true, remaining = 0, drive = true, reset = true, dirty = true;
let previous = performance.now(), pending = 0, version = 0;
const hands = handControls(el, rig, live, () => dirty = true);
const manual = () => live && index === names.length;
const keys = new Set(), pointers = new Map(), pad = [...el('pad').children];
const sprint = el('sprint');
sprint.dataset.key = 'shift';
pad.push(sprint);
el('gait').onchange = () => select(names.length);
let orbit = 0;
function updateKeys() {
  for (const button of pad) button.setAttribute('aria-pressed', keys.has(button.dataset.key) ||
    [...pointers.values()].includes(button.dataset.key));
}
function clearInput() {
  keys.clear();
  pointers.clear();
  updateKeys();
}
function command() {
  const active = new Set([...keys, ...pointers.values()]);
  return [active.has('w') - active.has('s'), active.has('a') - active.has('d'), active.has('q') - active.has('e')];
}
for (const button of pad) {
  button.onpointerdown = e => {
    button.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, button.dataset.key);
    updateKeys();
  };
  button.onlostpointercapture = button.onpointercancel = button.onpointerup = e => {
    pointers.delete(e.pointerId);
    updateKeys();
  };
}
window.onblur = clearInput;
document.onvisibilitychange = () => { if (document.hidden) clearInput(); };
function play(value) {
  playing = value;
  el('play').textContent = playing ? 'Pause · P' : 'Play · P';
}
function select(i) {
  hands.reset();
  index = clip.selectedIndex = (i + clip.length) % clip.length;
  clearInput();
  el('manual').hidden = !manual();
  sprint.hidden = el('gait').value === 'precision';
  orbit = 0;
  version++;
  tick = pending = remaining = 0;
  drive = reset = dirty = true;
  camera.yaw = [-.52, 1.24, 1, 2.72, 2.8, 1.25, 1.12, 2.8, .55, 2.8][index] ?? -.52;
  camera.zoom = index === 3 || index === 9 ? .8 : index === 4 || index === 7 ? .9 : 1;
  camera.focusY = index === 3 || index === 9 ? 1.13 : undefined;
  camera.tilt = manual() ? .25 : .16;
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
window.onkeyup = e => {
  if (keys.delete(e.key.toLowerCase())) updateKeys();
};
window.onkeydown = event => {
  if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
  const key = event.key.toLowerCase(), button = { p: 'play', '0': 'reset', t: 'push', u: 'off' }[key];
  if (hands.key(key)) { event.preventDefault(); return; }
  if (live && manual() && key === 'shift') {
    keys.add(key);
    updateKeys();
    return;
  }
  if (live && ['w','a','s','d','q','e'].includes(key)) {
    event.preventDefault();
    if (!manual()) select(names.length);
    if (event.shiftKey) keys.add('shift');
    keys.add(key);
    updateKeys();
    return;
  }
  if (key === 'f') {
    event.preventDefault();
    el('fit').value = el('fit').value === 'off' ? 'both' : 'off';
    dirty = true;
    return;
  }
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
  if (manual()) orbit += e.movementX * .009;
  else camera.yaw += e.movementX * .009;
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
  const degrees = value => (value * 180 / Math.PI).toFixed(1) + '°';
  el('range').value = limits[j].map(degrees).join(' to ');
  el('angle').value = degrees(frame.angle[j]);
  el('target').value = frame.driven ? degrees(frame.target[j]) : 'Off';
  el('torque').value = frame.torque[j].toFixed(j < 52 ? 1 : 3) + ' N·m';
  el('error').value = frame.driven ? (frame.error * 100).toFixed(1) + ' cm' : 'Off';
  el('time').textContent = frame.time.toFixed(2) + ' s';
  el('event').textContent = !frame.driven ? 'Motors off · Limits on' :
    manual() && frame.pose[0][2] < .45 ? 'Down · 0 to reset' :
    (live ? frame.push : index === names.length && tick > 45 && tick < 61) ? 'Chest push' : '';
  if (!live) scrub.value = tick;
  el('off').disabled = live && (!drive || frame.done);
  el('push').disabled = live && frame.done;
  if (manual()) {
    camera.yaw = Math.PI - frame.heading + orbit;
    el('pace').value = frame.speed.toFixed(2) + ' m/s';
  }
  const state = bind(frame);
  hands.draw(state.segmentFrames, camera.mode, frame.driven && !frame.done, frame.pads);
  render(state, canvas.clientWidth, canvas.clientHeight, Math.min(1.5, devicePixelRatio));
  const mode = el('fit').value;
  el('legend').hidden = el('fitStats').hidden = mode === 'off';
  if (mode === 'off') return;
  el('legend').firstElementChild.hidden = mode === 'rig';
  el('legend').lastElementChild.hidden = mode === 'soma';
  const { joints, mean, worst } = fit.measure(frame, state);
  const automatic = !el('landmark').selectedIndex;
  const selected = automatic ? worst : el('landmark').selectedIndex - 1;
  const aligned = automatic && joints[worst].distance < 1e-5;
  el('mean').value = (100 * mean).toFixed(1) + ' cm';
  el('joint').textContent = aligned ? 'All pivots aligned' : joints[selected].name;
  el('gap').value = (100 * joints[selected].distance).toFixed(1) + ' cm';
  drawFit(canvas.getContext('2d'), project, joints, aligned ? -1 : selected, mode);
}
async function advance(now) {
  if (playing) pending = Math.min(2, pending + (now - previous) * hz * +el('speed').value / 1000);
  previous = now;
  if (reset || playing && pending >= 1) {
    if (live) {
      const current = version, push = remaining > 0 && !reset;
      if (push) remaining--;
      const chase = keys.has('shift') || [...pointers.values()].includes('shift');
      const mode = el('gait').value;
      const gait = mode === 'precision' ? 'manual' : 'field';
      const next = await window.somaStep(reset ? { reset: manual() ? gait : index, trained: mode === 'trained' } :
        { drive, command: command(), chase, hands: hands.curls, pinch: hands.pinch, force: [push ? 150 : 0, 0, 0] });
      if (current !== version) return requestAnimationFrame(advance);
      frame = next;
      el('engine').textContent = next.trained ? 'Live · Neural stride' : 'Live · MuJoCo';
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
select(live ? names.length : 0);
requestAnimationFrame(advance);
