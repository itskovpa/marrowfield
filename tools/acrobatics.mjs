import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { walkingFrames } from '../src/anatomy/walking.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { aerialMotion } from '../src/motion/aerial.mjs';
import { recoveryController } from '../src/motion/recovery.mjs';
import { bodyCenter } from '../src/physics/flight.mjs';
import { footPivot } from '../src/physics/support.mjs';

const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);
const rig = buildRig(body), skin = buildSkin(rig);
const neutral = walkingFrames(rig, recoveryController(rig));
const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const hip = [0, body.hip[1], 0], palm = [0, -body.palmM, 0];
const toe = [body.ankle[0], 0, footPivot(body, 1)];
const names = ['jump', 'hopLeft', 'hopRight', 'handstand', 'frontFlip', 'backFlip'];
const moves = Object.fromEntries(names.map(name => [name, aerialMotion(rig, name, neutral)]));

function verifyFlight(motion, direction) {
  const { takeoff, touch } = motion;
  const dt = (touch - takeoff) / 72;
  let previous, before, points, prior, peak = 0;
  const momentum = [];
  for (let i = 0; i <= 72; i++) {
    const { frames, support } = motion.sample(takeoff + i * dt);
    if (i > 0 && i < 72) assert.equal(support, 'Airborne');
    points = [];
    const center = bodyCenter(body, frames, points);
    if (before) {
      const acceleration = center.map((v, j) => (v - 2 * previous[j] + before[j]) / (dt * dt));
      assert(distance(acceleration, [0, -9.81, 0]) < 1e-7);
    }
    before = previous;
    previous = center;
    let angular = 0;
    for (const [j, p] of points.entries()) {
      p[0] -= center[1];
      p[1] -= center[2];
      if (prior) angular += p[2] * (prior[j][0] * p[1] - prior[j][1] * p[0]) / dt;
    }
    if (prior) momentum.push(angular);
    prior = points;
    peak = Math.max(peak, center[1]);
  }
  if (direction) {
    assert(momentum.every(v => v * direction > .5));
    assert(Math.max(...momentum) - Math.min(...momentum) < .005);
  }
  for (const t of [takeoff, touch]) {
    const center = time => bodyCenter(body, motion.sample(time).frames);
    const p = center(t), h = .0001;
    const velocity = dt => center(t + dt).map((v, j) => (v - p[j]) / dt);
    assert(distance(velocity(h), velocity(-h)) < .04, 'Center speed discontinuity');
  }
  return peak;
}

for (const name of names) {
  const motion = moves[name];
  const direction = name === 'frontFlip' ? 1 : name === 'backFlip' ? -1 : 0;
  const peak = motion.takeoff ? verifyFlight(motion, direction) : 0;
  let prior = 0, angle = 0, inverted = 0, palmTicks = 0, worst = 0, clearance = 0, highest = 0;
  const fixed = {};
  for (let tick = 0; tick <= Math.ceil(motion.duration * 60); tick++) {
    const t = tick / 60, { frames, support } = motion.sample(t);
    const pitch = Math.atan2(frames.pelvis[9], frames.pelvis[5]);
    angle += Math.atan2(Math.sin(pitch - prior), Math.cos(pitch - prior));
    prior = pitch;
    const pelvis = transform(frames.pelvis, hip);
    if (frames.pelvis[5] < -.95) inverted++;
    if (support === 'Palms') palmTicks++;
    const vertices = skin.deform(frames).positions;
    let bottom = Infinity;
    for (let j = 1; j < vertices.length; j += 3) bottom = Math.min(bottom, vertices[j]);
    worst = Math.max(worst, -bottom);
    highest = Math.max(highest, bottom);
    if (support !== 'Airborne') assert(bottom < .004, 'Floating support');
    for (const key of ['left:', 'right:']) {
      const ankle = transform(frames[key + 'foot'], body.ankle);
      assert(distance(ankle, transform(frames[key + 'shin'], body.ankle)) < 1e-6);
      assert(distance(transform(frames[key + 'thigh'], body.knee), transform(frames[key + 'shin'], body.knee)) < 1e-6);
      if (support === 'Palms') {
        const p = transform(frames[key + 'hand'], palm);
        fixed[key] ??= p;
        assert(distance(p, fixed[key]) < 1e-5 && p[1] < .035);
        if (t > 1.9 && t < 2.9) assert(ankle[1] > pelvis[1] + .78);
      } else if (support !== 'Airborne' && (support === 'Both feet' || support.toLowerCase().startsWith(key.slice(0, -1)))) {
        const p = transform(frames[key + 'foot'], toe);
        const point = transform(neutral[key + 'foot'], toe);
        if ((motion.touch && t >= motion.touch) || (name === 'handstand' && palmTicks)) point[2] += motion.landing[2];
        assert(distance(p, point) < 1e-5, name + ' toe anchor moved at ' + t);
      } else if (support.endsWith('foot')) clearance = Math.max(clearance, ankle[1]);
    }
  }
  assert(Math.abs(angle - direction * Math.PI * 2) < 1e-5);
  assert(worst < .001);
  if (direction) assert(inverted >= 2 && highest > .8);
  if (name === 'handstand') assert(palmTicks > 150 && inverted > 75 && !motion.takeoff);
  if (name.startsWith('hop')) assert(clearance > .45 && highest > .04);
  if (name === 'jump') assert(highest > .3);
  console.log(name, 'peak airborne center', peak.toFixed(3), 'm, palm frames', palmTicks,
    'floor intrusion', (worst * 1000).toFixed(3), 'mm');
}

// Both legs must be usable as the sole support. Mirror across the sagittal plane.
for (let t = 0; t < moves.hopLeft.duration; t += 1 / 60) {
  const left = moves.hopLeft.sample(t), right = moves.hopRight.sample(t);
  const a = transform(left.frames['left:foot'], toe), b = transform(right.frames['right:foot'], toe);
  assert(distance(a, [-b[0], b[1], b[2]]) < 1e-6);
}
const lunar = aerialMotion(rig, 'jump', neutral, 1.62);
assert(Math.abs(lunar.duration / moves.jump.duration - Math.sqrt(9.81 / 1.62)) < 1e-8);

for (const hz of [240, 480]) {
  const state = recoveryController(rig, null, {}, hz);
  for (const name of names) {
    state.reset();
    state.standAt(1, -2, .7);
    assert(state.practice(name));
    assert(!state.practice('squat'));
    let released = false;
    for (let i = 0; i < 6 * hz && state.busy(); i++) {
      state.step();
      if (state.aerial && !state.feet.some(foot => foot.planted)) {
        assert.equal(state.aerial.support, name === 'handstand' ? 'Palms' : 'Airborne');
        assert.equal(state.support.points.length, 0);
        released = true;
      }
    }
    assert(released);
    assert.equal(state.mode, 'Standing');
    assert(!state.busy() && !state.aerial && state.feet.every(foot => foot.planted));
    const z = moves[name].landing[2];
    const center = transform(walkingFrames(rig, state).pelvis, hip);
    assert(Math.hypot(center[0] - 1 - z * Math.sin(.7), center[2] + 2 - z * Math.cos(.7)) < 1e-5);
    state.steer(.9);
    for (let i = 0; i < hz * 2; i++) state.step();
    assert(!state.fallen && state.steps > 0);
  }
  assert(state.practice('jump'));
  for (let i = 0; i < 4 * hz && !state.aerial; i++) state.step();
  assert(state.aerial);
  state.reset();
  assert(!state.busy() && !state.actionFrames);
}
