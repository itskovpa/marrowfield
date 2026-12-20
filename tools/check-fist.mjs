import assert from 'node:assert/strict';
import { regionIndices } from '../src/anatomy/skin.mjs';
import { identity, transform } from '../src/geometry/frame.mjs';
import { inspectSurface, surfacesCross } from '../src/geometry/crossings.mjs';
import { surfaceGap } from '../src/geometry/proximity.mjs';

function digitSurface(model, envelope, side, group) {
  const faces = regionIndices(envelope, model.parts, part => part.side === side && part.group === group);
  const start = Math.min(...faces), end = Math.max(...faces) + 1;
  const indices = faces.map(vertex => vertex - start);
  return mesh => inspectSurface({ positions: mesh.positions.subarray(3 * start, 3 * end), indices }, identity);
}

export function checkFist(model, envelope, side) {
  const groups = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'];
  const surfaces = groups.map(group => digitSurface(model, envelope, side, group));
  return (frames, time, closed = time === 2.25, pinch = false) => {
    const mesh = envelope.deform(frames);
    const [thumb, ...fingers] = surfaces.map(inspect => inspect(mesh));
    for (const [index, finger] of fingers.entries()) {
      assert(!surfacesCross(thumb, finger), `${side} thumb crosses ${groups[index + 1]} at ${time} s`);
    }
    if (pinch) {
      const gap = surfaceGap(thumb, fingers[0]).distance;
      assert(gap < .0005 * model.body.scale, `${side} loaded pinch shows ${1000*gap} mm of daylight`);
    }
    if (!closed) return;
    const palm = frames[side + ':hand'];
    const joint = id => transform(frames[side + ':' + id], model.digits.flat().find(part => part.id === id).pivot);
    const tip = transform(frames[side + ':thumb-3'], model.parts.find(part => part.id === side + ':thumb-3').landmarks[1].point);
    const along = (point, origin, axis) => point.reduce((sum, value, row) => sum + (value - origin[row]) * palm[row * 4 + axis], 0);
    assert(along(tip, joint('index-3'), 0) < 0 && along(tip, joint('ring-3'), 0) > 0);
    for (const [index, name] of ['index', 'middle'].entries()) {
      const gap = surfaceGap(thumb, fingers[index]);
      assert(gap.distance < 0.003 * model.body.scale, `${side} thumb floats above ${name}`);
      assert(along(index ? tip : joint('thumb-3'), joint(name + '-3'), 2) > 0.012 * model.body.scale,
        `${side} thumb must fold outside ${name}`);
    }
  };
}
