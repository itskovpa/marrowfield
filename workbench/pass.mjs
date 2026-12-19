import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { passView } from '../src/render/passing.mjs';
import { passingTrial } from '../src/training/passing.mjs';

const el = id => document.getElementById(id);
const canvas = el('stage'), body = buildBody(JSON.parse(el('input').textContent));
const view = passView(canvas, buildRig(body));
const cameras = [[2.24, .60], [Math.PI, 1.41], [1.57, .22]];
const pressed = (id, value) => el(id).setAttribute('aria-pressed', value);
const aim = () => -Number(el('aim').value) / 100;
const fixed = (x, unit) => x.toFixed(2) + ' ' + unit;
let trial, paused, last, carry, hz, camera = 0, aimed = true, ice = false, slick = false;

function redraw() {
  const { clientWidth: w, clientHeight: h } = canvas;
  if (!w || !h) return;
  const { state, result: r, ball } = trial;
  const done = r.status !== 'moving';
  const [yaw, tilt] = cameras[camera];
  Object.assign(view.camera, { yaw, tilt });
  view.draw(w, h, Math.min(1.5, devicePixelRatio));
  const motion = state.bracing ? 'Bracing' : r.crossing ? (r.crossing.inside ? 'Inside · balancing' : 'Wide · balancing') :
    r.contact ? 'Following through' : r.request?.committed ? 'Striking' : r.request ? 'Approaching' : 'Balancing';
  const label = done ? r.status[0].toUpperCase() + r.status.slice(1) : (paused ? 'Paused · ' : '') + motion;
  if (el('phase').textContent !== label) el('phase').textContent = label;
  el('phase').dataset.result = done ? r.status === 'passed' ? 'passed' : 'miss' : '';
  el('time').textContent = fixed(r.time, 's') + '  ·  ' + hz + ' Hz';
  el('speed').textContent = fixed(Math.hypot(...ball.velocity), 'm/s');
  el('impulse').textContent = fixed(r.impulse[2], 'N·s');
  el('error').textContent = r.crossing ? (100 * Math.abs(r.crossing.error)).toFixed(1) + ' cm' : '—';
  el('pause').firstElementChild.textContent = done ? 'Retry' : paused ? 'Play' : 'Pause';
  el('step').disabled = done;
  el('cue').textContent = r.request?.committed || done || state.bracing ?
    'Target locked. Choose another offset to start a new trial.' :
    !aimed ? 'The walker ignores the target. Try the same offset with Aim.' :
    r.request?.approachLocked ? 'Steps committed. Only a small foot adjustment is still possible.' :
    'Change the target now to adjust the approach.';
  const foot = r.request?.foot ?? (trial.start[0] > 0 ? 'left' : 'right');
  el('details').textContent = 'Planned ' + foot + ' foot · ' + (r.contact ?
    'first touch at ' + fixed(r.contact.time, 's') + ' by ' + r.contact.link.replace(':', ' ') : 'no contact yet');
  pressed('floor', ice);
  pressed('slip', slick);
  pressed('aimed', aimed);
  pressed('straight', !aimed);
  for (const [id, value] of [['left', .6], ['center', 0], ['right', -.6]]) pressed(id, aim() === value);
  el('target').textContent = aim() ? Math.round(Math.abs(aim()) * 100) + ' cm ' + (aim() > 0 ? 'left' : 'right') : 'Center';
  el('aim').setAttribute('aria-valuetext', el('target').textContent);
}

function start() {
  hz = Number(el('hz').value);
  trial = passingTrial(body, { hz, kg: Number(el('mass').value), x: Number(el('position').value), aim: aim(),
    aimed, friction: ice ? 0 : .85, surface: slick ? 0 : .5 });
  el('kg').textContent = trial.ball.kg.toFixed(1) + ' kg';
  view.attach(trial);
  paused = false;
  carry = 0;
  last = performance.now();
  redraw();
}
function update(now) {
  if (!paused && trial.result.status === 'moving') {
    carry += Math.min(.12, Math.max(0, (now - last) / 1000)) * Number(el('rate').value) * hz;
    const ticks = Math.floor(carry);
    if (ticks > 0) {
      carry -= ticks;
      view.advance(ticks);
      redraw();
    }
  }
  last = now;
  requestAnimationFrame(update);
}
function retarget() {
  if (!trial.retarget(aim())) start();
  else redraw();
}
for (const [id, value] of [['left', -60], ['center', 0], ['right', 60]]) {
  el(id).onclick = () => { el('aim').value = value; retarget(); };
}
el('aim').oninput = retarget;
el('mass').oninput = () => { el('kg').textContent = Number(el('mass').value).toFixed(1) + ' kg'; };
el('mass').onchange = el('position').onchange = el('hz').onchange = el('reset').onclick = start;
el('aimed').onclick = () => { aimed = true; start(); };
el('straight').onclick = () => { aimed = false; start(); };
el('view').onclick = () => { camera = (camera + 1) % cameras.length; redraw(); };
el('pause').onclick = () => {
  if (trial.result.status !== 'moving') return start();
  paused = !paused;
  last = performance.now();
  redraw();
};
el('step').onclick = () => {
  paused = true;
  view.advance(hz / 30);
  carry = 0;
  redraw();
};
for (const id of ['floor', 'slip']) el(id).onclick = () => {
  if (id === 'floor') ice = !ice;
  else slick = !slick;
  if (trial.result.status !== 'moving') return start();
  trial.state.friction = ice ? 0 : .85;
  trial.state.contacts.friction = slick ? 0 : .5;
  redraw();
};
el('defaults').onclick = () => {
  for (const id of ['aim', 'mass']) el(id).value = el(id).defaultValue;
  for (const id of ['rate', 'position', 'hz']) el(id).selectedIndex = 0;
  ice = slick = false;
  aimed = true;
  camera = 0;
  start();
};
const keys = { a: 'left', s: 'center', d: 'right', 1: 'aimed', 2: 'straight', p: 'pause', r: 'reset',
  v: 'view', f: 'floor', b: 'slip', n: 'step', 0: 'defaults' };
window.onkeydown = e => {
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
  const id = keys[e.key.toLowerCase()];
  if (id) { e.preventDefault(); el(id).click(); }
};
start();
new ResizeObserver(redraw).observe(canvas);
requestAnimationFrame(update);
