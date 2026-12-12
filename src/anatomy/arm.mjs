import { Surface } from '../geometry/surface.mjs';
import { compose, rotate, transform } from '../geometry/frame.mjs';
import { handBones } from './hand.mjs';

export const shaftIds = ['humerus', 'radius', 'ulna'];

function loft(mesh, rows, width) {
  const first = rows[0], last = rows.at(-1);
  let base = mesh.vertex(first.slice(0, 3));
  for (const [lateral, height, depth, across, forward, weight = 1, skew = 0] of rows) {
    const factor = 1 + weight * (width - 1);
    base = mesh.ring([lateral, height, depth], [1, 0, skew], [0, 0, 1], across * factor, forward * factor, 24, base);
  }
  mesh.close(last.slice(0, 3), base, 24);
}

function shapeDistalEnd(mesh, medial, lateral, guides, { distalScale, rollDeg }) {
  const pivot = medial.map((value, axis) => (value + lateral[axis]) / 2);
  const angle = rollDeg * Math.PI / 180;
  const cosine = Math.cos(angle) * distalScale, sine = Math.sin(angle) * distalScale;
  function move(points, offset) {
    const height = points[offset + 1];
    if (height >= 80) return;
    const taper = Math.min(1, (80 - height) / 52);
    const blend = taper * taper * (3 - 2 * taper);
    const across = points[offset] - pivot[0], up = height - pivot[1];
    points[offset] += blend * (across * (cosine - 1) - up * sine);
    points[offset + 1] += blend * (across * sine + up * (cosine - 1));
    points[offset + 2] += blend * (points[offset + 2] - pivot[2]) * (distalScale - 1);
  }
  for (let offset = 0; offset < mesh.positions.length; offset += 3) move(mesh.positions, offset);
  move(medial, 0);
  move(lateral, 0);
  for (const point of guides) move(point, 0);
}

function humerus(mesh, rise, width, profile, sites) {
  const center = fraction => -74 * fraction;
  const shaft = (fraction, depth, across, forward) => [center(fraction), rise * fraction, depth, across, forward];
  loft(mesh, [
    [-68, rise + 12, 0, 8, 9], [-65, rise + 5, 1, 18, 19], [-64, rise - 9, 2, 20, 19],
    [-65, rise - 23, 3, 15, 15], shaft(0.82, 4, 11, 12), shaft(0.69, 5, 10.8, 11),
    shaft(0.55, 5, 11.7, 10.2), shaft(0.43, 3, 10.2, 10), shaft(0.27, -3, 10.6, 10),
    [-14, 53, -7, 14, 9], [-10, 36, -9, 20, 8, 0.6, -0.1], [-6, 23, -8, 25, 6, 0.3, -0.14],
    [-3, 16, -7.5, 29, 4, 0, -0.17], [-2, 10, -6, 27, 4, 0, -0.16], [0, 4, -4, 23, 5, 0, -0.12],
  ], width);
  const head = profile ? [-74, rise, 0] : [-78, rise, -2];
  mesh.oval(head, profile ? 23 : 22, 23, 23, 32);
  mesh.oval([-51, rise + 1, -3], 10, 15, 12, 20);
  mesh.oval([-64, rise - 6, 15], 9, 11, 7, 18);
  const inset = profile ? 2 : 0;
  mesh.sweep([[-52, rise - 4, 10], [-52 - inset, rise - 31, 12 - inset], [-54 - inset, rise - 57, 14 - inset],
    [-40, rise * 0.62, 12]], [4.1, 3.6, 2.8, 1.2], 12);
  const start = mesh.indices.length;
  mesh.oval([-27, 13, -3], 8, 10, 8, 20);
  sites.medialFaces = { start, end: mesh.indices.length };
  mesh.oval([21, 14, -11], 8, 10, 6, 20);
  const medial = [-35, 13, -3], lateral = [29, 14, -11];
  sites.guides = [[-31, 13, 11], [-28, 10, -16]];
  if (profile) shapeDistalEnd(mesh, medial, lateral, sites.guides, profile);
  mesh.oval([16, 0, 0], 11, 11.5, 11.5, 24);
  mesh.sweep([[-24, 0, 0], [-20, 0, 0], [-14, 0, 0], [-8, 0, 0], [-2, 0, 0], [2, 0, 0]],
    [9, 11, 9, 9, 10.5, 8], 24);
  return [
    ['Humeral head', head], ['Deltoid tuberosity', [center(0.55) + 10 * width, rise * 0.55, 7]],
    ['Medial epicondyle', medial], ['Lateral epicondyle', lateral],
  ];
}

function radius(mesh, length, width) {
  loft(mesh, [
    [16, -14.5, 0, 5, 5, 0], [16, -16.5, 0, 9, 8.5, 0], [16, -18.5, 0, 10, 9.5, 0],
    [16, -21, 0, 9.5, 9, 0], [16, -25, 0, 7, 7, 0.4], [16, -32, 0, 6, 6],
    [15, -43, 1, 7, 8], [17, -55, 2, 8, 8], [20, -length * 0.32, 3, 7.5, 7.2],
    [23, -length * 0.49, 4, 6.7, 6], [20, -length * 0.68, 4, 6.6, 6], [16, -length * 0.8, 4, 7.6, 7],
    [14, -length + 30, 2, 11, 10], [12, -length + 13, 1, 14.5, 11.2], [12, -length + 4, 1, 15, 11],
    [14, -length, 2, 11, 9],
  ], width);
  mesh.oval([10, -48, 7], 5.5, 12, 5.3, 18);
  mesh.sweep([[23, -length + 18, 0], [24, -length + 5, 1], [24, -length - 5, 2]], [4.5, 4.7, 2.2], 12);
  return [['Radial head', [16, -17, 0]], ['Radial tuberosity', [7, -48, 9]], ['Radial styloid', [24, -length - 5, 2]]];
}

function ulna(mesh, length, width) {
  loft(mesh, [
    [-12, 13, -17, 5, 3, 0], [-12, 8, -19, 9, 5, 0], [-12, 0, -21, 11, 5, 0],
    [-12, -8, -20, 11, 6, 0], [-12, -14, -15, 11, 8, 0], [-12, -18, -8, 12, 12, 0],
    [-12, -23, -5, 12, 13, 0.4], [-13, -38, -5, 10, 11],
    [-16, -length * 0.28, -5, 7, 7.5], [-18, -length * 0.46, -3, 6.6, 6.7],
    [-17, -length * 0.67, -1, 5.5, 5.1], [-15, -length + 32, 0, 5, 5.4],
    [-15, -length + 15, 0, 7.2, 7], [-15, -length + 6, 0, 8.3, 8], [-15, -length + 2, 0, 6, 6],
  ], width);
  mesh.sweep([[-12, -25, -5], [-12, -21, 3], [-12, -18, 9]], [9, 7, 3], 16);
  mesh.sweep([[-19, -length + 11, -3], [-21, -length + 3, -3], [-21, -length - 3, -3]], [4, 3, 1.5], 12);
  return [['Olecranon', [-12, 13, -17]], ['Coronoid process', [-12, -18, 9]], ['Ulnar head', [-15, -length + 8, 0]]];
}

export function buildArm(body, widths = {}) {
  for (const width of Object.values(widths)) {
    if (!Number.isFinite(width) || width < 0.85 || width > 1.15) throw new RangeError('Bone width outside 85–115%');
  }
  const unit = body.scale / 1000;
  const rise = (body.shoulder[1] - body.elbow[1]) / unit;
  const length = body.forearmM / unit;
  const sites = {};
  const parts = [humerus, radius, ulna].map((generator, index) => {
    const mesh = new Surface();
    const id = shaftIds[index];
    const width = widths[id] ?? 1;
    const points = index === 0 ? generator(mesh, rise, width, body.humerus, sites) : generator(mesh, length, width);
    const landmarks = points.map(([name, position]) => ({ name, point: position.map(value => value * unit) }));
    return { id, name: id[0].toUpperCase() + id.slice(1), frame: id, landmarks, ...mesh.compile(unit) };
  });
  const radialHead = parts[1].landmarks[0].point;
  const ulnarHead = parts[2].landmarks[2].point;
  const twist = ulnarHead.map((value, index) => value - radialHead[index]);
  const axisLength = Math.hypot(...twist);
  return {
    parts: [...parts, ...handBones(body, widths)], origin: body.elbow,
    medialFaces: sites.medialFaces, ligamentGuides: sites.guides.map(point => point.map(value => value * 0.001 * body.scale)),
    flexion: { pivot: [0, 0, 0], axis: [-1, 0, 0] },
    rotation: { pivot: radialHead, end: ulnarHead, axis: twist.map(value => value / axisLength) },
  };
}

export function poseArm(arm, side, flexion, pronation, axisYaw = 0) {
  if (!['left', 'right'].includes(side) || ![flexion, pronation, axisYaw].every(Number.isFinite)) {
    throw new RangeError('Expected a side and finite angles in radians');
  }
  const sign = side === 'left' ? 1 : -1;
  const [offsetX, offsetY, offsetZ] = arm.origin;
  const humerus = [sign, 0, 0, sign * offsetX, 0, 1, 0, offsetY, 0, 0, 1, offsetZ];
  const alignment = rotate([0, 1, 0], axisYaw);
  const hinge = compose(humerus, alignment);
  const ulna = compose(humerus, rotate(transform(alignment, arm.flexion.axis, 0), flexion, arm.flexion.pivot));
  const radius = compose(ulna, rotate(arm.rotation.axis, pronation, arm.rotation.pivot));
  return { humerus, hinge, ulna, radius };
}
