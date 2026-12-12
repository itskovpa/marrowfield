import assert from 'node:assert/strict';
import { identity, rotate, transform } from '../src/geometry/frame.mjs';
import { inspectSurface } from '../src/geometry/crossings.mjs';
import { nearestGap, surfaceGap } from '../src/geometry/proximity.mjs';

const move = rotate([1, 2, 3], 1.65, [1.73, 4.12, -0.75]);
const shape = (points, pose) => inspectSurface({ positions: Float64Array.from(points.flat()), indices: [0, 1, 2] }, pose);
const close = (actual, expected) => assert(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`);

function check(first, second, distance, witness) {
  for (const frame of [identity, move]) {
    for (const order of [first, first.slice().reverse()]) {
      const left = shape(order, frame), right = shape(second, frame);
      for (const swapped of [false, true]) {
        const gap = swapped ? surfaceGap(right, left) : surfaceGap(left, right);
        close(gap.distance, distance);
        close(Math.hypot(...gap.first.map((value, axis) => value - gap.second[axis])), distance);
        if (witness) {
          const point = swapped ? gap.second : gap.first;
          transform(frame, witness).forEach((value, axis) => close(point[axis], value));
        }
      }
    }
  }
}

const across = [[-1, 0, 0], [1, 0, 0], [0, -1, 0]];
const depth = level => [[0, level, -1], [0, level, 1], [0, level + 1, 0]];
check(across, depth(0.002), 0.002, [0, 0, 0]);
check(across, depth(0), 0);
check(across, depth(-0.2), 0);
check(across, [[0, -0.25, 0.3], [0, -0.25, 1], [1, 0, 1]], 0.3, [0, -0.25, 0]);
check(across, [[-0.1, -0.1, 0], [0.1, -0.1, 0], [0, -0.4, 0]], 0);
const segment = (start, end) => [start, end, end];
check(segment([0, 0, 0], [2, 0, 0]), segment([1, 0.05, 0], [3, 0.05, 0]), 0.05);
check(segment([0, 0, 0], [1, 0, 0]), segment([2, 0, 0], [3, 0, 0]), 1);
check(segment([0, 0, 0], [0, 0, 0]), segment([3, 4, 0], [3, 4, 0]), 5);
assert.throws(() => surfaceGap({ faces: [] }, { faces: [] }), RangeError);
const candidates = [depth(0.7), across, depth(0.002), depth(0.4)].map(points => shape(points, move));
assert.equal(nearestGap(candidates, 1).index, 2);
close(nearestGap(candidates, 1).distance, 0.002);
assert.equal(nearestGap([candidates[1]], 0), null);
assert.throws(() => nearestGap(candidates, -1), RangeError);
console.log('Edge interiors, tangency, crossing, projection, coplanar overlap, parallel and degenerate cases passed in both orders');
