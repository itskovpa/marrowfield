import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { balanceController } from '../src/motion/balance.mjs';
import { balanceView } from '../src/render/balance.mjs';

const element = id => document.getElementById(id);
const input = JSON.parse(element('input').textContent);
const rig = buildRig(buildBody(input.body)), state = balanceController(rig.body, 240, input.timing);
const canvas = element('stage'), view = balanceView(canvas, rig);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
let paused = false, impulse = 32, beltEnd = 0, cost = 0, dirty = true;
const settings = [
  ['load', ' kg', value => state.kg = value], ['push', ' N·s', value => impulse = value],
  ['gravity', ' m/s²', value => state.gravity = value], ['friction', '', value => state.friction = value],
];
for (const [id, unit, apply] of settings) {
  const slider = element(id);
  slider.oninput = () => {
    const value = Number(slider.value);
    slider.style.setProperty('--progress', 100 * (value - slider.min) / (slider.max - slider.min) + '%');
    element(id + 'Value').textContent = value + unit;
    apply(value);
  };
  slider.oninput();
}
element('timing').textContent = input.timing ? 'Reach timing fitted to CMU 15_06.' : 'Procedural timing. No cached reach recording.';
element('control').onchange = event => state.active = event.target.checked;
element('step').onchange = event => state.stepping = event.target.checked;
element('side').onchange = event => state.side = event.target.value;
element('disable').onchange = event => state.disabled = Number(event.target.value);
element('pause').onclick = () => {
  paused = !paused;
  element('pause').textContent = paused ? 'Resume' : 'Pause';
};
element('reset').onclick = () => {
  state.target = { z: 0.65, y: 1.18 };
  state.reset();
  beltEnd = 0;
  element('control').checked = true;
  if (paused) element('pause').click();
};
element('reach').onclick = () => state.reaching = !state.reaching;
element('belt').onclick = () => beltEnd = state.time + 0.55;
for (const [name, sign] of [['forward', 1], ['back', -1]]) {
  element(name).onclick = () => {
    const site = element('site').value, { hands, centers } = state.model;
    state.push(sign * impulse, site === 'hand' ? hands[state.side === 'left' ? 0 : 1] : centers[Number(site)]);
  };
}
function aim({ z, y }) {
  const middle = (state.feet[0].z + state.feet[1].z) / 2;
  state.target.z = clamp(z, middle + 0.2, middle + 0.89);
  state.target.y = clamp(y, 0.57, 1.75);
  state.reaching = dirty = true;
}
function drag(event) {
  const rect = canvas.getBoundingClientRect();
  aim(view.target(event.clientX - rect.left, event.clientY - rect.top));
}
canvas.onpointerdown = event => {
  canvas.setPointerCapture(event.pointerId);
  drag(event);
};
canvas.onpointermove = event => {
  if (canvas.hasPointerCapture(event.pointerId)) drag(event);
};
canvas.onkeydown = event => {
  const delta = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
  if (!delta) return;
  event.preventDefault();
  aim({ z: state.target.z + delta[0] * 0.025, y: state.target.y + delta[1] * 0.025 });
};
window.addEventListener('change', () => dirty = true);
window.addEventListener('click', () => dirty = true);
new ResizeObserver(() => dirty = true).observe(canvas);
let previous = performance.now(), pending = 0;
function animate(now) {
  if (!paused) pending = Math.min(0.08, pending + (now - previous) / 1000);
  previous = now;
  const start = performance.now();
  let ticks = 0;
  while (pending >= state.dt) {
    state.belt = state.time < beltEnd ? -0.36 : 0;
    state.step();
    pending -= state.dt;
    ticks++;
  }
  if (ticks) cost = 0.94 * cost + 0.06 * (performance.now() - start) / ticks;
  if (ticks || dirty) {
    dirty = false;
    const { com, contacts, hands } = state.model, hand = hands[state.side === 'left' ? 0 : 1];
    const distance = Math.hypot(hand.y - state.target.y, hand.z - state.target.z);
    const reaction = contacts.reduce((sum, site) => sum + site.normalNs, 0) / state.dt;
    element('status').textContent = state.fallen ? 'Fallen · reset to stand' : !state.active ? 'Drive off' :
      state.swing ? 'Recovery step' : state.reaching ? distance < 0.015 ? 'On target' : 'Reaching' : 'Standing';
    element('reach').textContent = state.reaching ? 'Release' : 'Reach';
    element('height').textContent = com.y.toFixed(2) + ' m';
    element('force').textContent = Math.round(reaction) + ' N';
    element('error').textContent = state.reaching ? Math.round(distance * 1000) + ' mm' : '—';
    element('countSteps').textContent = state.steps;
    element('cost').textContent = cost.toFixed(2) + ' ms/tick';
    view.render(state, canvas.clientWidth, canvas.clientHeight, Math.min(1.5, devicePixelRatio),
      element('layer').value, element('guides').checked);
  }
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
