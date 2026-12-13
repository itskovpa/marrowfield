import { skullForwardMm } from './spine.mjs';
import { bridge, soften } from '../geometry/junction.mjs';

const hair = [48, 34, 33];
const bell = value => Math.exp(-value * value);
const clamp = value => Math.min(1, Math.max(0, value));
const mix = (first, second, weight) => first.map((value, index) => value + weight * (second[index] - value));
const profile = [
  [1765, 17, 12, -32], [1756, 40, 35, -56], [1739, 60, 60, -80], [1715, 74, 79, -97],
  [1690, 79, 87, -104], [1666, 78, 89, -107], [1647, 77, 85, -105], [1626, 77, 87, -98],
  [1605, 72, 90, -82], [1586, 67, 91, -56], [1568, 59, 89, -34], [1553, 44, 90, 2],
  [1543, 29, 86, 38], [1538, 16, 77, 57],
];

function section(height) {
  const index = Math.max(1, profile.findIndex(row => row[0] <= height));
  const top = profile[index - 1], bottom = profile[index];
  const before = profile[index - 2] ?? top, after = profile[index + 1] ?? bottom;
  const span = bottom[0] - top[0], ratio = (height - top[0]) / span;
  return top.map((value, axis) => {
    const incoming = span * (bottom[axis] - before[axis]) / (bottom[0] - before[0]);
    const outgoing = span * (after[axis] - value) / (after[0] - top[0]);
    return value + (bottom[axis] - value) * ratio ** 2 * (3 - 2 * ratio) +
      ratio * (1 - ratio) * ((1 - ratio) * incoming - ratio * outgoing);
  });
}

function face(across, height, row = section(height)) {
  const [, width, front, back] = row;
  const distance = Math.abs(across);
  const feature = (center, level, radius, length) => bell((distance - center) / radius) * bell((height - level) / length);
  const curve = Math.max(0, 1 - (across / width) ** 2) ** 0.37;
  const orbit = 5 * feature(33, 1664, 29, 11) - 5 * feature(32, 1648, 21, 12) + 6 * feature(42, 1624, 23, 23)
    + 16 * feature(64, 1624, 21, 35) + 5 * feature(38, 1599, 20, 27);
  const nose = 18 * feature(0, 1636, 16, 29) + 13 * feature(0, 1616, 12, 12) + 8 * feature(12, 1611, 7, 7);
  const lips = 5 * feature(0, 1585, 25, 16) + 3 * feature(7, 1586, 13, 4) + 4 * feature(0, 1578, 16, 5);
  return (back + front) / 2 + curve * ((front - back) / 2 + orbit + nose + lips + 5 * feature(0, 1556, 22, 10));
}

function stroke(mesh, color, points, radii) {
  mesh.color = color;
  mesh.sweep(points.map(([across, height, offset]) => [across, height, face(across, height) + offset]), radii, 10);
}

function eye(mesh, sign) {
  const center = sign * 32;
  const near = (across, height) => face(across, height) + 1 + 4 * bell((across - center) / 12) * bell((height - 1648) / 10);
  let previous;
  const white = [216, 199, 183], iris = [53, 89, 84], pupil = [19, 21, 27];
  mesh.color = pupil;
  for (const [width, height, color] of [[3, 3, pupil], [3.4, 3.4, iris], [5.4, 4.5, iris], [6.2, 4.9, pupil],
    [6.6, 5, white], [11, 5.2, white], [14, 5.5, white], [15, 6.1, [117, 66, 51]]]) {
    const loop = mesh.loop(32, (cosine, sine) => {
      const horizontal = center + width * cosine;
      const vertical = 1648 + height * sine * (sine > 0 ? 0.8 : 1) + (width > 10 ? sign * cosine * 1.3 - cosine ** 2 * sine * 2 : 0);
      return mesh.vertex([horizontal, vertical, near(horizontal, vertical)], color);
    });
    if (previous) mesh.stitch(previous, loop, true);
    else mesh.cap(loop, [center, 1648, near(center, 1648)]);
    previous = loop;
  }
  mesh.cap(previous, [center, 1648, face(center, 1648) - 3], true);
  mesh.color = [255, 255, 253];
  mesh.oval([center - 1.8, 1650.5, near(center - 1.8, 1650.5)], 1.3, 1.3, 1.1);
  stroke(mesh, hair, [[14, 1663], [20, 1664], [30, 1666], [42, 1667], [50, 1665], [56, 1661]]
    .map(([across, height]) => [sign * across, height, 0.5]), [0.8, 2.7, 3, 2.5, 1.8, 0.4]);
  stroke(mesh, hair, [[17, 1647, 1.8], [22, 1650, 3], [28, 1652, 4.3], [36, 1652.5, 4.3], [43, 1651, 3], [47, 1649, 1.8]]
    .map(([across, height, offset]) => [sign * across, height, offset]), [0.3, 0.9, 1, 1.1, 0.9, 0.3]);
  stroke(mesh, [100, 46, 34], [[6, 1606], [10, 1606], [14, 1607]].map(([across, height]) => [across * sign, height, 0.3]), [0.6, 1.7, 0.5]);
}

function hairline(mesh) {
  mesh.color = hair;
  let previous;
  for (let index = 1; index <= 25; index++) {
    const fraction = Math.min(1, index / 24);
    const loop = mesh.loop(112, (cosine, sine, angle) => {
      const edge = 1656 + 62 * sine - 37 * bell((sine - 0.23) / 0.12) - 7 * bell((sine - 0.94) / 0.16)
        + 10 * bell((sine + 0.04) / 0.16) + 2 * Math.sin(17 * angle);
      const level = 1765 + (edge - 1765) * fraction ** 1.6;
      const row = section(level);
      const [, width, front, back] = row;
      const wave = Math.sin(20 * angle + 9 * fraction + 1.6 * Math.sin(5 * angle));
      const crest = Math.max(0, sine) * Math.sin(fraction * Math.PI) * (1 - 0.65 * cosine);
      const radius = index === 25 ? 0.96 : 1.048 + 0.04 * (1 - fraction) + 0.1 * crest + 0.012 * wave;
      const color = mix(hair, [116, 71, 49], (wave + 1) * (0.09 + 0.18 * crest));
      const depth = sine > 0 ? face(width * cosine, level, row) : (back + front + (front - back) * sine) / 2;
      return mesh.vertex([width * cosine * radius - 9 * (1 - fraction) ** 2, level + 9 * (1 - fraction) + 18 * crest,
        depth * radius], color);
    });
    if (previous) mesh.stitch(previous, loop);
    else mesh.cap(loop, [-9, 1779, -9], true);
    previous = loop;
  }
  mesh.cap(previous, [0, 1666, -10]);
}

export function sculptHead(mesh, skin, neck) {
  const start = mesh.positions.length;
  let previous;
  const heights = Array.from({ length: 81 }, (_, index) => 1765 - index * 227 / 80);
  heights.splice(64, 2, 1584, 1582.8, 1581.2, 1580);
  for (const level of heights) {
    let activeWeight;
    const loop = mesh.loop(100, (cosine, sine) => {
      const base = 1555 - 16 * sine + 33 * Math.min(0, sine) ** 2;
      const top = 1590 + 51 * clamp(1 - sine);
      const height = level + (base - 1538) * clamp((top - level) / (top - 1538));
      const row = section(height);
      const [, width, front, back] = row;
      const jaw = clamp((1592 - height) / 27) * clamp(1 + sine);
      const opening = height > 1582 ? 0 : 0.8 + 0.2 * clamp((1581 - height) / 16);
      const across = width * cosine, distance = Math.abs(across);
      const lip = sine > 0 ? clamp((32 - distance) / 14) : 0;
      const weight = Math.round(100 * (jaw + lip * (opening - jaw))) / 100;
      if (weight !== activeWeight) mesh.bind(height <= 1582 ? 'mandible' : 'frontal', 'head', 'jaw', weight);
      activeWeight = weight;
      const depth = sine > 0 ? face(across, height, row) : (back + front + (front - back) * sine) / 2;
      const beard = clamp((1575 + 40 * (distance / 73) ** 2 - height) / 15) * clamp((depth + 16) / 30);
      const blush = bell((distance - 43) / 25) * bell((height - 1620) / 16) * Math.max(0, sine);
      const mouth = bell((height - 1582) / 6) * bell((distance / 24) ** 3) * Math.max(0, sine);
      const tone = mix(mix(skin, hair, beard * 0.15), [181, 78, 66], 0.23 * blush + 0.76 * mouth);
      const line = Math.abs(height - 1582) < 1 ? lip : 0;
      const curl = 1.6 * bell((distance - 21) / 6) * bell((height - 1582) / 5) * Math.max(0, sine);
      const ear = Math.hypot((height - 1634) / 29, (depth + 2) / 15);
      const helix = 10 * bell(ear ** 2) + 6 * bell((ear - 0.72) / 0.25);
      const color = mix(tone, [189, 110, 82], bell(ear * 1.7));
      const chin = clamp((1580 - height) / 28);
      return mesh.vertex([across + cosine * (helix + 5 * chin), height + curl - 5 * chin, depth - line], mix(color, [63, 26, 29], line));
    });
    if (previous) mesh.stitch(previous, loop);
    else mesh.cap(loop, [0, 1767, -10], true);
    previous = loop;
  }
  for (let index = start + 2; index < mesh.positions.length; index += 3) mesh.positions[index] += skullForwardMm;
  const join = [...neck.flat(), ...Array.from({ length: 600 }, (_, index) => mesh.owners.length - index - 1)];
  bridge(mesh, previous, neck[0], false, (first, second) => {
    const jaw = clamp((mesh.positions[3 * first + 2] - 25) / 60);
    mesh.bind('mandible', 'head', 'jaw', Math.round(8 * jaw) / 16);
    const vertex = mesh.midpoint(first, second);
    join.push(vertex);
    return vertex;
  });
  soften(mesh, join, 12);
  const shellEnd = mesh.indices.length;
  const detail = mesh.positions.length;
  for (const sign of [-1, 1]) {
    mesh.bind('frontal', 'head');
    eye(mesh, sign);
  }
  hairline(mesh);
  for (let index = detail + 2; index < mesh.positions.length; index += 3) mesh.positions[index] += skullForwardMm;
  return shellEnd;
}
