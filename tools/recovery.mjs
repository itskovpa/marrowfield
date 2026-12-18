import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { walkingFrames } from '../src/anatomy/walking.mjs';
import { recoveryController } from '../src/motion/recovery.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { floorClips } from './floor-clips.mjs';
import { walkCycle } from './walk-cycle.mjs';

const dimensions = JSON.parse(await readFile('examples/lift.json')).body;
const body = buildBody(dimensions), rig = buildRig(body), skin = buildSkin(rig);
const clips = await floorClips(dimensions, process.argv.includes('--download'));
const cycle = await walkCycle(dimensions);
const pivot = [0, body.hip[1], 0];
const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
let worst = 0;
function inspect(state) {
  const frames = walkingFrames(rig, state, cycle);
  for (const key of ['left:', 'right:']) {
    const upper = frames[key + 'thigh'], lower = frames[key + 'shin'];
    assert(distance(transform(upper, body.knee), transform(lower, body.knee)) < 1e-7);
    assert(distance(transform(lower, body.ankle), transform(frames[key + 'foot'], body.ankle)) < 1e-7);
    assert(distance(transform(frames[key + 'humerus'], [0, 0, 0]), transform(frames[key + 'ulna'], [0, 0, 0])) < 1e-7);
  }
  const vertices = skin.deform(frames).positions;
  let min = Infinity;
  for (let i = 1; i < vertices.length; i += 3) min = Math.min(min, vertices[i]);
  worst = Math.max(worst, -min);
  assert(min > -0.006);
  return frames;
}

for (const library of Object.keys(clips).length ? [clips, {}] : [{}]) {
  const state = recoveryController(rig, cycle, library);
  for (const name of ['squat', 'kneel', 'front', 'side', 'back', 'lie']) {
    state.reset();
    const anchor = transform(walkingFrames(rig, state, cycle)['left:foot'], body.ankle);
    assert(state.practice(name));
    let previous, peak = 0, low;
    for (let tick = 0; tick < 4000; tick++) {
      state.step();
      if (tick % 20 === 0 || state.getUpReady() || !state.busy()) {
        const frames = inspect(state);
        if (name === 'squat' || name === 'kneel') {
          const ankle = transform(frames['left:foot'], body.ankle);
          assert(Math.hypot(anchor[0] - ankle[0], anchor[2] - ankle[2]) < 1e-6, 'Practice anchor drift');
        }
        const hip = transform(frames.pelvis, pivot);
        if (previous) peak = Math.max(peak, distance(previous, hip));
        previous = hip;
        if (state.getUpReady()) {
          low = hip[1];
          if (name === 'kneel') assert(transform(frames['right:shin'], body.knee)[1] < 0.08);
          for (let j = 0; j < 60; j++) state.step();
          assert(distance(transform(inspect(state).pelvis, pivot), hip) < 1e-6);
          assert(state.practice('rise'));
        }
      }
      if (!state.busy()) break;
    }
    assert(low < 0.55 && peak < 0.2 && !state.busy() && state.mode === 'Standing');
    state.steer(0.9);
    for (let j = 0; j < 550; j++) state.step();
    assert(!state.fallen && state.steps >= 2);
    console.log(name, library[name] ? 'captured' : 'procedural', 'minimum held hip height', low.toFixed(3), 'm');
  }
}
const state = recoveryController(rig, cycle, clips);
for (const [x, z, direction] of [[70, 0, 'Left'], [-70, 0, 'Right'], [0, 70, 'Front'], [0, -70, 'Back']]) {
  state.reset();
  state.autoRise = x !== 0;
  state.push(x, z);
  let entered = false, firstBend, change = 0, exit;
  for (let tick = 0; tick < 3000; tick++) {
    state.step();
    if (state.fallen && !state.actionFrames) {
      assert.equal(state.fall.response.direction, direction);
      entered = true;
      if (tick % 8 === 0) {
        const frames = inspect(state);
        const hip = transform(frames.pelvis, pivot);
        const wrist = transform(frames['left:hand'], [0, -body.forearmM, 0]);
        const bend = distance(hip, wrist);
        firstBend ??= bend;
        change = Math.max(change, Math.abs(bend - firstBend));
      }
      if (!state.autoRise && state.fall.time > 2 && state.getUpReady()) state.practice('rise');
    }
    if (state.actionFrames) {
      exit = state.practiceMode;
      if (tick % 30 === 0) inspect(state);
    }
    if (entered && !state.busy()) break;
  }
  assert(change > 0.025 && exit && state.mode === 'Standing' && !state.fallen);
  assert(Math.hypot(state.mass.x, state.mass.z) > 0.3);
  assert(state.feet.every(foot => foot.planted));
  console.log(direction, 'brace, rose from', exit, 'wrist-to-hip excursion', change.toFixed(3), 'm');
}
state.practice('kneel');
state.step();
state.reset();
assert(!state.busy() && state.mode === 'Standing');
console.log('Worst sampled penetration', (1000 * worst).toFixed(2), 'mm');
