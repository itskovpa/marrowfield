import assert from 'node:assert/strict';
import { readCmu } from '../src/io/acclaim.mjs';
import { strideTransition } from '../src/motion/transition.mjs';
import { elbowResponse } from '../src/motion/elbow-response.mjs';
import { identity } from '../src/geometry/frame.mjs';

const skeleton = `:units
length 0.45
angle deg
:root
order TX TY TZ RX RY RZ
axis XYZ
position 0 0 0
orientation 0 0 0
:bonedata
begin
name link
direction 0 0 1
length 2
axis 0 0 90 XYZ
dof rx
end
begin
name tip
direction 0 0 1
length 1
axis 0 0 0 XYZ
end
:hierarchy
begin
root link
link tip
end`;
const motion = `:FULLY-SPECIFIED
:DEGREES
1
root 1 2 3 0 0 90
link 90
2
root 0 0 0 90 90 0
link 0`;
const clip = readCmu(skeleton, motion);
assert.equal(clip.count, 2);
for (const [index, expected] of [[0, [1, 5, 3]], [1, [0, -3, 0]]]) {
  const actual = clip.pose(index).tip.end;
  expected.forEach((value, axis) => assert(Math.abs(actual[axis] - value * 0.056444) < 1e-10));
}
for (const invalid of ['link NaN', 'link 0 1', '', 'root 0 0 0 0 0 0']) {
  assert.throws(() => readCmu(skeleton, motion.replace('link 0', invalid)));
}
assert.throws(() => readCmu(skeleton, motion.replace('\n2\n', '\n3\n')));
const track = (origin, speed, angle) => readCmu(skeleton, ':FULLY-SPECIFIED\n:DEGREES\n' +
  Array.from({ length: 10 }, (_, index) => `${index + 1}\nroot 0 0 ${origin + speed * index} 0 0 0\nlink ${angle}`).join('\n'));
const slow = track(0, 1, 170), fast = track(-300, 2, -170);
const transition = strideTransition(slow, fast, 1, 7, 2, 6);
assert.throws(() => strideTransition({ ...slow, headPitchRad: 0.2 }, fast, 1, 7, 2, 6), /calibration/);
assert.equal(strideTransition({ ...slow, headPitchRad: 0.2 }, { ...fast, headPitchRad: 0.2 }, 1, 7, 2, 6).headPitchRad, 0.2);
assert.equal(transition.count, 10);
assert.throws(() => strideTransition(slow, fast, 7, 1, 2, 6));
for (let index = 1; index < transition.count; index++) {
  const { root, link } = transition.pose(index);
  const step = root.end[2] - transition.pose(index - 1).root.end[2];
  assert(step > 0 && step < 0.15);
  assert(link.end[2] < root.end[2]);
  assert(Math.abs(Math.hypot(...link.end.map((value, axis) => value - root.end[axis])) - 2 * 0.056444) < 1e-10);
}
const rig = { body: { hinge: { inertiaKgM2: 0.08, minRad: 0, maxRad: 2 } },
  arm: { flexion: { axis: [-1, 0, 0], pivot: [0, 0, 0] } } };
for (const side of ['left', 'right']) {
  const frame = side === 'left' ? identity : [-1, ...identity.slice(1)];
  const frames = Object.fromEntries(['humerus', 'ulna', 'radius', 'hand'].map(name => [`${side}:${name}`, frame]));
  const response = elbowResponse(rig, side);
  assert.equal(response.apply(frames), frames);
  response.advance(frames, 10, 1 / 240);
  assert(response.apply(frames)[side + ':hand'][9] < 0);
  for (let step = 0; step < 300; step++) response.advance(frames, 0, 1 / 240);
  assert.equal(response.apply(frames), frames);
}
console.log('CMU units, axis conjugation, hierarchy, rotation order and incomplete tracks checked');
