import { buildArm, poseArm, shaftIds } from '../src/anatomy/arm.mjs';
import { buildBody } from '../src/anatomy/body.mjs';
import { identity, transform } from '../src/geometry/frame.mjs';
import { inspectSurface, surfacesCross } from '../src/geometry/crossings.mjs';
import { attach } from '../src/geometry/attachment.mjs';
import { centers } from './sections.mjs';

const difference = (first, second) => first.map((value, axis) => value - second[axis]);
const dot = (first, second) => first.reduce((sum, value, axis) => sum + value * second[axis], 0);
const distance = (first, second) => Math.hypot(...difference(first, second));
const mean = points => [0, 1, 2].map(axis => points.reduce((sum, point) => sum + point[axis], 0) / points.length);
const round = value => Number(value.toFixed(3));

function normalized(vector) {
  const length = Math.hypot(...vector);
  if (!(length > 1e-8)) throw new RangeError('Degenerate arm frame');
  return vector.map(value => value / length);
}

function normal(first, second) {
  return normalized([0, 1, 2].map(axis => {
    const next = (axis + 1) % 3, last = (axis + 2) % 3;
    return first[next] * second[last] - first[last] * second[next];
  }));
}

export function armFrame(shafts) {
  const [upper, radial, ulnar] = shafts.map(mean);
  const lower = mean([radial, ulnar]);
  const origin = mean([upper, lower]);
  const up = normalized(difference(upper, lower));
  const forward = normal(difference(radial, ulnar), up);
  const lateral = normal(up, forward);
  return point => {
    const local = difference(point, origin);
    return [dot(local, lateral), dot(local, up), dot(local, forward)];
  };
}

export function pointsMm(part, frame) {
  const points = [];
  for (let offset = 0; offset < part.positions.length; offset += 3) {
    const vertex = part.positions.subarray(offset, offset + 3);
    points.push(Array.from(frame ? transform(frame, vertex) : vertex, value => value * 1000));
  }
  return points;
}

function generator(body) {
  const arm = buildArm(buildBody(body));
  arm.origin = [0, 0, 0];
  const bones = arm.parts.filter(part => shaftIds.includes(part.id));
  return (manualDeg = 0, turnDeg = 0) => {
    const frames = poseArm(arm, 'left', manualDeg * Math.PI / 180, turnDeg * Math.PI / 180);
    return Object.fromEntries(bones.map(part => [part.id, { points: pointsMm(part, frames[part.frame]), indices: part.indices }]));
  };
}

function align(arm, trim) {
  const stations = Array.from({ length: 5 }, (_, index) => trim + index * (1 - 2 * trim) / 4);
  const cuts = shaftIds.map(id => centers(arm[id].points, arm[id].indices, stations));
  const project = armFrame(cuts);
  return { project, samples: cuts.flat().map(project) };
}

function features(arm, project) {
  function extremity(id, axis, sign) {
    const points = arm[id].points.map(project);
    const heights = points.map(point => point[1]);
    const cutoff = 0.85 * Math.min(...heights) + 0.15 * Math.max(...heights);
    const distal = points.filter(point => point[1] <= cutoff);
    const limit = Math.max(...distal.map(point => sign * point[axis]));
    return mean(distal.filter(point => sign * point[axis] >= limit - 1));
  }
  return {
    medial: extremity('humerus', 0, -1), lateral: extremity('humerus', 0, 1),
    radialTip: extremity('radius', 1, -1), ulnarTip: extremity('ulna', 1, -1),
  };
}

function shaftError(model, reference) {
  const errors = model.samples.map((point, index) => distance(point, reference.samples[index]));
  return Math.sqrt(errors.reduce((sum, value) => sum + value ** 2, 0) / errors.length);
}

export function elbowSpacing(arm) {
  function surface(id) {
    const { points, indices } = arm[id];
    const mesh = { id, positions: Float64Array.from(points.flat()), indices };
    const heights = points.map(point => point[1]);
    const sign = id === 'humerus' ? 1 : -1;
    const limit = Math.min(...heights.map(value => sign * value)) + (Math.max(...heights) - Math.min(...heights)) * 0.2;
    return { mesh, end: points.filter(point => sign * point[1] <= limit), shape: inspectSurface(mesh, identity) };
  }
  function nearest(first, second) {
    let best = Infinity;
    for (const point of first.end) best = Math.min(best, distance(point, attach(second.mesh, point).point));
    return best;
  }
  const humerus = surface('humerus');
  return Object.fromEntries(['radius', 'ulna'].map(id => {
    const lower = surface(id);
    const crossing = surfacesCross(humerus.shape, lower.shape);
    const gapMm = crossing ? null : round(Math.min(nearest(humerus, lower), nearest(lower, humerus)));
    return [id, { crossing, gapMm }];
  }));
}

function compare(model, reference, trim) {
  const fitted = align(model, trim), target = align(reference, trim);
  const actual = features(model, fitted.project), expected = features(reference, target.project);
  const axis = ends => normalized(difference(ends.lateral, ends.medial));
  const cosine = dot(axis(actual), axis(expected));
  return { shaftRmsMm: round(shaftError(fitted, target)),
    endsMm: Object.fromEntries(Object.keys(actual).map(key => [key, round(distance(actual[key], expected[key]))])),
    epicondylarLineDeg: round(Math.acos(Math.max(-1, Math.min(1, cosine))) * 180 / Math.PI) };
}

export function fitArm(body, reference) {
  const trim = 0.25, target = align(reference.left, trim);
  const initial = generator(body)(), dimensions = buildBody(body);
  const fitted = { ...body, upperArmM: dimensions.upperArmM, forearmM: dimensions.forearmM };
  let best = shaftError(align(initial, trim), target);
  for (const step of [32, 16, 8, 4, 2, 1]) {
    const start = { ...fitted };
    for (const upper of [-step, 0, step]) {
      for (const lower of [-step, 0, step]) {
        const upperArmM = Math.round(start.upperArmM * 1000 + upper) / 1000;
        const forearmM = Math.round(start.forearmM * 1000 + lower) / 1000;
        const { scale } = dimensions;
        if (upperArmM < 0.26 * scale || upperArmM > 0.39 * scale || forearmM < 0.21 * scale || forearmM > 0.33 * scale) continue;
        const candidate = generator({ ...body, upperArmM, forearmM })();
        const error = shaftError(align(candidate, trim), target);
        if (error >= best) continue;
        best = error;
        Object.assign(fitted, { upperArmM, forearmM });
      }
    }
  }
  const pose = generator(fitted), updated = pose();
  let manualDeg = 0, turnDeg = 0;
  function trial(bend, turn) {
    if (bend < 0 || bend > 30 || turn < 0 || turn > 125) return;
    const error = shaftError(align(pose(bend, turn), trim), target);
    if (error >= best) return;
    best = error;
    manualDeg = bend;
    turnDeg = turn;
  }
  for (let bend = 0; bend <= 30; bend += 5) {
    for (let turn = 0; turn <= 125; turn += 5) trial(bend, turn);
  }
  const coarseBend = manualDeg, coarseTurn = turnDeg;
  for (let bend = coarseBend - 3; bend <= coarseBend + 3; bend++) {
    for (let turn = coarseTurn - 3; turn <= coarseTurn + 3; turn++) trial(bend, turn);
  }
  const posed = pose(manualDeg, turnDeg);
  const report = side => ({ before: compare(initial, reference[side], trim), after: compare(updated, reference[side], trim),
    posed: compare(posed, reference[side], trim), alternateFrame: compare(posed, reference[side], 0.30) });
  return { body: fitted, manualDeg, turnDeg, left: report('left'), right: report('right'),
    elbow: { generated: elbowSpacing(posed), left: elbowSpacing(reference.left), right: elbowSpacing(reference.right) } };
}
