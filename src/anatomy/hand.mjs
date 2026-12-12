import { Surface } from '../geometry/surface.mjs';

const carpals = [
  ['Scaphoid', 13, 8, 2, 8.6, 8, 8], ['Lunate', -0.5, 8, 1, 7, 7, 8],
  ['Triquetrum', -13, 9, 2, 7, 6.6, 7], ['Pisiform', -14, 8, 11, 5, 6, 5],
  ['Trapezium', 21, 23, 4, 8, 9, 8], ['Trapezoid', 10, 23, 1, 6, 7, 7],
  ['Capitate', -1, 21, 0, 7, 11, 8.5], ['Hamate', -15, 23, 3, 9, 9, 8],
];

export function handBones(body) {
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
    mesh.oval(center, width, height * stretch, thickness, 14);
    add(mesh, name.toLowerCase(), name, 'Wrist', [['Center', center]]);
  }
  const digits = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'];
  const segments = ['Metacarpal', 'Proximal phalanx', 'Middle phalanx', 'Distal phalanx'];
  for (const [index, digit] of digits.entries()) {
    const across = (2.5 - index) * 19;
    const points = index === 0 ? [position(24, 27, 9), position(48, 56, 20),
      position(59, 83, 31), position(62, 105, 39)] : [
      position(across * 0.59, 29, 4), position(across, [0, 87, 91, 87, 79][index], 1 + Math.abs(across) * 0.15),
    ];
    if (index !== 0) {
      let down = [0, 87, 91, 87, 79][index];
      for (const distance of [42, 25, 18]) {
        down += distance * [0, 0.95, 1, 0.94, 0.77][index];
        points.push(position(across * (1 + (down - 90) * 0.0025), down, 5 + 0.0022 * (down - 90) ** 2));
      }
    }
    for (let bone = 0; bone < points.length - 1; bone++) {
      const mesh = new Surface();
      const start = points[bone], end = points[bone + 1];
      const width = [4.2, 3.6, 3.1, 2.7][bone] * (index === 0 ? 1.12 : 1);
      mesh.shaft(start, end, width, 12);
      mesh.oval(end, width * 1.45, width * 1.15, width * 1.34, 12);
      const segment = index === 0 && bone === 2 ? 3 : bone;
      add(mesh, `${digit.toLowerCase()}-${segment}`, segments[segment], digit, [['Base', start], ['Head', end]]);
    }
  }
  return parts;
}
