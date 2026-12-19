import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { somaBinding } from '../src/motion/soma.mjs';
import { somaFit } from '../src/motion/soma-fit.mjs';

const { bodies, axes, trials, hz } = JSON.parse(await readFile('out/soma.json', 'utf8'));
const rig = buildRig(buildBody(JSON.parse(await readFile('examples/lift.json')).body));
const bind = somaBinding(rig, bodies);
const fit = somaFit(rig.body, bodies);
assert.equal(fit.joints.length, 18);
assert.throws(() => somaFit(rig.body, bodies.slice(1, -3)), /landmark/);
const { shoulder, elbow, forearmM, hip, knee, ankle } = rig.body;
const wrist = [0, -forearmM, 0], zero = [0, 0, 0];
const socket = shoulder.map((x, i) => x - elbow[i]);
const distance = (a, b) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);
const aligned = (a, b) => assert(distance(a, b) < 1e-8);
assert.equal(axes.length, 52);
assert.equal(new Set(bodies).size, 23);
assert.equal(hz, 30);
assert.equal(trials.length, 12);
const means = [];
for (const [i, trial] of trials.entries()) {
  const { frames, name } = trial;
  assert(frames.length > 60);
  let total = 0, peak = 0, ankleError = 0;
  for (const [tick, sample] of frames.entries()) {
    assert(Math.abs(sample.time - tick / hz) < 1e-6);
    for (const key of ['target','angle','torque']) {
      assert.equal(sample[key].length, axes.length);
      assert(sample[key].every(Number.isFinite));
    }
    const mappedState = bind(sample), { segmentFrames: f } = mappedState;
    const { joints, mean, worst } = fit.measure(sample, mappedState);
    const gaps = joints.map(j => distance(j.soma, j.rig));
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
      const [x,y,z] = sample.pose[bodies.indexOf(side === 'left:' ? 'LeftFoot' : 'RightFoot')];
      const mapped = point('foot', ankle);
      ankleError = Math.max(ankleError, distance(mapped, [y, z + ankle[1] - .045, x]));
    }
    total += sample.error;
    peak = Math.max(peak, sample.error);
  }
  const mean = total / (frames.length - 1);
  assert(ankleError < .035, name + ' ankle transfer');
  console.log(name, 'mean', mean.toFixed(4), 'peak', peak.toFixed(4), 'ankle transfer max', ankleError.toFixed(4), 'm');
  if (i < 10) {
    means.push(mean);
    assert(mean < .08 && peak < .2, name);
  }
}
const [walk, push, off] = [0, 10, 11].map(i => trials[i].frames);
for (const trial of [push, off]) assert.deepEqual(trial.slice(0, 46), walk.slice(0, 46));
const delta = i => distance(walk.at(i).pose[0], push.at(i).pose[0]);
assert(delta(65) > .04 && delta(-1) < .035);
assert(push[55].target.some((v, j) => Math.abs(v - walk[55].target[j]) > .01));
assert(off.slice(46).every(f => f.torque.every(t => t === 0)));
assert(walk.at(-1).pose[0][2] > .8 && off.at(-1).pose[0][2] < .25);
console.log('Mean across clips', means.reduce((a,b) => a+b) / means.length, 'm');
console.log('Push displacement at tick 65 and end', delta(65), delta(-1), 'm. Release and joint attachment checks passed.');
