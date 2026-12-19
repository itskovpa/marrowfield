import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { recoveryController } from '../src/motion/recovery.mjs';
import { stance } from '../src/motion/stance.mjs';
import { stepMetrics } from '../src/motion/step-metrics.mjs';
import { walkingView } from '../src/render/walking.mjs';

const element = id => document.getElementById(id);
const input = JSON.parse(element('input').textContent);
const rig = buildRig(buildBody(input.body)), gait = recoveryController(rig, input.cycle, input.clips);
const muscle = stance(rig, 240, { runningShoes: true });
let state = gait, control = state.control;
const canvas = element('stage'), { camera, render } = walkingView(canvas, rig, input.cycle);
const controls = [...element('drive').children];
const moves = [...element('acrobatics').children];
const held = new Set(), toggled = new Set();
const metrics = stepMetrics();
function showPanel(name) {
  for (const section of document.querySelectorAll('[data-group]')) section.hidden = section.dataset.group !== name;
  for (const tab of element('panels').children) tab.setAttribute('aria-pressed', tab.dataset.panel === name);
  document.querySelector('.inspector').scrollTop = 0;
}
for (const tab of element('panels').children) tab.onclick = () => showPanel(tab.dataset.panel);
element('openTest').onclick = () => showPanel('test');
const trialHint = element('trialStatus').textContent;
let trialTick = null;
function cancelTrial() {
  trialTick = null;
  element('trialStatus').textContent = trialHint;
}
const labels = { pelvis: 'Pelvis', chest: 'Trunk', head: 'Head', thigh: 'thigh', shin: 'shin', foot: 'foot',
  humerus: 'upper arm', ulna: 'forearm', hand: 'hand' };
const partNames = {};
for (const part of state.momentum.parts) {
  const [side, bone] = part.name.split(':');
  partNames[part.name] = bone ? (side === 'left' ? 'Left ' : 'Right ') + labels[bone] : labels[side];
  for (const id of ['part', 'target']) element(id).add(new Option(partNames[part.name], part.name));
}
element('target').value = 'left:hand';
for (const { joint } of muscle.muscles.pairs) {
  const [part, axis] = joint.name.split('/');
  const [side, bone] = part.split(':');
  const names = { shin: 'knee', foot: 'ankle', thigh: 'hip', humerus: 'shoulder', ulna: 'elbow', hand: 'wrist' };
  const label = bone ? (side === 'left' ? 'Left ' : 'Right ') + names[bone] : part === 'head' ? 'Neck' : 'Spine';
  element('axis').add(new Option(label + ' · ' + axis, joint.name));
}
element('axis').value = 'left:shin/pitch';
const jointPair = () => muscle.muscles.pairs[element('axis').selectedIndex];
const degrees = radians => Math.round(radians * 180 / Math.PI);
element('axis').onchange = () => {
  const { joint } = jointPair();
  element('angle').min = Math.ceil(joint.min * 180 / Math.PI);
  element('angle').max = Math.floor(joint.max * 180 / Math.PI);
  element('angle').value = degrees(joint.rest);
  muscle.disabled = '';
  muscle.goal = null;
};
element('axis').onchange();
element('cut').onclick = () => muscle.disabled = muscle.disabled ? '' : jointPair().joint.name;
element('freeTarget').onclick = () => muscle.goal = null;
element('angle').oninput = event => {
  muscle.goal = { joint: jointPair().joint, angle: Number(event.target.value) * Math.PI / 180 };
  dirty = true;
};
function driveStrength() {
  const value = Number(element('strength').value) / 100;
  gait.control.balance.strength = value;
  muscle.strength = element('release').getAttribute('aria-pressed') === 'true' ? 0 : value;
}
element('release').onclick = () => {
  element('release').setAttribute('aria-pressed', element('release').getAttribute('aria-pressed') !== 'true');
  driveStrength();
};
element('bend').onclick = () => muscle.crouch = !muscle.crouch;
element('lightPush').onclick = () => muscle.control.disturb('chest', 'push', 0, 15);
element('hardPush').onclick = () => muscle.control.disturb('chest', 'push', 0, 45);
function controller(next) {
  if (state === next) return;
  state = next;
  control = state.control;
  const active = state === muscle;
  document.body.classList.toggle('stance', active);
  element('muscle').setAttribute('aria-pressed', active);
  element('gait').setAttribute('aria-pressed', !active);
  element('hint').textContent = (active ? 'W walk · R run' : 'Drag to orbit · Scroll to zoom') + ' · Space to stop · P to pause';
  document.querySelector('[data-panel="practice"]').disabled = active;
  element('openTest').textContent = active ? 'Test balance' : 'Test balance & obstacles';
  element('sequence').textContent = active ? 'Replay repeats the same pushes and joint targets.' : 'Replay repeats the same inputs at the original speed.';
  element('repeat').disabled = true;
  element('reset').click();
  showPanel('motion');
}
element('muscle').onclick = () => controller(muscle);
element('gait').onclick = () => controller(gait);
function selectReference() {
  const match = element('style').value === 'match';
  muscle.reference = match ? input.cycle : undefined;
  element('styleHint').textContent = match ?
    (input.cycle ? 'CMU 02_01 walk' : 'Procedural walk') + ' and run with longer strides and cushioned soles. U releases drive.' :
    'Original foot timing and arm swing. U releases drive.';
  element('repeat').disabled = true;
  if (muscle.request) muscle.travelTo(muscle.request.gait, muscle.request.speed);
}
element('style').onchange = selectReference;
for (const name of ['Walk', 'Run']) {
  const speed = element('muscle' + name), gaitName = name.toLowerCase();
  element('stride' + name).onclick = () => {
    muscle.travelTo(muscle.request?.gait === gaitName ? null : gaitName, +speed.value);
    if (paused) element('pause').click();
  };
  speed.onchange = () => {
    if (muscle.request?.gait === gaitName) muscle.travelTo(gaitName, +speed.value);
  };
}
element('brake').onclick = () => muscle.travelTo(null);
for (const option of element('direction').options) element('aim').add(option.cloneNode(true));
element('anticipate').onchange = e => control.anticipate = e.target.checked;
function disturb(type) {
  cancelTrial();
  const angle = +element('aim').value * Math.PI / 180;
  const size = type === 'move' ? +element('excursion').value / 100 : +element('impact').value;
  control.disturb(element('target').value, type, size * Math.sin(angle), size * Math.cos(angle));
}
element('movePart').onclick = () => disturb('move');
element('shove').onclick = () => disturb('push');
for (const kind of ['hurdle', 'block']) element(kind).onclick = () => {
  cancelTrial();
  control.field.add(kind, +element('ahead').value);
};
element('clearBoxes').onclick = () => control.field.clear();
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];
let trial;
element('random').onchange = event => {
  cancelTrial();
  if (event.target.checked) control.randomize(seed(), +element('excursion').value / 100);
  else control.stopRandom();
};
function startTrial(fresh) {
  if (fresh) {
    const gait = element(state === muscle ? 'muscleTrial' : 'trialGait').value;
    const slider = state === muscle ? (gait === 'run' ? 'muscleRun' : 'muscleWalk') : (gait === 'run' ? 'runSpeed' : 'speed');
    trial = { seed: seed(), gait, speed: +element(slider).value,
      intensity: +element('excursion').value / 100 };
  }
  element('reset').click();
  if (state === gait) {
    const slider = element(trial.gait === 'run' ? 'runSpeed' : 'speed');
    slider.value = trial.speed;
    slider.oninput();
    element('trialGait').value = trial.gait;
    toggled.add(trial.gait === 'run' ? 'r' : 'w');
    steer();
  } else {
    element('muscleTrial').value = trial.gait;
    if (trial.gait !== 'stance') {
      const slider = element(trial.gait === 'run' ? 'muscleRun' : 'muscleWalk');
      slider.value = trial.speed;
      slider.oninput();
      muscle.travelTo(trial.gait, trial.speed);
    }
  }
  element('excursion').value = Math.round(trial.intensity * 100);
  element('excursion').oninput();
  element('random').checked = true;
  control.randomize(trial.seed, trial.intensity);
  element('sequence').textContent = 'Trial ' + trial.seed + (trial.gait !== 'stance' ? ' · ' + trial.speed + ' m/s' : '') +
    ' · Replay keeps current grip and strength.';
  element('repeat').disabled = false;
}
element('newTrial').onclick = () => startTrial(true);
element('repeat').onclick = () => startTrial(false);
element('part').onchange = event => camera.part = event.target.value;
element('adaptive').onchange = event => state.adaptive = event.target.checked;
const opposite = { w: 's', s: 'w', q: 'e', e: 'q', a: 'd', d: 'a' };
let paused = false, dirty = true, distance = 0, cost = 0, pending = 0;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
element('cycle').textContent = input.cycle ? 'Upper-body motion from CMU walk 02_01.' : 'Procedural gait. No cached walk recording.';

function steer() {
  if (state === muscle) return;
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
  if (event.ctrlKey || event.metaKey || event.altKey || event.target.matches('input[type=text],textarea')) return;
  const key = event.key.toLowerCase();
  if (state === muscle && !event.repeat && (key === ' ' || key === 'escape')) {
    event.preventDefault();
    return muscle.travelTo(null);
  }
  if (key === 'Escape' || key === ' ' && (held.size || toggled.size || !event.target.matches('button,select,input[type=checkbox]'))) {
    event.preventDefault();
    return stop();
  }
  if (event.repeat) return;
  if (key === 'k') return controller(state === muscle ? gait : muscle);
  if (state === muscle) {
    if (key === 'w') return element('strideWalk').click();
    if (key === 'r') return element('strideRun').click();
    if (key === 'l') return element('bend').click();
    if (key === 'u') return element('release').click();
    if (['g', 'h', 'b', 'x'].includes(key)) return;
  }
  const shortcut = { m: 'movePart', f: 'shove', h: 'hurdle', b: 'block', x: 'clearBoxes',
    p: 'pause', 0: 'reset', g: 'rise', l: 'lower', n: 'random' }[key];
  if (shortcut) {
    event.preventDefault();
    return element(shortcut).click();
  }
  if (key === '[' || key === ']') {
    const part = element('target');
    part.selectedIndex = (part.selectedIndex + (key === '[' ? -1 : 1) + part.length) % part.length;
    showPanel('test');
    dirty = true;
    return;
  }
  if (state === muscle || state.busy()) return;
  if (/^[1-6]$/.test(key)) return moves[+key - 1].click();
  if ('jwasdqer'.includes(key)) event.preventDefault();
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
  element('random').checked = false;
  cancelTrial();
  stop();
  if (paused) element('pause').click();
  distance = pending = 0;
  metrics.reset();
  if (state === muscle) {
    element('release').setAttribute('aria-pressed', false);
    driveStrength();
  }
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
  if (state === muscle) {
    const direction = angle - state.mass.yaw;
    return control.disturb('chest', 'push', impulse * Math.sin(direction), impulse * Math.cos(direction));
  }
  state.push(impulse * Math.sin(angle), impulse * Math.cos(angle));
};
for (const [id, unit] of [['muscleWalk', ' m/s'], ['muscleRun', ' m/s'], ['speed', ' m/s'], ['runSpeed', ' m/s'], ['push', ' N·s'], ['friction', ''],
  ['impact', ' N·s'], ['strength', '%'], ['excursion', '%'], ['ahead', ' m']]) {
  const slider = element(id);
  slider.oninput = () => {
    slider.style.setProperty('--progress', 100 * (slider.value - slider.min) / (slider.max - slider.min) + '%');
    element(id + 'Value').textContent = slider.value + unit;
    if (id === 'strength') driveStrength();
    if (id === 'speed' || id === 'runSpeed') steer();
    if (id === 'friction') {
      cancelTrial();
      muscle.friction = gait.friction = Number(slider.value);
      gait.runBlocked = false;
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
function showMuscles() {
  const pair = jointPair(), i = pair.joint.index;
  const slider = element('angle');
  if (!muscle.goal) slider.value = degrees(muscle.target[i]);
  slider.style.setProperty('--progress', 100 * (slider.value - slider.min) / (slider.max - slider.min) + '%');
  element('angleValue').textContent = (muscle.travel?.active && !muscle.goal ? 'Stride' : slider.value + '°') +
    ' · Actual ' + degrees(muscle.model.q[i]) + '°';
  element('freeTarget').disabled = !muscle.goal;
  element('cut').setAttribute('aria-pressed', !!muscle.disabled);
  element('cut').textContent = muscle.disabled ? 'Restore pair' : 'Disable pair';
  slider.disabled = muscle.bracing || muscle.fallen;
  for (const [i, id] of ['plus', 'minus'].entries()) {
    const unit = pair.units[i];
    element(id).textContent = unit.name;
    element(id + 'Force').textContent = Math.round(unit.activation * 100) + '% · ' + Math.round(unit.tensionN) + ' N';
    element(id + 'Level').value = unit.activation;
  }
  element('torque').textContent = pair.torque.toFixed(1) + ' N·m';
  element('bend').setAttribute('aria-pressed', muscle.crouch);
  for (const id of ['strideWalk', 'strideRun', 'lightPush', 'hardPush', 'release', 'apply']) element(id).disabled = muscle.fallen;
  element('bend').disabled = !!(muscle.fallen || muscle.travel?.active || muscle.request);
  element('brake').disabled = !muscle.request;
  element('strideWalk').setAttribute('aria-pressed', muscle.request?.gait === 'walk');
  element('strideRun').setAttribute('aria-pressed', muscle.request?.gait === 'run');
  const { cadence, speed, flight, knee, length } = metrics.values;
  element('stepDetail').hidden = !cadence;
  if (cadence) {
    element('stepTravel').textContent = Math.round(length * 100) + ' cm';
    element('stepKnee').textContent = degrees(knee) + '°';
    element('stepAir').textContent = Math.round(flight * 1000) + ' ms';
    const weight = muscle.model.com.kg * muscle.gravity;
    element('stepLoad').textContent = weight > 0 ? (metrics.values.peakN / weight).toFixed(2) + '× body weight' : '—';
  }
  element('strideStats').textContent = cadence ? speed.toFixed(2) + ' m/s · ' + Math.round(cadence) + ' steps/min' : 'Waiting for steps';
  element('grip').hidden = !!muscle.friction;
  element('grip').textContent = 'No grip. Horizontal pushes can cause a slide.';
  element('status').textContent = muscle.mode;
  element('response').textContent = muscle.fallen ? 'Reset · 0' :
    'CoM ' + muscle.mass.y.toFixed(2) + ' m · ' + Math.round(muscle.strength * 100) + '% drive' +
    (muscle.disabled ? ' · Pair off' : '');
}
function draw() {
  const { mass, support } = state;
  const { last, balance, field, contacts } = control;
  const event = last && state.time - last.time < 1.4 && !state.actionFrames;
  element('notice').textContent = event ? last.type + ' · ' + partNames[last.name] +
    (last.type === 'Move' ? '' : ' · ' + Math.hypot(last.x, last.z).toFixed(1) + ' N·s') : '';
  const tilt = Math.hypot(mass.pitch, mass.roll) * 180 / Math.PI;
  if (state === muscle) showMuscles();
  else showGait(tilt, field, contacts);
  element('balanceState').textContent = state.fallen ? 'Lost balance' : state.actionFrames ? 'Practice' :
    'Lean ' + tilt.toFixed(1) + '° · Mass shift ' + Math.round(1000 * Math.hypot(balance.x, balance.z)) + ' mm';
  element('movePart').disabled = element('shove').disabled = !!(state.actionFrames || state.fallen);
  const load = [0, 0];
  for (const point of support.points) load[point.side] += point.normal;
  const total = load[0] + load[1], percent = total ? Math.round(100 * load[0] / total) : 0;
  element('left').textContent = 'Left · ' + Math.round(load[0]) + ' N';
  element('right').textContent = 'Right · ' + Math.round(load[1]) + ' N';
  element('loads').firstElementChild.style.width = percent + '%';
  element('loads').classList.toggle('empty', !total);
  showMetrics(mass, total, percent);
  render(state, canvas.clientWidth, canvas.clientHeight, Math.min(1.5, devicePixelRatio));
}
function showGait(tilt, field, contacts) {
  const { mass } = state;
  const ahead = field.boxes.reduce((nearest, box) => {
    const d = (box.x - mass.x) * Math.sin(mass.yaw) + (box.z - mass.z) * Math.cos(mass.yaw);
    return d >= 0 ? Math.min(d, nearest) : nearest;
  }, Infinity);
  element('response').textContent = !state.fallen && !state.actionFrames ?
    [(control.task || (Number.isFinite(ahead) ? 'Obstacle' : '')), Number.isFinite(ahead) ? ahead.toFixed(1) + ' m' : '',
      tilt > 1 ? 'Lean ' + tilt.toFixed(1) + '°' : ''].filter(Boolean).join(' · ') : '';
  element('course').textContent = field.boxes.length + (field.boxes.length === 1 ? ' obstacle' : ' obstacles') +
    ' · ' + contacts + (contacts === 1 ? ' contact impulse' : ' contact impulses');
  element('hurdle').disabled = element('block').disabled = field.boxes.length >= 24;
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
  const { cadence, speed, contact } = metrics.values;
  element('average').textContent = cadence ? speed.toFixed(2) + ' m/s' : '—';
  element('cadence').textContent = cadence ? Math.round(cadence) + ' / min' : '—';
  element('contact').textContent = contact ? Math.round(1000 * contact) + ' ms' : '—';
  const feedback = state.running?.feedback;
  element('adjustment').textContent = !state.adaptive ? 'Running feedback off. Friction limits still apply.' :
    feedback ? 'Swing foot shift ' + Math.round(feedback.offset * 1000) + ' mm · Grip used ' +
      (state.running.airborne ? '—' : Math.round(feedback.effort * 100) + '%') :
      'Adjust foot placement and effort for pushes and grip.';
}
function showMetrics(mass, total, percent) {
  element('velocity').textContent = Math.hypot(mass.vx, mass.vz).toFixed(2) + ' m/s';
  const tracked = state.momentum.parts.find(p => p.name === camera.part) ?? state.momentum;
  const playback = state.actionFrames && !state.aerial;
  element('kg').textContent = tracked.kg.toFixed(2) + ' kg';
  element('linear').textContent = playback ? '—' : Math.hypot(...tracked.linear).toFixed(2) + ' kg·m/s';
  element('angular').textContent = playback ? '—' : Math.hypot(...tracked.angular).toFixed(2) + ' kg·m²/s';
  element('distance').textContent = distance.toFixed(1) + ' m';
  element('steps').textContent = state.steps;
  element('cost').textContent = cost.toFixed(2) + ' ms/tick';
  element('support').textContent = state.aerial?.support ?? (state.actionFrames ? 'Playback' : state.fallen ? 'Body' :
    state.running?.airborne || state.flight ? 'Airborne' : !total ? 'None' : percent === 100 ? 'Left' : percent === 0 ? 'Right' : 'Both');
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
    if (state === gait || state.travel?.active) metrics.sample(state);
    else metrics.reset();
    if (!state.fallen && !state.actionFrames) distance += Math.hypot(state.mass.vx, state.mass.vz) * state.dt;
    pending -= state.dt;
    ticks++;
  }
  if (ticks) cost = 0.94 * cost + 0.06 * (performance.now() - start) / ticks;
  if (dirty || ticks) draw();
  dirty = false;
  requestAnimationFrame(animate);
}
selectReference();
controller(muscle);
requestAnimationFrame(animate);
