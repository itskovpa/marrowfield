import { Surface } from '../geometry/surface.mjs';

const carpals = [
  ['Scaphoid', 13, 9, 2, 6.3, 7, 7.5], ['Lunate', -1, 8, 1, 6.1, 6.6, 7],
  ['Triquetrum', -15, 11, 1, 6, 5.3, 6], ['Pisiform', -16, 11, 13, 4.2, 5, 4],
  ['Trapezium', 23, 24, 4, 6.4, 7.5, 7.5], ['Trapezoid', 10, 24, 1, 5, 6.8, 6.4],
  ['Capitate', -3, 23, 0, 6, 7.8, 8], ['Hamate', -18, 24, 3, 7.6, 6.8, 7],
];

function digitSegment(mesh, start, end, width, segment) {
  const delta = end.map((value, axis) => value - start[axis]);
  const length = Math.hypot(...delta);
  const inset = segment === 0 ? 1.15 : width * (segment === 2 ? 0.96 : 0.7);
  const tip = segment === 3 ? 1.15 : width * (segment === 1 ? 0.9 : 0.65);
  const points = [0, 0.045, 0.14, 0.52, 0.81, 0.91, 0.97, 1].map(fraction => {
    const along = (inset + fraction * (length - inset - tip)) / length;
    return start.map((value, axis) => value + along * delta[axis]);
  });
  mesh.sweep(points, [0.54, 1.02, 1.08, 0.82, 0.97, 1.17, 0.92, 0.54].map(factor => width * factor), 12);
}

export function handBones(body, widths) {
  const parts = [];
  const unit = body.scale / 1000;
  const wrist = body.forearmM / unit;
  const stretch = body.handM / (176 * unit);
  const position = (across, down, depth) => [across, -wrist - down * stretch, depth];
  function add(mesh, id, name, group, landmarks) {
    parts.push({
      id, name, group, frame: 'radius', ...mesh.compile(unit),
      landmarks: landmarks.map(([name, point]) => ({ name, point: point.map(value => value * unit) })),
    });
  }
  for (const [name, across, down, depth, width, height, thickness] of carpals) {
    const mesh = new Surface();
    const center = position(across, down, depth);
    const factor = widths[name.toLowerCase()] ?? 1;
    mesh.oval(center, width * factor, height * stretch, thickness * factor, 14);
    add(mesh, name.toLowerCase(), name, 'Wrist', [['Center', center]]);
  }
  const digits = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'];
  const segments = ['Metacarpal', 'Proximal phalanx', 'Middle phalanx', 'Distal phalanx'];
  for (const [index, digit] of digits.entries()) {
    const across = (2.5 - index) * 19;
    let down = [0, 87, 91, 87, 79][index];
    const points = index === 0 ? [position(29, 33, 11), position(48, 56, 20),
      position(59, 83, 31), position(62, 105, 39)] : [
      position(across * 0.71, 33, 4), position(across, down, 1 + Math.abs(across) * 0.15),
    ];
    if (index !== 0) {
      for (const distance of [42, 25, 18]) {
        down += distance * [0, 0.95, 1, 0.94, 0.77][index];
        points.push(position(across * (1 + (down - 90) * 0.0025), down, 5 + 0.0022 * (down - 90) ** 2));
      }
    }
    for (let bone = 0; bone < points.length - 1; bone++) {
      const mesh = new Surface();
      const start = points[bone], end = points[bone + 1];
      const segment = index === 0 && bone === 2 ? 3 : bone;
      const id = `${digit.toLowerCase()}-${segment}`;
      const width = [4.2, 3.6, 3.1, 2.7][bone] * (index === 0 ? 1.12 : 1) * (widths[id] ?? 1);
      digitSegment(mesh, start, end, width, segment);
      add(mesh, id, segments[segment], digit, [['Base', start], ['Head', end]]);
    }
  }
  return parts;
}
