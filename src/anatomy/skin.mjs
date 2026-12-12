import { Envelope } from '../geometry/binding.mjs';
import { poseRig } from './pose.mjs';
import { sculptHead } from './portrait.mjs';

const skin = [226, 151, 110], cloth = [33, 75, 84], trim = [244, 166, 78], seam = [19, 40, 50];
const shade = (color, factor) => color.map(value => value * factor);
const bell = value => Math.exp(-value * value);
const clamp = value => Math.min(1, Math.max(0, value));

function trunk(mesh, span) {
  const rows = [
    [1610, 52, 59, -14], [1570, 55, 66, -13], [1530, 55, 66, -11], [1518, 63, 69, -11],
    [1505, 92, 75, -9], [1494, span * 0.67, 83, -7], [1486, span * 0.82, 89, -6],
    [1464, span * 0.89, 98, -6], [1440, span * 0.93, 105, -4], [1418, span * 0.94, 112, -1],
    [1390, span * 0.95, 119, 1], [1360, span * 0.96, 123, 2], [1335, span * 0.96, 125, 3],
    [1315, span * 0.93, 123, 4], [1300, span * 0.9, 122, 5], [1285, span * 0.89, 120, 6],
    [1260, 74 + span * 0.48, 119, 7], [1246, 86 + span * 0.4, 118, 7], [1232, 94 + span * 0.35, 117, 7],
    [1218, 157, 115, 7], [1205, 155, 112, 7], [1192, 152, 110, 6], [1180, 150, 108, 6],
    [1166, 147, 105, 5], [1150, 144, 102, 5], [1137, 141, 100, 4], [1125, 139, 99, 4],
    [1100, 137, 98, 3], [1088, 138, 99, 2], [1078, 140, 101, 2], [1068, 143, 102, 1],
    [1056, 146, 104, 0], [1037, 151, 105, -1], [1035, 155, 108, -1, seam], [1029, 156, 109, -1, seam],
    [1026, 156, 109, -1, trim], [1023, 156, 109, -1, trim], [1020, 156, 109, -1, seam],
    [1002, 159, 110, -3, seam], [998, 162, 112, -3, cloth], [978, 171, 116, -6, cloth],
    [942, 181, 120, -9, cloth], [905, 188, 120, -12, cloth], [872, 190, 114, -10, cloth],
    [848, 188, 106, -8, cloth],
  ];
  const rings = [];
  for (const [index, [height, width, depth, center, fabric]] of rows.entries()) {
    if (height >= 1518) mesh.bind('C5', 'chest', 'head', clamp((height - 1500) / 83));
    else if (height > 1170) mesh.bind('sternum', 'chest');
    else mesh.bind('L4', 'pelvis', 'chest', clamp((height - 1010) / 160));
    const loop = mesh.loop(64, (cosine, sine, angle) => {
      const column = Math.round(angle * 32 / Math.PI);
      if (index > 6 && index < 14 && (column + 7) % 32 < 15) return -1;
      const lateral = width * cosine, distance = Math.abs(lateral);
      const pec = bell((distance - 87) / 68) * bell((height - 1361) / 59);
      const sternum = bell(lateral / 13) * bell((height - 1340) / 110);
      const abs = bell((distance - 36) / 29) * bell((height - 1195) / 104);
      const groove = bell((height - 1078) / 9) * bell(lateral / 8);
      const chest = 23 * pec - 6 * sternum + abs * (7 + 4 * Math.cos((height - 1150) * Math.PI / 26)) - 5 * groove;
      const collar = 7 * bell((height - 1452 - distance * 0.15) / 12) * bell((distance - 85) / 72);
      const back = 9 * bell((distance - 83) / 65) - 6 * bell(lateral / 18);
      const arch = 3 * bell((height - 1486) / 52) * cosine ** 6;
      const posZ = center + sine * (depth + (sine > 0 ? chest + collar : back));
      const shadow = 0.13 * sternum + 0.3 * groove + 0.13 * bell((height - 1305) / 15) * bell((distance - 90) / 60);
      const underChin = 0.19 * bell((height - 1560) / 39) * Math.max(0, sine);
      const color = fabric ?? shade(skin, 1 - Math.max(0, sine) * shadow - underChin);
      return mesh.vertex([lateral, height - arch, posZ], color);
    });
    if (index === 0) mesh.cap(loop, [0, height, center], true);
    else mesh.stitch(rings.at(-1), loop, false, column => index > 6 && index <= 14 && (column + 8) % 32 < 16);
    rings.push(loop);
  }
  const bridge = Array.from({ length: 15 }, (_, index) => {
    const distance = (index - 7) / 8;
    return mesh.vertex([0, 803 + 45 * distance ** 2, -8 - 106 * distance], cloth);
  });
  return sign => {
    const point = (row, column) => rings[row][(64 + (sign > 0 ? column : 32 - column)) % 64];
    const edge = (row, column, down, across, count) => Array.from({ length: count }, (_, index) =>
      point(row + index * down, column + index * across));
    const shoulder = [...edge(6, 0, 0, 1, 8), ...edge(6, 8, 1, 0, 8), ...edge(14, 8, 0, -1, 16),
      ...edge(14, -8, -1, 0, 8), ...edge(6, -8, 0, 1, 8)];
    const hip = [...edge(rings.length - 1, -16, 0, 1, 33), ...bridge];
    return { shoulder, hip: hip.slice(16).concat(hip.slice(0, 16)) };
  };
}

function armSurface(mesh, rig, side, sign, previous, unit) {
  const { body, arm } = rig;
  const span = body.shoulder[0] / unit, elbow = body.elbow[1] / unit, reach = body.elbow[0] / unit;
  const length = body.forearmM / unit, wrist = elbow - length, stretch = body.handM / (176 * unit);
  const segment = (across, height, depth, width, radius, slope = 0, color = skin) => {
    const loop = mesh.loop(previous.length, (cosine, sine) => mesh.vertex([
      sign * (across + cosine * width), height + slope * cosine, depth + sine * radius,
    ], color));
    mesh.stitch(previous, loop, sign < 0);
    previous = loop;
  };
  const upper = `${side}:humerus`, lower = `${side}:ulna`, twist = `${side}:radius`, hand = `${side}:hand`;
  const stretchY = height => height + Math.min(0, height - 1435) * ((1435 - elbow) / 312 - 1);
  for (const [outer, inner, high, low, depth, weight] of [
    [2, -16, 1481, 1316, 82, 0.18], [32, -12, 1474, 1323, 82, 0.42], [59, -8, 1452, 1320, 77, 0.7],
    [74, -6, 1412, 1311, 71, 0.9], [81, -4, 1360, 1294, 65, 1],
  ]) {
    mesh.bind(upper, `${side}:chest`, upper, weight);
    segment(span + (outer + inner) / 2, (stretchY(high) + stretchY(low)) / 2, 0, (outer - inner) / 2,
      depth, (stretchY(high) - stretchY(low)) / 2);
  }
  mesh.bind(upper, upper);
  for (const [fraction, width, depth, forward] of [[0.56, 49, 60, 2], [0.46, 47, 60, 4], [0.36, 44, 56, 3],
    [0.26, 40, 48, 0], [0.18, 38, 41, -3]]) {
    segment(reach - 57 * fraction, elbow + fraction * (1435 - elbow), forward, width, depth, 22 * fraction);
  }
  for (const [relative, width, depth, center, weight] of [[35, 38, 37, -4, 0.04], [20, 39, 34, -5, 0.14],
    [9, 40, 33, -5, 0.32], [0, 40, 33, -6, 0.5], [-10, 40, 34, -5, 0.7], [-22, 39, 36, -4, 0.91]]) {
    mesh.bind(relative > 0 ? upper : lower, upper, lower, weight);
    segment(reach - 3 - relative * 0.12, elbow + relative, center, width, depth);
  }
  for (const [fraction, width, depth, weight] of [[0.15, 41, 39, 0], [0.23, 43, 42, 0.05], [0.34, 42, 41, 0.16],
    [0.46, 38, 37, 0.35], [0.61, 33, 30, 0.58], [0.75, 29, 25, 0.78], [0.86, 28, 22, 0.93], [0.92, 29, 20, 1]]) {
    mesh.bind(fraction < 0.4 ? lower : twist, lower, twist, weight);
    segment(reach + 3, elbow - fraction * length, 1, width, depth);
  }
  for (const [down, width, depth, weight] of [[-11, 30, 20, 0.14], [0, 29, 19, 0.52], [10, 29, 18, 0.88],
    [26, 33, 20, 1], [45, 37, 20, 1], [65, 40, 17, 1], [80, 40, 15, 1], [90, 35, 12, 1], [95, 27, 7, 1]]) {
    mesh.bind(down < 0 ? twist : `${side}:capitate`, twist, hand, weight);
    segment(reach + 2, wrist - down * stretch, down < 10 ? 2 : 5, width, depth);
  }
  mesh.cap(previous, [sign * (reach + 2), wrist - 96 * stretch, 5], sign < 0);
  for (const [index, digit] of ['thumb', 'index', 'middle', 'ring', 'little'].entries()) {
    const parts = arm.parts.filter(part => part.id.startsWith(`${digit}-`));
    const positions = parts.map(part => part.landmarks[1].point);
    if (!index) positions.unshift(parts[0].landmarks[0].point);
    const path = positions.map(([across, height, depth]) => [sign * (reach + across / unit), elbow + height / unit, depth / unit]);
    if (!index) path[0] = [sign * (reach + 18), wrist - 29 * stretch, 5];
    else path[0][1] += 10 * stretch;
    const radius = [11, 9.2, 9.4, 8.8, 7.8][index];
    mesh.bind(`${side}:${digit}-1`, hand);
    mesh.color = skin;
    const tip = path.at(-1);
    mesh.sweep([...path, [tip[0], tip[1] - 3, tip[2] + 1]], [1.32, 1.04, 0.91, 0.8, 0.68].map(value => value * radius), 14);
    mesh.oval(tip, radius * 0.8, radius * 0.83, radius * 0.8, 12);
  }
}

function legSurface(mesh, body, side, sign, previous, unit) {
  const knee = body.kneeHeightM / unit, stretch = body.footM / (250 * unit);
  const thigh = `${side}:thigh`, shin = `${side}:shin`, foot = `${side}:foot`;
  const segment = (across, height, depth, width, radius, material = skin, slope = 0) => {
    const loop = mesh.loop(previous.length, (cosine, sine) => {
      const panel = material === cloth && cosine > 0.96;
      const color = panel ? (sine > 0.17 ? trim : seam) : material;
      return mesh.vertex([sign * (across + width * cosine), height + slope * cosine, depth + radius * sine], color);
    });
    mesh.stitch(previous, loop, sign < 0);
    previous = loop;
  };
  for (const [fraction, width, depth, forward, material, weight, slope] of [
    [0.79, 92, 105, -2, cloth, 0.44, 14], [0.72, 90, 101, 2, cloth, 0.72, 12],
    [0.62, 86, 94, 5, cloth, 0.94, 14], [0.57, 84, 92, 6, cloth, 1, 14],
    [0.56, 84, 92, 6, trim, 1, 14], [0.55, 84, 92, 6, trim, 1, 14], [0.54, 84, 92, 6, seam, 1, 14],
    [0.535, 77, 85, 6, seam, 1, 14], [0.53, 77, 85, 6, skin, 1, 14], [0.47, 74, 81, 8, skin, 1, 8],
    [0.37, 68, 75, 11, skin, 1, 4], [0.27, 62, 67, 10, skin, 1, 0], [0.18, 57, 57, 9, skin, 1, 0],
  ]) {
    mesh.bind(`${side}:femur`, `${side}:pelvis`, thigh, weight);
    segment(95 + 13 * Math.sin(fraction * 3.1), knee + (905 - knee) * fraction, forward, width, depth, material, slope);
  }
  for (const [offset, width, radius, depth, weight] of [[46, 53, 54, 5, 0.04], [25, 52, 52, 4, 0.15],
    [10, 52, 53, 4, 0.35], [0, 51, 53, 4, 0.5], [-16, 49, 50, 2, 0.73], [-32, 48, 48, -1, 0.94]]) {
    mesh.bind(`${side}:patella`, thigh, shin, weight);
    segment(96, knee + offset, depth, width, radius);
  }
  mesh.bind(`${side}:tibia`, shin);
  for (const [fraction, across, width, depth, center] of [[0.87, 97, 48, 48, -5], [0.79, 98, 51, 54, -13],
    [0.72, 98, 54, 57, -18], [0.63, 99, 53, 56, -20], [0.53, 99, 48, 50, -19], [0.4, 98, 39, 41, -13],
    [0.28, 98, 32, 35, -10], [0.16, 98, 28, 32, -8], [0.09, 98, 29, 31, -8]]) {
    segment(across, 76 + (knee - 76) * fraction, center, width, depth);
  }
  for (const [height, width, depth, center, weight] of [[95, 31, 33, -8, 0.1], [78, 33, 39, -7, 0.45],
    [65, 34, 51, 0, 0.75], [53, 36, 70, 13, 0.95], [42, 40, 91, 29, 1], [33, 45, 114, 51, 1],
    [20, 47, 120, 56, 1], [9, 46, 118, 54, 1], [2, 40, 111, 51, 1]]) {
    mesh.bind(`${side}:talus`, shin, foot, weight);
    const loop = mesh.loop(previous.length, (cosine, sine) => mesh.vertex([
      sign * (98 + width * cosine * (1 + 0.33 * sine)), height, (center + depth * sine) * stretch,
    ], skin));
    mesh.stitch(previous, loop, sign < 0);
    previous = loop;
  }
  mesh.cap(previous, [sign * 98, 0, 50 * stretch], sign < 0);
  mesh.color = skin;
  for (const [index, tip] of [193, 192, 186, 177, 169].entries()) {
    const width = [13, 10, 9.8, 9.4, 9][index];
    const across = sign * (58 + index * 20);
    mesh.bind(`${side}:toe-${index + 1}-3`, foot);
    mesh.sweep([[across, 17, 119 * stretch], [across, 14, (tip - 17) * stretch], [across, 11, tip * stretch]],
      [width * 1.4, width * 1.05, width * 0.86], 14);
    mesh.oval([across, 11, tip * stretch], width * 0.86, width * 0.85, width, 14);
  }
}

export function buildSkin(rig) {
  const mesh = new Envelope(rig.parts);
  mesh.color = skin;
  const unit = rig.body.scale / 1000;
  const loops = trunk(mesh, rig.body.shoulder[0] / unit);
  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? 1 : -1;
    const { shoulder, hip } = loops(sign);
    armSurface(mesh, rig, side, sign, shoulder, unit);
    legSurface(mesh, rig.body, side, sign, hip, unit);
  }
  sculptHead(mesh, skin);
  return mesh.compileSkin(poseRig(rig), unit);
}
