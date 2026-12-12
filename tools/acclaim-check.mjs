import assert from 'node:assert/strict';
import { readCmu } from '../src/io/acclaim.mjs';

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
console.log('CMU units, axis conjugation, hierarchy, rotation order and incomplete tracks checked');
