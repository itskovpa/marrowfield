import { buildRig } from '../src/anatomy/rig.mjs';
import { inspectedPairs, inspectSurface } from '../src/geometry/crossings.mjs';
import { nearestGap, surfaceGap } from '../src/geometry/proximity.mjs';
import { recordLift, recovery } from '../examples/lift.mjs';
import { poseAngle, radians, readSession, refreshMotion } from '../examples/arm.mjs';
import { controls, framesAt, inView, pairedGroups, readPose, regionParts, scopes } from '../examples/pose.mjs';
import { createViewport } from './viewport.mjs';
import { icon, makeTree, slider } from './controls.mjs';
import { releasePanel } from './release.mjs';
import { scoreShot } from '../examples/target.mjs';
import { refreshShot } from '../examples/contraction.mjs';

const element = id => document.getElementById(id);
const defaults = () => readSession(JSON.parse(element('defaults').textContent));
let session = defaults();
let isolated = false, playing = false, preview = true, animation, notice;
const editor = () => session.recipe.workbench;
const selected = () => session.rig.templates.find(part => part.id === editor().selected);
const anchor = element('anchor');
const key = () => `${editor().selected}:${anchor.selectedIndex}`;
const sides = document.querySelectorAll('[data-side]');
const marks = element('marks'), axes = element('axes'), compare = element('compare');
const scope = element('scope'), angle = element('angle');
const surface = element('surface');
const layer = element('layer'), loadSide = element('load-side');
const joints = element('joints'), take = element('take');
const scrub = element('scrub'), play = element('play');
const report = element('crossings');
const clearance = element('clearance'), otherBone = element('other-bone');
for (const item of document.querySelectorAll('[data-icon]')) item.prepend(icon(item.dataset.icon));
const highlight = makeTree(element('bones'), session.rig.templates, selectBone);
element('count').textContent = `${session.rig.parts.length} bones`;
const viewport = createViewport(element('scene'), element('guides'), selectBone, (zoom, preset) => {
  element('magnification').textContent = `${Math.round(zoom * 100)}%`;
  if (preset) angle.value = preset;
});

function render(refit = false, probe = null) {
  if (!probe && report.textContent) {
    report.textContent = '';
    clearance.hidden = true;
    otherBone.onchange = null;
  }
  surface.hidden = isolated || !['body', 'hand'].includes(editor().scope) || !!session.contraction;
  layer.hidden = isolated || !session.contraction;
  viewport.update(session, {
    isolate: isolated, marks: marks.checked, axes: axes.checked,
    compare: compare.checked, marker: element('attachments').hidden ? -1 : anchor.selectedIndex,
    animate: playing, probe,
  }, refit);
}

function showMessage(text) {
  const message = element('message');
  message.textContent = text;
  message.hidden = false;
  clearTimeout(notice);
  notice = setTimeout(() => { message.hidden = true; }, 4000);
}

function rebuild() {
  session.rig = buildRig(session.lift.body, editor().widths);
  session.arm = session.rig.arm;
  refreshMotion(session);
  updateShape();
  updateMotion(true);
}

const dimensions = [
  ['heightM', 'Height', 1400, 2200, 'all'], ['shoulderWidthM', 'Shoulder span', 320, 500, 'trunk'],
  ['upperArmM', 'Upper arm', 260, 390, 'arm'], ['forearmM', 'Forearm', 210, 330, 'arm'], ['handM', 'Hand', 140, 220, 'arm'],
  ['kneeHeightM', 'Knee height', 420, 530, 'leg'], ['footM', 'Foot length', 210, 300, 'leg'],
].map(([id, name, min, max, group]) => {
  const set = slider(element('measurements'), id, name, 'mm', 1, value => {
    const scale = id === 'heightM' ? 1 : session.lift.body.scale;
    const length = Math.max(min / 1000 * scale, Math.min(max / 1000 * scale, value / 1000));
    if (id === 'heightM') {
      const ratio = length / session.recipe.body.heightM;
      for (const dimension of dimensions) dimension.resize(ratio, length / 1.76);
    }
    session.recipe.body[id] = length;
    session.lift = recordLift(session.recipe, 240, !!session.contraction);
    rebuild();
  });
  return {
    resize(ratio, scale) {
      if (id !== 'heightM') session.recipe.body[id] = Math.max(min / 1000 * scale, Math.min(max / 1000 * scale, session.recipe.body[id] * ratio));
    },
    update(active) {
      element(id).parentElement.hidden = group !== 'all' && group !== active;
      const scale = id === 'heightM' ? 1 : session.lift.body.scale;
      set(session.recipe.body[id] * 1000, Math.ceil(min * scale), Math.floor(max * scale));
    },
  };
});
const width = slider(element('measurements'), 'width', 'Bone width', '%', 1, value => {
  const { widths, selected } = editor();
  if (value === 100) delete widths[selected];
  else widths[selected] = value / 100;
  rebuild();
});

function updateShape() {
  for (const dimension of dimensions) dimension.update(jointGroup(selected()));
  width((editor().widths[editor().selected] ?? 1) * 100, 85, 115);
}

const coordinates = ['X', 'Y', 'Z'].map((axis, index) =>
  slider(element('coordinates'), `offset${axis}`, `${axis} offset`, 'mm', 0.1, value => {
    const offset = editor().offsets[key()] ??= [0, 0, 0];
    offset[index] = value;
    updateOffset();
  }));

function updateOffset() {
  marks.checked = true;
  const delta = editor().offsets[key()] ?? [0, 0, 0];
  coordinates.forEach((set, index) => set(delta[index], -8, 8));
  render();
}

function showAttachments(visible) {
  element('shape').setAttribute('aria-pressed', !visible);
  element('points').setAttribute('aria-pressed', visible);
  element('dimensions').hidden = visible;
  element('attachments').hidden = !visible;
  if (visible) updateOffset();
  else render();
}

function jointGroup(part) {
  return ({ hand: 'arm', foot: 'leg' })[part.area] ?? part.area;
}

function selectBone(id, side) {
  if (side) editor().side = side;
  for (const button of sides) button.setAttribute('aria-pressed', button.dataset.side === editor().side);
  editor().selected = id;
  const part = selected();
  if (!inView(part.area, scope.value)) editor().scope = scope.value = part.area;
  joints.value = part.area === 'hand' ? (part.group === 'Wrist' ? 'hand' : part.group.toLowerCase()) : jointGroup(part);
  updateJoints();
  element('name').textContent = part.name;
  const prefix = part.paired ? editor().side === 'left' ? 'Left' : 'Right' : 'Midline';
  element('path').textContent = `${prefix} · ${part.group}`;
  highlight(part);
  anchor.replaceChildren(...part.landmarks.map(({ name }) => new Option(name)));
  updateShape();
  if (!element('attachments').hidden) updateOffset();
  if (isolated) viewport.fit();
  render();
}

for (const button of sides) button.onclick = () => selectBone(editor().selected, button.dataset.side);
element('shape').onclick = () => showAttachments(false);
element('points').onclick = () => showAttachments(true);
anchor.onchange = updateOffset;
element('clear').onclick = () => { delete editor().offsets[key()]; updateOffset(); };
element('minus').onclick = () => viewport.magnify(0.8);
element('plus').onclick = () => viewport.magnify(1.25);
element('fit').onclick = viewport.fit;
function showSkin(enabled, muscles = false) {
  editor().skin = enabled;
  if (muscles) editor().layer = 'muscles';
  else if (!session.contraction && editor().layer === 'muscles') editor().layer = enabled ? 'skin' : 'bones';
  element('skin').setAttribute('aria-pressed', enabled);
  element('muscles').setAttribute('aria-pressed', muscles);
  element('skeleton').setAttribute('aria-pressed', !enabled && !muscles);
}
for (const button of surface.children) button.onclick = () => {
  showSkin(button.id === 'skin', button.id === 'muscles');
  render();
};
function orientCamera() {
  const laneView = angle.value === 'orbit' && scope.value === 'body' && session.contraction?.shot;
  viewport.orient(laneView ? 'target' : angle.value, scope.value);
}
angle.onchange = orientCamera;
for (const toggle of [marks, axes, compare]) toggle.onchange = () => render();
function isolate(value) {
  isolated = value;
  element('isolate').setAttribute('aria-pressed', value);
  render();
}
element('isolate').onclick = () => isolate(!isolated);
scope.onchange = () => {
  editor().scope = scope.value;
  isolate(false);
  if (!inView(selected().area, scope.value)) selectBone(scopes[scope.value]);
  if (scope.value === 'foot') angle.value = 'top';
  else if (angle.value === 'top') angle.value = 'orbit';
  if (angle.value === 'orbit' || angle.value === 'top') orientCamera();
  updateJoints();
};

const bend = slider(element('elbow'), 'bend', 'Elbow flexion', '°', 1, value => {
  stop();
  editor().manualDeg = value;
  updateMotion(true);
});
const turn = slider(element('elbow'), 'turn', 'Forearm turn', '°', 1, value => {
  editor().turnDeg = value;
  turn(value);
  render(true);
});
const yaw = slider(element('elbow'), 'yaw', 'Axis yaw', '°', 0.1, value => {
  editor().yawDeg = value;
  axes.checked = true;
  yaw(value);
  if (session.release) restartRelease();
  else render(true);
});
const updateRelease = releasePanel(element, (id, value) => {
  editor().release[id] = value;
  restartRelease();
});

function restartRelease() {
  refreshMotion(session);
  seek(0);
}

const layerNotes = {
  bones: 'Joint motion comes from opposing muscle forces. No motor drives this take.',
  ligaments: 'Gold fibers are in tension. Teal fibers are slack. Values show the load-side elbow.',
  muscles: 'Red shows muscle, ivory shows tendon. Detailed paths follow the pose. Only the 48 reduced units drive forces.',
  fascia: 'Teal to gold shows fascia movement from 0 to 5 mm. Only modeled regions are covered.',
  skin: '14 simplified joints drive the pose. Fascia transfers muscle bulge to skin. Values show the load-side elbow.',
  cached: 'Skin replays a 30 Hz deformation cache. Changing the motion rebuilds it.',
  base: 'Same joint angles, without tissue displacement. Compare with Coupled skin.',
};
function describeLayer() {
  if (layer.value === 'cached' || layer.value === 'muscles') {
    element('layer-note').textContent = layerNotes[layer.value];
    return;
  }
  element('layer-note').textContent = editor().take === 'kick' || session.contraction?.shot ?
    'The leg on the loaded side kicks with the pelvis supported. Values show knee flexion, hamstring and quadriceps tension, and passive torque. The load stays at the palm.' : layerNotes[layer.value];
}
function resample() {
  stop();
  refreshMotion(session);
  updateMotion(true);
}
const targetSettings = [
  ['massKg', 'Ball mass', 'kg', 0.01, 0.2, 2], ['gustN', 'Gust force', 'N', 0.05, -0.6, 0.6], ['seed', 'Terrain seed', '', 1, 0, 65535],
].map(([key, label, unit, step, low, high]) => {
  const set = slider(element('lane-settings'), key, label, unit, step, value => {
    editor().target[key] = key === 'seed' ? Math.round(value) : value;
    set(editor().target[key]);
    stop();
    refreshShot(session);
    updateMotion(true);
  });
  return () => set(editor().target[key], low, high);
});
element('shoot').onclick = () => {
  seek(0);
  togglePlay();
};
const drive = slider(element('stimulus'), 'drive', 'Muscle drive', '%', 1, value => {
  editor().drive = value / 100;
  drive(value);
  resample();
});
const slack = slider(element('stimulus'), 'slack', 'Ligament slack', 'mm', 0.1, value => {
  editor().release.slackMm = value;
  slack(value);
  resample();
});
loadSide.onchange = () => {
  editor().loadSide = loadSide.value;
  resample();
};
layer.onchange = () => {
  editor().layer = layer.value;
  describeLayer();
  render();
};
const jointPanels = Object.entries(controls).map(([group, entries]) => {
  const panel = document.createElement('div');
  element('pose').append(panel);
  const angles = () => pairedGroups.includes(group) ? editor().pose[editor().side] : editor().pose;
  const setters = entries.map(([id, name, min, max]) => {
    const set = slider(panel, id, name, '°', 1, value => {
      stop();
      angles()[id] = value;
      set(value);
      updateMotion(true);
    });
    return () => set(angles()[id], min, max);
  });
  return () => {
    panel.hidden = group !== joints.value;
    if (!panel.hidden) for (const set of setters) set();
  };
});

function updateJoints() {
  const previewTake = ['stride', 'hands'].includes(editor().take);
  const active = !!session.contraction;
  if (!active) showSkin(editor().skin, !editor().skin && editor().layer === 'muscles');
  element('contraction').hidden = !active;
  element('target').hidden = !session.contraction?.shot;
  if (session.contraction?.shot) for (const update of targetSettings) update();
  if (active) {
    loadSide.value = editor().loadSide;
    layer.value = editor().layer;
    const kick = editor().take === 'kick' || !!session.contraction.shot;
    element('active-title').textContent = kick ? 'Knee flexion' : 'Muscle lift';
    element('flexor-label').textContent = kick ? 'Hamstrings' : 'Flexors';
    element('extensor-label').textContent = kick ? 'Quads' : 'Triceps';
    describeLayer();
    drive(editor().drive * 100, 0, 100);
    slack(editor().release.slackMm, 0, 6);
  }
  take.value = editor().take;
  element('stride-note').hidden = !previewTake;
  element('pose').hidden = joints.hidden = previewTake || active;
  element('interaction').hidden = !active && (editor().take !== 'lift' || !['body', 'arm', 'elbow', 'hand'].includes(scope.value));
  element('elbow').hidden = joints.value !== 'arm';
  element('bend').parentElement.hidden = editor().take === 'passive';
  for (const update of jointPanels) update();
  turn(editor().turnDeg, 0, 125);
  yaw(editor().yawDeg, -8, 8);
}
joints.onchange = updateJoints;
take.onchange = () => {
  stop();
  editor().take = take.value;
  refreshMotion(session);
  if (session.contraction) {
    editor().scope = scope.value = 'body';
    angle.value = 'orbit';
    orientCamera();
    preview = true;
    if (session.contraction.shot) editor().frame = 145;
    marks.checked = false;
    isolate(false);
    element('contraction').parentElement.scrollTop = 0;
  } else if (take.value === 'hands') {
    editor().frame = 0;
    editor().scope = scope.value = 'hand';
    angle.value = 'orbit';
    marks.checked = false;
    const muscles = editor().layer === 'muscles';
    showSkin(!muscles, muscles);
    selectBone('scaphoid');
    isolate(false);
    orientCamera();
  } else if (session.release) {
    editor().frame = 0;
    editor().scope = scope.value = 'elbow';
    angle.value = 'orbit';
    viewport.orient(angle.value, scope.value);
    marks.checked = false;
    isolate(false);
    selectBone('ulna');
    element('release').parentElement.scrollTop = 0;
  } else if (scope.value === 'elbow' && take.value === 'stride') {
    scope.value = 'body';
    scope.onchange();
  }
  updateJoints();
  updateField();
  updateMotion(true);
};
element('rest').onclick = () => {
  stop();
  Object.assign(editor(), { pose: readPose(), take: 'lift', turnDeg: 0, yawDeg: 0, manualDeg: 0 });
  refreshMotion(session);
  updateJoints();
  updateField();
  updateMotion(true);
};
element('check').onclick = () => {
  stop();
  const parts = regionParts(session), frames = framesAt(session);
  const index = parts.findIndex(part => part.bone === editor().selected && (!part.side || part.side === editor().side));
  const surfaces = parts.map(part => inspectSurface(part, frames[part.frame]));
  const pairs = inspectedPairs(parts, surfaces);
  const nearest = nearestGap(surfaces, index);
  report.textContent = pairs.length ? `${pairs.length} crossing ${pairs.length === 1 ? 'pair' : 'pairs'}: ` +
    pairs.map(pair => pair.join(' / ')).join(', ') : `No crossings detected among ${parts.length} bones.`;
  clearance.hidden = !nearest;
  if (!nearest) return;
  function name(part) {
    if (!part.side) return part.name;
    const side = part.side === 'left' ? 'Left' : 'Right';
    if ((part.area === 'hand' || part.area === 'foot') && !['Wrist', 'Tarsals'].includes(part.group)) {
      return `${side} ${part.group.toLowerCase()} · ${part.name}`;
    }
    return `${side} ${part.name.toLowerCase()}`;
  }
  element('measure-from').textContent = `${name(parts[index])} to`;
  const choices = parts.flatMap((part, item) => item === index ? [] : [new Option(name(part), String(item))]);
  otherBone.replaceChildren(...choices.sort((first, second) => first.text.localeCompare(second.text)));
  otherBone.value = String(nearest.index);
  function measure(gap) {
    const pair = parts[Number(otherBone.value)];
    const crossing = pairs.some(ids => ids.includes(parts[index].id) && ids.includes(pair.id));
    const millimeters = gap.distance * 1000;
    const label = crossing ? 'Crossing' : millimeters < 1e-6 ? 'Touching' : millimeters < 0.005 ? '<0.01 mm' : `${millimeters.toFixed(2)} mm`;
    element('gap').textContent = label;
    element('gap').toggleAttribute('data-contact', crossing || millimeters < 1e-6);
    render(false, { ...gap, label, crossing });
  }
  otherBone.onchange = () => measure(surfaceGap(surfaces[index], surfaces[Number(otherBone.value)]));
  measure(nearest);
  clearance.scrollIntoView({ block: 'nearest' });
};
const load = slider(element('force'), 'load', 'Downward load', 'N', 1, value => {
  session.recipe.field.downN = value;
  session.lift = recordLift(session.recipe, 240, !!session.contraction);
  if (session.contraction) refreshMotion(session);
  editor().manualDeg = null;
  updateField();
  updateMotion(true);
});

function updateField() {
  const { startS, endS, downN } = session.recipe.field;
  const duration = session.lift.times.at(-1);
  const active = element('active');
  active.hidden = !session.lift.enabled || !(session.contraction || editor().take === 'lift');
  active.style.left = `${100 * startS / duration}%`;
  active.style.width = `${100 * (endS - startS) / duration}%`;
  load(downN, 0, 100);
  element('window').textContent = !downN ? 'No additional palm load.' : !session.lift.enabled
    ? 'Inactive. The actor is outside the field or does not match.' : `Applied at the palm from ${startS} to ${endS} s.`;
}

function updateMotion(refit) {
  const { frame, manualDeg } = editor();
  const { lift, recipe } = session;
  const time = lift.times[frame];
  const { startS, endS } = recipe.field;
  const dynamic = lift.enabled && time >= startS && time < endS + recovery;
  element('phase').textContent = session.contraction ? (dynamic && time < endS ? 'Under load' : 'Muscle driven') :
    session.release ? 'Passive release' : ['stride', 'hands'].includes(editor().take) ? 'Kinematic preview' : manualDeg !== null ? 'Manual pose' :
    !dynamic ? 'Playback' : time < endS ? 'Under load' : 'Recovery';
  element('time').textContent = `${time.toFixed(2)} s`;
  element('elapsed').style.width = `${100 * frame / (lift.times.length - 1)}%`;
  scrub.value = frame;
  scrub.setAttribute('aria-valuetext', `${time.toFixed(2)} seconds`);
  const degrees = poseAngle(session) / radians;
  if (session.contraction) {
    const { shot } = session.contraction;
    const kick = editor().take === 'kick' || !!shot;
    if (shot) {
      element('outcome').textContent = scoreShot(shot, frame);
      element('ball-z').textContent = `${shot.forward[frame].toFixed(2)} m`;
      element('ball-speed').textContent = `${shot.speed[frame].toFixed(2)} m/s`;
      element('phase').textContent = shot.dynamic[frame] ? 'Leg simulation' : 'Recorded leg';
    }
    const { angle, muscles, passive } = kick ? session.contraction.chains.find(chain =>
      chain.key === 'knee' && chain.side === editor().loadSide) : session.contraction.focus;
    const force = units => units.reduce((sum, unit) => sum + unit.force[frame], 0);
    element('active-angle').textContent = `${(angle[frame] / radians).toFixed(1)}°`;
    element('flexor').textContent = `${force(kick ? muscles.slice(0, 3) : [muscles[0], muscles[2]]).toFixed(0)} N`;
    element('extensor').textContent = `${(kick ? force(muscles.slice(3)) : muscles[1].force[frame]).toFixed(0)} N`;
    element('passive-torque').textContent = `${passive[frame].toFixed(2)} N·m`;
  }
  bend(degrees, 0, 145);
  updateRelease(session);
  render(refit);
}

function setPlaying(value) {
  playing = value;
  const action = playing ? 'Pause' : 'Play';
  play.replaceChildren(icon(playing ? 'pause' : 'play'));
  play.setAttribute('aria-label', action);
  play.title = `${action} (Space)`;
}

function stop() {
  cancelAnimationFrame(animation);
  setPlaying(false);
}

function seek(frame) {
  stop();
  preview = false;
  editor().frame = frame;
  if (editor().take === 'lift') editor().manualDeg = null;
  updateMotion(true);
}

function togglePlay() {
  const state = editor();
  if (playing) return seek(state.frame);
  const last = session.lift.times.length - 1;
  const rate = last / session.lift.times[last];
  const from = preview || state.frame === last ? 0 : state.frame;
  const start = performance.now();
  preview = false;
  if (state.take === 'lift') state.manualDeg = null;
  setPlaying(true);
  function tick(now) {
    const frame = Math.min(last, from + Math.round(Math.max(0, now - start) * rate / 1000));
    if (frame === state.frame && now !== start) {
      animation = requestAnimationFrame(tick);
      return;
    }
    state.frame = frame;
    if (state.frame === last) stop();
    else animation = requestAnimationFrame(tick);
    updateMotion(false);
  }
  tick(start);
}

scrub.oninput = () => seek(scrub.valueAsNumber);
element('restart').onclick = () => seek(0);
play.onclick = togglePlay;
document.addEventListener('keydown', event => {
  if (event.code !== 'Space' || event.target.closest('button,input,select,summary,dialog')) return;
  event.preventDefault();
  if (!event.repeat) togglePlay();
});

function openSession(next, initial = false) {
  stop();
  preview = initial;
  session = next;
  const profiled = !!session.rig.body.humerus;
  element('landmark-credit').hidden = !profiled;
  document.querySelector('h1').textContent = profiled ? 'Landmark fit' : 'Anatomy workbench';
  showSkin(editor().skin, !editor().skin && editor().layer === 'muscles');
  marks.checked = !session.release && !(editor().skin && ['body', 'hand'].includes(editor().scope));
  compare.checked = axes.checked = false;
  scope.value = editor().scope;
  angle.value = scope.value === 'foot' ? 'top' : 'orbit';
  orientCamera();
  isolate(false);
  showAttachments(false);
  selectBone(editor().selected);
  scrub.max = session.lift.times.length - 1;
  updateField();
  updateMotion(true);
  element('release').parentElement.scrollTop = 0;
}

const file = element('file');
element('open').onclick = () => file.click();
file.onchange = async () => {
  const input = file.files[0];
  if (!input) return;
  file.value = '';
  try {
    if (input.size > 256 * 1024) throw new RangeError('File exceeds 256 KiB');
    const recipe = JSON.parse((await input.text()).replace(/^\uFEFF/, ''));
    openSession(readSession(recipe));
    showMessage('Recipe opened');
  } catch (error) {
    showMessage(`Could not open recipe. ${error instanceof RangeError ? error.message : 'Check the JSON and bone settings.'}`);
  }
};
element('save').onclick = () => {
  const data = new Blob([JSON.stringify(session.recipe, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.download = 'marrowfield-body.json';
  link.href = URL.createObjectURL(data);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
};
const dialog = element('confirm');
element('reset').onclick = () => {
  if (playing) seek(editor().frame);
  dialog.returnValue = 'cancel';
  dialog.showModal();
};
dialog.onclose = () => { if (dialog.returnValue === 'reset') openSession(defaults(), true); };
openSession(session, true);
