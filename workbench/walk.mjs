import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { recoveryController } from '../src/motion/recovery.mjs';
import { stepMetrics } from '../src/motion/step-metrics.mjs';
import { walkingView } from '../src/render/walking.mjs';

const element = id => document.getElementById(id);
const input = JSON.parse(element('input').textContent);
const rig = buildRig(buildBody(input.body)), state = recoveryController(rig, input.cycle, input.clips);
const canvas = element('stage'), { camera, render } = walkingView(canvas, rig, input.cycle);
const controls = [...element('drive').children];
const moves = [...element('acrobatics').children];
const held = new Set(), toggled = new Set();
const metrics = stepMetrics();
const trialHint = element('trialStatus').textContent;
let trialTick = null;
function cancelTrial() {
  trialTick = null;
  element('trialStatus').textContent = trialHint;
}
const labels = { pelvis: 'Pelvis', chest: 'Trunk', head: 'Head', thigh: 'thigh', shin: 'shin', foot: 'foot',
  humerus: 'upper arm', ulna: 'forearm', hand: 'hand' };
for (const part of state.momentum.parts) {
  const [side, bone] = part.name.split(':');
  element('part').add(new Option(bone ? (side === 'left' ? 'Left ' : 'Right ') + labels[bone] : labels[side], part.name));
}
element('part').onchange = event => camera.part = event.target.value;
element('adaptive').onchange = event => state.adaptive = event.target.checked;
const opposite = { w: 's', s: 'w', q: 'e', e: 'q', a: 'd', d: 'a' };
let paused = false, dirty = true, distance = 0, cost = 0, pending = 0;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
element('cycle').textContent = input.cycle ? 'Upper-body motion from CMU walk 02_01.' : 'Procedural gait. No cached walk recording.';

function steer() {
  if (trialTick !== null) cancelTrial();
  const active = key => Number(held.has(key) || toggled.has(key));
  const stride = active('w') - active('s'), turn = active('a') - active('d'), step = active('q') - active('e');
  const speed = Number(element('speed').value), running = active('r');
  const forward = running ? Number(element('runSpeed').value) : stride * (stride < 0 ? Math.min(speed, .6) : speed);
  state.steer(forward, turn * .7, running ? 0 : step * .22, running ? 'run' : 'walk');
  element('run').setAttribute('aria-pressed', !!running);
  for (const button of controls) button.setAttribute('aria-pressed', !!active(button.dataset.key));
  dirty = true;
}
function stop() {
  held.clear();
  toggled.clear();
  steer();
}
function selectGait(key) {
  if (key === 'r') {
    for (const direction of ['w', 's', 'q', 'e']) toggled.delete(direction);
  } else if (['w', 's', 'q', 'e'].includes(key)) toggled.delete('r');
}
function runAndJump() {
  cancelTrial();
  if (!held.has('r') && !toggled.has('r')) {
    selectGait('r');
    toggled.add('r');
    steer();
  }
  state.jump();
  if (paused) element('pause').click();
}
element('run').onclick = () => {
  selectGait('r');
  if (toggled.has('r')) toggled.delete('r');
  else toggled.add('r');
  steer();
};
element('bound').onclick = runAndJump;
for (const button of controls) {
  button.onclick = () => {
    const key = button.dataset.key;
    selectGait(key);
    toggled.delete(opposite[key]);
    if (toggled.has(key)) toggled.delete(key);
    else toggled.add(key);
    steer();
  };
}
element('stop').onclick = stop;
for (const button of moves) {
  button.onclick = () => {
    stop();
    state.practice(button.dataset.move);
    if (paused) element('pause').click();
  };
}
element('lower').onclick = () => {
  stop();
  state.practice(element('exercise').value);
};
element('rise').onclick = () => state.practice('rise');
element('autoRise').onchange = event => state.autoRise = event.target.checked;
window.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.target.matches('input:not([type=range]),select')) return;
  const key = event.key.toLowerCase();
  if (key === ' ' && !event.target.matches('button')) {
    event.preventDefault();
    stop();
  }
  if (event.repeat || state.busy()) return;
  if (key === 'j') return runAndJump();
  if (!(key in opposite) && key !== 'r') return;
  selectGait(key);
  toggled.delete(key);
  toggled.delete(opposite[key]);
  held.add(key);
  steer();
});
window.addEventListener('keyup', event => {
  if (held.delete(event.key.toLowerCase())) steer();
});
window.addEventListener('blur', () => {
  held.clear();
  steer();
});
element('pause').onclick = () => {
  paused = !paused;
  element('pause').textContent = paused ? 'Resume' : 'Pause';
};
element('reset').onclick = () => {
  cancelTrial();
  stop();
  if (paused) element('pause').click();
  distance = pending = 0;
  metrics.reset();
  state.reset();
};
element('recover').onchange = event => state.recover = event.target.checked;
element('guides').onchange = event => camera.guides = event.target.checked;
element('layer').onchange = event => camera.mode = event.target.value;
element('apply').onclick = () => {
  if (state.fallen) return;
  cancelTrial();
  const angle = state.mass.yaw + Number(element('direction').value) * Math.PI / 180;
  const impulse = Number(element('push').value);
  state.push(impulse * Math.sin(angle), impulse * Math.cos(angle));
};
for (const [id, unit] of [['speed', ' m/s'], ['runSpeed', ' m/s'], ['push', ' N·s'], ['friction', '']]) {
  const slider = element(id);
  slider.oninput = () => {
    slider.style.setProperty('--progress', 100 * (slider.value - slider.min) / (slider.max - slider.min) + '%');
    element(id + 'Value').textContent = slider.value + unit;
    if (id === 'speed' || id === 'runSpeed') steer();
    if (id === 'friction') {
      cancelTrial();
      state.friction = Number(slider.value);
      state.runBlocked = false;
      dirty = true;
    }
  };
  slider.oninput();
}
element('trial').onclick = () => {
  element('reset').click();
  for (const [id, value] of [['friction', .85], ['runSpeed', 2.7]]) {
    element(id).value = value;
    element(id).oninput();
  }
  toggled.add('r');
  steer();
  trialTick = 0;
  element('trialStatus').textContent = 'Running up to a 20 N·s push just before toe-off.';
};
let orbit;
canvas.onpointerdown = event => {
  canvas.setPointerCapture(event.pointerId);
  orbit = { across: event.clientX, up: event.clientY, yaw: camera.yaw, tilt: camera.tilt };
};
canvas.onpointermove = event => {
  if (!canvas.hasPointerCapture(event.pointerId)) return;
  camera.yaw = orbit.yaw + (event.clientX - orbit.across) * 0.009;
  camera.tilt = clamp(orbit.tilt + (orbit.up - event.clientY) * 0.008, 0.06, 1.48);
  dirty = true;
};
canvas.onwheel = event => {
  event.preventDefault();
  camera.zoom = clamp(camera.zoom * Math.exp(-event.deltaY * 0.001), 0.5, 2.5);
  dirty = true;
};
element('view').onclick = () => Object.assign(camera, { yaw: 0.85 - state.mass.yaw, tilt: 0.28, zoom: 1 });
function draw() {
  const { mass, support } = state;
  const load = [0, 0];
  for (const point of support.points) load[point.side] += point.normal;
  const total = load[0] + load[1], percent = total ? Math.round(100 * load[0] / total) : 0;
  element('left').textContent = 'Left · ' + Math.round(load[0]) + ' N';
  element('right').textContent = 'Right · ' + Math.round(load[1]) + ' N';
  element('loads').firstElementChild.style.width = percent + '%';
  element('loads').classList.toggle('empty', !total);
  const busy = state.busy();
  if ((busy || state.runBlocked) && (held.size || toggled.size)) stop();
  for (const control of [...controls, ...moves, element('run'), element('apply'), element('lower'), element('exercise'), element('stop')]) {
    control.disabled = busy;
  }
  element('bound').disabled = !!(busy || state.jumpQueued || state.running?.queued || state.running?.jumping);
  const grip = state.lostGrip && state.sliding() ? 'Lost grip. Sliding until the floor can slow the body.' :
    state.lostGrip && !state.actionFrames ? 'Lost grip. Get up or reset to try again.' :
    state.friction === 0 ? 'No grip. Raise friction to run or jump.' :
    state.runBlocked ? 'Too little grip to start. Increase friction and try again.' :
    state.running?.slip > .001 || state.aerial?.slip > .001 ? 'Sliding on the floor.' : '';
  element('grip').hidden = !grip;
  if (element('grip').textContent !== grip) element('grip').textContent = grip;
  for (const button of moves) button.classList.toggle('playing', state.aerial?.name === button.dataset.move);
  element('rise').disabled = !state.getUpReady();
  element('status').textContent = state.mode === 'Down' && state.sliding() ? 'Sliding' : state.mode;
  const selected = state.practiceMode ?? element('exercise').value;
  element('method').textContent = state.fallen && !state.actionFrames ?
    'Bracing and ground contact. Get up uses the landing orientation.' :
    !input.clips[selected] ? 'Procedural joint motion. Hold the low pose until you choose Get up.' :
    selected === 'lie' ? 'Recorded descent and rise from CMU.' :
    'CMU get-up motion. Practice plays it backward to lower the body.';
  element('velocity').textContent = Math.hypot(mass.vx, mass.vz).toFixed(2) + ' m/s';
  const { cadence, speed, contact } = metrics.values;
  element('average').textContent = cadence ? speed.toFixed(2) + ' m/s' : '—';
  element('cadence').textContent = cadence ? Math.round(cadence) + ' / min' : '—';
  element('contact').textContent = contact ? Math.round(1000 * contact) + ' ms' : '—';
  const feedback = state.running?.feedback;
  element('adjustment').textContent = !state.adaptive ? 'Running feedback off. Friction limits still apply.' :
    feedback ? 'Swing foot shift ' + Math.round(feedback.offset * 1000) + ' mm · Grip used ' +
      (state.running.airborne ? '—' : Math.round(feedback.effort * 100) + '%') :
      'Adjust foot placement and effort for pushes and grip.';
  const tracked = state.momentum.parts.find(p => p.name === camera.part) ?? state.momentum;
  const playback = state.actionFrames && !state.aerial;
  element('kg').textContent = tracked.kg.toFixed(2) + ' kg';
  element('linear').textContent = playback ? '—' : Math.hypot(...tracked.linear).toFixed(2) + ' kg·m/s';
  element('angular').textContent = playback ? '—' : Math.hypot(...tracked.angular).toFixed(2) + ' kg·m²/s';
  element('distance').textContent = distance.toFixed(1) + ' m';
  element('steps').textContent = state.steps;
  element('cost').textContent = cost.toFixed(2) + ' ms/tick';
  element('support').textContent = state.aerial?.support ?? (state.actionFrames ? 'Playback' : state.fallen ? 'Body' :
    state.running?.airborne ? 'Airborne' : !total ? 'None' : percent === 100 ? 'Left' : percent === 0 ? 'Right' : 'Both');
  render(state, canvas.clientWidth, canvas.clientHeight, Math.min(1.5, devicePixelRatio));
}
new ResizeObserver(() => dirty = true).observe(canvas);
window.addEventListener('change', () => dirty = true);
window.addEventListener('click', () => dirty = true);
let previous = performance.now();
function animate(now) {
  if (!paused) pending = Math.min(0.08, pending + (now - previous) * Number(element('rate').value) / 1000);
  previous = now;
  const start = performance.now();
  let ticks = 0;
  while (pending >= state.dt) {
    if (trialTick === 558) {
      state.push(20, 0);
      element('trialStatus').textContent = '20 N·s push to the left. Watch the next landing.';
    }
    state.step();
    if (trialTick !== null && (state.fallen || ++trialTick === 798)) {
      element('trialStatus').textContent = state.fallen ? 'Lost balance after the push.' : 'Still running one second after the push.';
      trialTick = null;
    }
    metrics.sample(state);
    if (!state.fallen && !state.actionFrames) distance += Math.hypot(state.mass.vx, state.mass.vz) * state.dt;
    pending -= state.dt;
    ticks++;
  }
  if (ticks) cost = 0.94 * cost + 0.06 * (performance.now() - start) / ticks;
  if (dirty || ticks) draw();
  dirty = false;
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
