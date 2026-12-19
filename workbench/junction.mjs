import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { trafficScene } from '../src/training/traffic-scenes.mjs';
import { readTraffic } from '../src/training/traffic-search.mjs';
import { guardedTraffic } from '../src/training/right-of-way.mjs';
import { sharedReplay } from '../src/training/shared-replay.mjs';
import { junctionView, routeColors } from '../src/render/junction.mjs';

const el = id => document.getElementById(id);
const input = JSON.parse(el('input').textContent);
const canvas = el('stage'), body = buildBody(input.body);
const view = junctionView(canvas, buildRig(body));
const hints = {
  crossing: 'Watch East brake for North. Turn observation off to repeat the approach.',
  running: 'Both run. Watch how early East starts braking.',
  three: 'Two walkers must wait for the crossing to clear.',
  mixed: 'Try both physics rates and compare who yields first.',
  reopen: 'The gate blocks North, then opens at 9 seconds.',
  bypass: 'North has room to walk around the barrier.',
  convoy: 'Both walkers take the same gap. The rear goal leaves less room to turn back.',
  short: 'The rear goal is too close to the gate. Expect a wait and a timeout.',
  sealed: 'The north gate stays shut. Watch East continue.',
  exchange: 'Both walkers use the training baseline for this two-touch contact test.',
  recovered: 'Seed 2412527122. Compare the default overlap with the generation 4 checkpoint from seed 7321.',
  loss: 'Seed 4250850658. Both rules finish. Check the closest gap against the 0.90 m target.',
  overlap: 'Seed 3231199606. Finish with Default, then try Reserve detours. Compare when East brakes.',
};
const replays = { recovered: 2412527122, loss: 4250850658, overlap: 3231199606 };
const previous = new Map();
let record, index, mode, last, carry, checkpoint, logSize, preferredStyle = el('style').value;
let observe = true, overview = false, yaw, drag;
const current = () => record.frames[index];
const done = () => current().status !== 'moving';
const seconds = t => t.toFixed(2) + ' s';
function eventLabel(e) {
  const action = e.type === 'yield' ? 'yield to ' + e.peer : e.type === 'clear' ? 'clear of ' + e.peer :
    e.type === 'touch' ? 'touch · ' + e.link.replace(':', ' ') : e.type;
  return seconds(e.tick / record.hz) + '   ' + e.id + ' · ' + action;
}
function draw() {
  const { clientWidth: w, clientHeight: h } = canvas;
  if (w && h) view.draw(record, index, w, h, { overview, yaw, density: Math.min(1.5, devicePixelRatio) });
}
function display() {
  const f = current(), busy = mode === 'finish';
  if (done()) mode = 'pause';
  const close = f.separation < .9 * body.scale;
  const waiting = f.people.findIndex(p => p.heldBy);
  const title = f.status === 'stopped' ? close ? 'Arrived too close' : 'All arrived' :
    done() ? ({ overlap: 'Overlap detected', timeout: 'Timed out', fell: 'Lost balance',
      blocked: 'Blocked', missed: 'Missed goal' }[f.status] ?? f.status) :
    waiting >= 0 ? record.cast[waiting].id + ' yields' : f.boxes.length ? 'Gate in place' :
    f.prop ? 'Ball in play' : 'On course';
  el('phase').textContent = title[0].toUpperCase() + title.slice(1);
  el('phase').dataset.alert = close || (done() && f.status !== 'stopped');
  el('detail').textContent = f.failure ? [f.failure.id, f.failure.other].filter(Boolean).join(' / ') + ' · tick ' + f.tick :
    f.prop ? 'Ball · ' + Math.hypot(...f.prop.velocity).toFixed(2) + ' m/s' :
    (observe ? 'Observing' : 'Blind') + ' · ' + record.hz + ' Hz · ' + f.people.filter(p => p.arrival).length +
    '/' + f.people.length + ' arrived';
  el('closest').textContent = Number.isFinite(f.separation) ? f.separation.toFixed(2) + ' m' : '—';
  el('closestFrame').disabled = !Number.isFinite(record.frames.at(-1).separation);
  if (done()) {
    const rule = !observe ? 'Blind' : el('policy').value === 'local' ?
      'Seed ' + checkpoint.seed + ' · gen ' + checkpoint.generation : el('policy').selectedOptions[0].textContent;
    const yielded = record.log.find(e => e.type === 'yield');
    previous.set(el('scene').value, [rule, el('style').selectedOptions[0].textContent, record.hz + ' Hz', title, seconds(f.time), el('closest').textContent,
      yielded ? yielded.id + ' yielded first' : 'no yield'].join(' · '));
  }
  el('time').textContent = seconds(f.time);
  el('timeline').max = record.frames.length - 1;
  el('timeline').value = index;
  el('timeline').setAttribute('aria-valuetext', seconds(f.time));
  el('play').firstElementChild.textContent = done() ? 'Replay' : mode === 'pause' ? 'Play' : 'Pause';
  el('prev').disabled = index === 0;
  el('next').disabled = done();
  el('finish').disabled = done() || busy;
  el('finish').firstChild.textContent = busy && !done() ? 'Solving ' : 'Finish ';
  f.people.forEach((p, i) => {
    const row = el('people').children[i];
    row.children[1].textContent = p.heldBy ? 'yields to ' + p.heldBy : p.motion;
    row.children[2].textContent = p.arrival ? (100 * p.error).toFixed(1) + ' cm off' : p.speed.toFixed(2) + ' m/s';
  });
  if (logSize !== f.logSize) {
    logSize = f.logSize;
    const entries = record.log.slice(0, logSize).map((event, i) => {
      const item = document.createElement('li');
      const jump = document.createElement('button');
      jump.textContent = eventLabel(event);
      jump.onclick = () => seek(record.frames.findIndex(frame => frame.logSize > i));
      item.append(jump);
      return item;
    });
    el('log').replaceChildren(...entries.reverse());
    if (!entries.length) el('log').textContent = 'No decisions yet';
  }
  draw();
}
function start() {
  const kind = el('scene').value;
  const convoy = kind === 'convoy' || kind === 'short';
  const scene = trafficScene(convoy ? { kind: 'convoy', seed: 4, setback: kind === 'short' ? 2.5 : 1.6 } :
    replays[kind] ? { kind: 'detour', seed: replays[kind] } : { kind });
  el('compare').hidden = !previous.has(kind);
  el('compare').lastElementChild.textContent = previous.get(kind) ?? '';
  const rule = el('policy').value;
  // Keep the calibrated two-touch foot path for the ball benchmark.
  const style = el('style');
  if (!style.disabled) preferredStyle = style.value;
  style.disabled = !!scene.ball;
  style.value = scene.ball ? 'basic' : preferredStyle;
  if (el('style').value === 'match') {
    for (const route of scene.routes) route.reference = input.cycle;
  }
  const traffic = rule === 'guard' ? guardedTraffic : rule === 'local' ? checkpoint.policy : undefined;
  record = sharedReplay(body, scene, { hz: Number(el('hz').value), seconds: kind === 'sealed' ? 15 : 30,
    traffic, decide: observe ? undefined : () => null });
  el('people').replaceChildren(...record.cast.map(({ id }, i) => {
    const row = document.createElement('div');
    row.className = 'actor';
    const name = document.createElement('b');
    name.textContent = id;
    name.style.color = routeColors[i];
    row.append(name, document.createElement('span'), document.createElement('span'));
    return row;
  }));
  el('hint').textContent = observe ? hints[kind] : 'Peer observation is off. The physics and overlap checks still run.';
  el('observe').setAttribute('aria-pressed', observe);
  el('observe').firstChild.textContent = observe ? 'Observe ' : 'Blind ';
  el('policy').disabled = !observe;
  el('load').disabled = !observe;
  el('notice').textContent = observe && rule === 'guard' ?
    'Allow space for a peer to leave its lane and return. This can add waiting time.' : observe && rule === 'local' ?
    'Experimental rule loaded locally. Select Default to compare.' :
    'Trial, observation and physics changes restart the simulation.';
  yaw = convoy || kind === 'exchange' ? -1.15 : -.74;
  carry = index = 0;
  mode = 'play';
  logSize = -1;
  display();
  last = performance.now();
}
function seek(to) {
  mode = 'pause';
  index = Math.max(0, Math.min(record.frames.length - 1, to));
  carry = 0;
  display();
}
function update(now) {
  if (mode === 'finish') {
    // Limit each burst so the view and pause button stay responsive.
    const until = performance.now() + 24;
    do record.advance(); while (record.frames.at(-1).status === 'moving' && performance.now() < until);
    index = record.frames.length - 1;
    display();
  } else if (mode === 'play') {
    carry += Math.min(.12, Math.max(0, (now - last) / 1000)) * Number(el('rate').value) * 30;
    const n = Math.floor(carry);
    if (n) {
      carry -= n;
      const missing = index + n + 1 - record.frames.length;
      if (missing > 0) record.advance(missing);
      index = Math.min(index + n, record.frames.length - 1);
      display();
    }
  }
  last = now;
  requestAnimationFrame(update);
}
el('style').onchange = el('scene').onchange = el('hz').onchange = el('policy').onchange = el('reset').onclick = start;
el('observe').onclick = () => { observe = !observe; start(); };
el('timeline').oninput = e => seek(Number(e.target.value));
el('play').onclick = () => {
  if (done()) seek(0);
  mode = mode === 'pause' ? 'play' : 'pause';
  last = performance.now();
  display();
};
el('prev').onclick = () => seek(index - 1);
el('closestFrame').onclick = () => {
  const min = record.frames.at(-1).separation;
  seek(record.frames.findIndex(f => f.separation === min));
};
el('next').onclick = () => {
  if (index === record.frames.length - 1) record.advance();
  seek(index + 1);
};
el('finish').onclick = () => { mode = 'finish'; };
el('view').onclick = () => {
  overview = !overview;
  el('view').firstChild.textContent = overview ? 'Follow ' : 'Overview ';
  draw();
};
canvas.onpointerdown = e => {
  canvas.setPointerCapture(e.pointerId);
  drag = { start: e.clientX, yaw };
};
canvas.onpointermove = e => {
  if (!drag) return;
  yaw = drag.yaw + (e.clientX - drag.start) * .009;
  draw();
};
canvas.onlostpointercapture = () => { drag = null; };
el('load').onclick = () => el('file').click();
el('file').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = '';
  try {
    if (file.size > 1000000) throw new RangeError();
    checkpoint = readTraffic(JSON.parse(await file.text()));
  } catch {
    el('notice').textContent = 'Invalid traffic checkpoint. Current trial unchanged.';
    return;
  }
  const policy = el('policy');
  policy.options[2] = new Option('Experimental · generation ' + checkpoint.generation, 'local');
  policy.value = 'local';
  start();
};
const keys = { p: 'play', j: 'prev', n: 'next', f: 'finish', b: 'observe', v: 'view', c: 'closestFrame', 0: 'reset' };
window.onkeydown = e => {
  if (e.altKey || e.ctrlKey || e.metaKey || (e.repeat && !['j', 'n'].includes(e.key))) return;
  if (/^[1-9]$/.test(e.key)) {
    e.preventDefault();
    el('scene').selectedIndex = Number(e.key) - 1;
    start();
  } else {
    const action = keys[e.key.toLowerCase()];
    if (action) { e.preventDefault(); el(action).click(); }
  }
};
start();
new ResizeObserver(draw).observe(canvas);
requestAnimationFrame(update);
