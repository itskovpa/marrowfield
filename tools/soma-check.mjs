import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { skinTransform } from '../src/geometry/binding.mjs';
import { somaBinding, somaRig } from '../src/motion/soma.mjs';
import { somaFit } from '../src/motion/soma-fit.mjs';

const { bodies, axes, limits, rest, trials, hz } = JSON.parse(await readFile('out/soma.json', 'utf8'));
const rig = somaRig(buildRig(buildBody(JSON.parse(await readFile('examples/lift.json')).body)));
const bind = somaBinding(rig, bodies, rest, axes);
const fit = somaFit(rig.body, bodies, rest);
assert.equal(fit.joints.length, 22);
assert.throws(() => somaFit(rig.body, bodies.slice(1, -3), rest), /landmark/);
const { shoulder, elbow, forearmM, hip, knee, ankle } = rig.body;
const wrist = [0, -forearmM, 0], zero = [0, 0, 0];
const socket = shoulder.map((x, i) => x - elbow[i]);
const distance = (a, b) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);
// The stream rounds metres and quaternion components to six decimal places.
const aligned = (a, b) => assert(distance(a, b) < 4e-6, JSON.stringify([a,b]));
assert.equal(axes.length, 98);
assert.equal(new Set(bodies).size, 23);
assert.equal(hz, 30);
assert.equal(trials.length, 12);
const means = [];
for (const [i, trial] of trials.entries()) {
  const { frames, name } = trial;
  assert(frames.length > 60);
  let total = 0, peak = 0, maxGap = 0;
  for (const [tick, sample] of frames.entries()) {
    assert(Math.abs(sample.time - tick / hz) < 1e-6);
    for (const key of ['target','angle','torque']) {
      assert.equal(sample[key].length, axes.length);
      assert(sample[key].every(Number.isFinite));
    }
    const mappedState = bind(sample), { segmentFrames: f } = mappedState;
    const { joints, mean, worst } = fit.measure(sample, mappedState);
    const gaps = joints.map(j => distance(j.soma, j.rig));
    maxGap = Math.max(maxGap, ...gaps);
    assert(sample.angle.every((q,j) => limits[j][0] <= q && q <= limits[j][1]), name+' joint stops');
    assert.equal(sample.driven, i !== 11 || tick <= 45);
    assert(Math.abs(mean * gaps.length - gaps.reduce((a,b) => a+b)) < 1e-8);
    assert.equal(gaps[worst], Math.max(...gaps));
    const [sx,sy,sz] = sample.pose[bodies.indexOf('LeftHand')];
    aligned(joints[2].soma, [sy, sz, sx]);
    aligned(joints[2].rig, transform(f['left:hand'], wrist));
    if (!tick) for (const part of rig.parts) assert(f[part.frame], part.frame);
    for (const side of ['left:', 'right:']) {
      const point = (name, site) => transform(f[side + name], site);
      aligned(point('girdle', shoulder), point('humerus', socket));
      aligned(point('humerus', zero), point('ulna', zero));
      aligned(point('radius', wrist), point('hand', wrist));
      aligned(point('pelvis', hip), point('thigh', hip));
      aligned(point('thigh', knee), point('shin', knee));
      aligned(point('shin', ankle), point('foot', ankle));
      const toe = joints[side === 'left:' ? 19 : 21];
      aligned(point('toes',toe.local), toe.soma);
      const shoe = f[side+'foot'][skinTransform], sole = [ankle[0],0,ankle[2]];
      aligned(transform(shoe, sole), point('foot', sole));
      assert(Math.abs(distance(transform(shoe, ankle),transform(shoe, sole))-ankle[1]) < 1e-8);
      const toeSite = [ankle[0], toe.local[1]*.045/ankle[1], toe.local[2]];
      aligned(transform(shoe, toeSite), toe.soma);
      aligned(transform(f[side+'toes'][skinTransform], toeSite), toe.soma);
    }
    for (const [k,key] of ['L5','L3','L1','C7','C4','C2'].entries()) {
      aligned(transform(f[key], joints[k+12].local), joints[k+12].soma);
    }
    total += sample.error;
    peak = Math.max(peak, sample.error);
  }
  const mean = total / (frames.length - 1);
  assert(maxGap < 4e-6, name + ' joint transfer');
  console.log(name, 'mean', mean.toFixed(4), 'peak', peak.toFixed(4), 'max pivot gap', (maxGap*1e6).toFixed(2), 'µm');
  if (i < 10) {
    means.push(mean);
    assert(mean < .08 && peak < .2, name);
  }
}
const [walk, push, off] = [0, 10, 11].map(i => trials[i].frames);
// A bad neutral forearm must still be detected with correct live wrist data.
const wrong = structuredClone(rest);
wrong[bodies.indexOf('LeftHand')][1] += .02;
const bad = somaBinding(rig, bodies, wrong, axes)(walk[0]);
assert(Math.abs(fit.measure(walk[0], bad).joints[2].distance - .02) < 4e-6);
// The toe link must move both geometry and skin independently of the ankle.
const skin = buildSkin(rig);
const original = bind(off[80]).segmentFrames;
const before = skin.deform(original).positions.slice();
const changed = structuredClone(off[80]);
changed.pose[bodies.indexOf('LeftToeBase')].splice(3, 4, 1, 0, 0, 0);
const after = skin.deform(bind(changed).segmentFrames).positions;
assert(before.every(Number.isFinite) && after.every(Number.isFinite));
assert(after.some((v,i) => Math.abs(v-before[i]) > .001));
assert(rig.parts.find(part => part.id === 'left:toe-1-3').frame === 'left:toes');
for (const trial of [push, off]) assert.deepEqual(trial.slice(0, 46), walk.slice(0, 46));
const delta = i => distance(walk.at(i).pose[0], push.at(i).pose[0]);
assert(delta(65) > .04 && delta(-1) < .035);
assert(push[55].target.some((v, j) => Math.abs(v - walk[55].target[j]) > .01));
assert(off.slice(46).every(f => f.torque.every(t => t === 0)));
assert(walk.at(-1).pose[0][2] > .8 && off.at(-1).pose[0][2] < .25);
console.log('Mean across clips', means.reduce((a,b) => a+b) / means.length, 'm');
console.log('Push displacement at tick 65 and end', delta(65), delta(-1), 'm. Release and joint attachment checks passed.');
