import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { navigationView } from '../src/render/navigation.mjs';

const el = id => document.getElementById(id);
const input = JSON.parse(el('input').textContent);
const canvas = el('stage'), view = navigationView(canvas, buildRig(buildBody(input.body)));
let gait = 'walk', agent, elapsed, last, paused, top = false;
let logged;
const labels = {
  brake: 'Brake before walking', wait: 'Wait for clearance', resume: 'Start walking',
  bypass: 'Plan detour', return: 'Return to the center line', sidestep: 'Step aside', align: 'Step across',
  clear: 'Corridor clear', appear: 'Barrier appears', second: 'Second barrier appears', close: 'Opening closed',
  restore: 'Opening restored', reopen: 'Second barrier clears', switch: 'Opening changes sides',
};

function logEvent(time, label) {
  const li = document.createElement('li');
  li.textContent = time.toFixed(2) + ' s  ·  ' + label;
  el('log').append(li);
}

function redraw() {
  const { clientWidth: w, clientHeight: h } = canvas;
  if (!w || !h) return;
  Object.assign(view.camera, { yaw: top ? Math.PI : 2.68, tilt: top ? 1.33 : .47, zoom: top ? .37 : .56, ahead: 1.35 });
  const s = view.draw(elapsed, w, h, Math.min(1.5, devicePixelRatio));
  el('mode').textContent = s.mode;
  el('time').textContent = s.time.toFixed(1) + ' s';
  el('speed').textContent = s.speed.toFixed(2) + ' m/s';
  el('offset').textContent = 'Offset ' + s.offset.toFixed(2) + ' m';
  el('distance').textContent = s.progress.toFixed(1) + ' / ' + s.distance.toFixed(1) + ' m';
  el('switch').disabled = !s.canSwitch;
  while (logged < s.events.length) {
    const event = s.events[logged++];
    logEvent(event.time, labels[event.type] + (event.side ? event.side > 0 ? ' left' : ' right' : ''));
  }
  if (agent.result.status !== 'moving') el('pause').textContent = 'Replay';
}
function start() {
  const route = el('scene').value, policy = input[el('policy').value];
  el('source').textContent = policy.offset.toFixed(2) + ' m offset · ' + policy.span.toFixed(2) + ' m approach';
  const reference = el('style').value === 'match' ? input.cycle : undefined;
  agent = view.reset(Number(route) || 901, gait, Number(route) ? 'detour' : route, policy, reference);
  logged = 0;
  el('switch').hidden = route !== 'manual';
  el('routeHint').textContent = ({
    redirect: 'The opening switches at ' + (gait === 'walk' ? '5.25' : '9.05') + ' s. Watch the sideways steps.',
    manual: 'Press G once after the barrier appears. A late switch can block the walker.',
    close: 'The corridor closes, then the original opening returns.',
    cross: 'A second barrier closes the detour for a few seconds.',
    late: 'A second barrier interrupts the return to the center line.',
  })[route] ?? '';
  elapsed = 0;
  last = performance.now();
  paused = false;
  el('log').replaceChildren();
  el('pause').textContent = 'Pause  P';
  for (const id of ['walk', 'run']) el(id).setAttribute('aria-pressed', id === gait);
  redraw();
}
function update(now) {
  if (!paused && agent.result.status === 'moving') {
    elapsed += Math.max(0, Math.min(.12, (now - last) / 1000));
    redraw();
  }
  last = now;
  requestAnimationFrame(update);
}
for (const id of ['walk', 'run']) el(id).onclick = () => { gait = id; start(); };
el('style').onchange = el('policy').onchange = el('scene').onchange = el('reset').onclick = start;
el('camera').onclick = () => { top = !top; redraw(); };
el('switch').onclick = () => {
  if (view.switchSide()) {
    el('routeHint').textContent = 'Switched at ' + agent.result.time.toFixed(2) + ' s. Replay to try another timing.';
    redraw();
  }
};
el('load').onclick = () => el('file').click();
el('file').onchange = async () => {
  const file = el('file').files[0];
  if (!file) return;
  try {
    if (file.size > 1e6) throw new Error();
    const { version, generation, policy } = JSON.parse(await file.text());
    if (version !== 1 || !Number.isSafeInteger(generation) || generation < 1 ||
        !Number.isFinite(policy.offset) || policy.offset <= 0 || policy.offset > 1.5 ||
        !Number.isFinite(policy.span) || policy.span < 1 || policy.span > 4) throw new Error();
    input.saved = policy;
    const select = el('policy');
    if (!select.querySelector('[value=saved]')) select.add(new Option('Checkpoint', 'saved'));
    select.value = 'saved';
    el('notice').textContent = 'Loaded generation ' + generation + ' on the local course.';
    start();
  } catch {
    el('notice').textContent = 'Choose a navigation checkpoint in JSON format.';
  }
  el('file').value = '';
};
el('pause').onclick = () => {
  if (agent.result.status !== 'moving') return start();
  paused = !paused;
  el('pause').textContent = paused ? 'Resume  P' : 'Pause  P';
};
window.onkeydown = e => {
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
  const id = { w: 'walk', r: 'run', p: 'pause', 0: 'reset', v: 'camera', g: 'switch' }[e.key.toLowerCase()];
  if (id) { e.preventDefault(); el(id).click(); }
};
new ResizeObserver(redraw).observe(canvas);
start();
requestAnimationFrame(update);
