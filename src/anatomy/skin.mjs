import { Envelope, skinTransform } from '../geometry/binding.mjs';
import { bridge, junctionFilter, opening, soften, webbing } from '../geometry/junction.mjs';
import { columnDot } from '../geometry/frame.mjs';
import { Surface } from '../geometry/surface.mjs';
import { poseRig, reducedPose } from './pose.mjs';
import { sculptHead } from './portrait.mjs';
import { regionalOffsets } from './regional.mjs';
import { buildChains } from './chains.mjs';
import { fitCover } from './cover.mjs';
import { buildMusculature } from './musculature.mjs';

const skin = [226, 151, 110], cloth = [33, 75, 84], trim = [244, 166, 78], seam = [19, 40, 50];
const shade = (color, factor) => color.map(value => value * factor);
const bell = value => Math.exp(-value * value);
const clamp = value => Math.min(1, Math.max(0, value));

function trunk(mesh, span, shoulders) {
  const neck = [
    [1610, 51, 64, 2], [1592, 52, 64, 3], [1575, 51, 62, 3], [1558, 49, 62, 0],
    [1544, 49, 63, -4], [1532, 52, 66, -8], [1523, 58, 69, -11], [1516, 69, 72, -12],
    [1509, 88, 76, -12], [1503, span * 0.62, 83, -11], [1499, span * 0.76, 91, -9],
  ];
  const shoulderTop = neck.length, underarm = shoulderTop + 8;
  const rows = [
    ...neck, [1497, span * 0.85, 100, -7],
    [1464, span * 0.91, 103, -6], [1440, span * 0.95, 109, -4], [1418, span * 0.98, 115, -1],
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
    if (height >= 1558) mesh.bind('C5', 'C3', 'head', clamp((height - 1558) / 34));
    else if (height >= 1523) mesh.bind('C5', 'C5', 'C3', (height - 1523) / 35);
    else if (index < shoulderTop) mesh.bind('C5', 'chest', 'C5', (height - 1497) / 26);
    else if (height > 1170) mesh.bind('sternum', 'chest');
    else if (height > 1100) mesh.bind('L4', 'L3', 'chest', (height - 1100) / 70);
    else mesh.bind('L4', 'pelvis', 'L3', clamp((height - 1020) / 80));
    const loop = mesh.loop(64, (cosine, sine, angle) => {
      const column = Math.round(angle * 32 / Math.PI);
      if (index > shoulderTop && index < underarm && (column + 7) % 32 < 15) return -1;
      const ribs = 10 * bell((height - 1175) / 82);
      const lateral = (width + ribs) * cosine, distance = Math.abs(lateral);
      const pec = bell((distance - 86) / 72) * bell((height - 1361 - 0.09 * distance) / 66);
      const sternum = bell(lateral / 16) * bell((height - 1340) / 94);
      const abs = bell((distance - 36) / 29) * bell((height - 1195) / 104);
      const groove = bell((height - 1078) / 9) * bell(lateral / 8);
      const chest = 25 * pec - 4 * sternum + abs * (4 + 1.6 * Math.cos((height - 1150) * Math.PI / 27)) - 4 * groove
        + 13 * bell((height - 1290) / 76) * bell(lateral / 46) + 8 * bell((height - 1220) / 74);
      const clavicle = bell((height - 1491 + 0.08 * distance) / 11) * bell((distance - 82) / 57);
      const collar = 12 * bell((height - 1466 - 0.13 * distance) / 32) * bell((distance - 96) / 69) + 9 * clavicle;
      const back = 9 * bell((distance - 83) / 65) - 4 * bell(lateral / 18)
        + 14 * bell((height - 1157) / 197) * bell(lateral / 61)
        + 19 * bell((height - 1424) / 73) * bell((distance - 120) / 49)
        + 12 * bell((height - 1300) / 62) * bell((distance - 88) / 50);
      const throat = bell((height - 1502) / 39) * Math.max(0, sine) ** 2;
      const arch = 39 * throat + 20 * bell((height - 1498) / 48) * Math.min(0, sine) ** 2;
      const tendon = 5 * bell((distance - 20 - 0.41 * (height - 1510)) / 9) * bell((height - 1540) / 39);
      const nape = 6 * bell((height - 1515) / 42) * bell((distance - 34) / 27);
      const pleat = 15 * bell((height - 840) / 42) * bell((distance - 109) / 50);
      const posZ = center + sine * (depth + (sine > 0 ? chest + collar + pleat + tendon : back + nape));
      const shadow = 0.08 * sternum - 0.05 * clavicle + 0.27 * groove
        + 0.12 * bell((height - 1305 - distance * 0.09) / 16) * bell((distance - 90) / 60);
      const underChin = 0.1 * clamp(1 - index / 8) * Math.max(0, sine);
      const color = fabric ?? shade(skin, 1 - Math.max(0, sine) * shadow - underChin);
      const trapezius = 12 * bell((distance - span * 0.77) / 76) * bell((height - 1500) / 55);
      const level = index < 6 ? 1523 + (1 - index / 6) * (23 - 13 * sine + 24 * Math.min(0, sine) ** 2) : height;
      return mesh.vertex([lateral, level - arch + trapezius, posZ], color);
    });
    if (index) mesh.stitch(rings.at(-1), loop, false, column => index > shoulderTop && index <= underarm && (column + 8) % 32 < 16);
    rings.push(loop);
  }
  shoulders.push(rings.slice(0, underarm + 4));
  const bridge = Array.from({ length: 15 }, (_, index) => {
    const distance = (index - 7) / 8;
    return mesh.vertex([0, 803 + 45 * distance ** 2, -8 - 106 * distance], cloth);
  });
  return sign => {
    const point = (row, column) => rings[row][(64 + (sign > 0 ? column : 32 - column)) % 64];
    const edge = (row, column, down, across, count) => Array.from({ length: count }, (_, index) =>
      point(row + index * down, column + index * across));
    const shoulder = [...edge(shoulderTop, 0, 0, 1, 8), ...edge(shoulderTop, 8, 1, 0, 8), ...edge(underarm, 8, 0, -1, 16),
      ...edge(underarm, -8, -1, 0, 8), ...edge(shoulderTop, -8, 0, 1, 8)];
    const hip = [...edge(rings.length - 1, -16, 0, 1, 33), ...bridge];
    return { shoulder, hip: hip.slice(16).concat(hip.slice(0, 16)), neck: rings.slice(0, 7) };
  };
}

function foldElbow(loops, upper, lower, lengthM) {
  const first = loops[0], last = loops.at(-1);
  const weights = first.map((_, column) => clamp((Math.sin(2 * Math.PI * column / first.length) - 0.1) / 0.62));
  return (positions, frames) => {
    const arm = frames[upper], forearm = frames[lower];
    const bend = 1 - (arm[1] * forearm[1] + arm[5] * forearm[5] + arm[9] * forearm[9]);
    if (bend < 1e-8) return false;
    const strength = clamp(Math.sqrt(1.7 * bend));
    const handle = lengthM * Math.max(0.08, 0.35 - 0.17 * bend);
    for (let row = 1; row < loops.length - 1; row++) {
      const ratio = row / (loops.length - 1), left = 1 - ratio;
      const blend = ratio * ratio * (3 - 2 * ratio);
      for (let column = 1; column < first.length / 2; column++) {
        const weight = strength * weights[column];
        for (let axis = 0; axis < 3; axis++) {
          const index = loops[row][column] * 3 + axis, vertical = 4 * axis + 1;
          const tangent = 3 * ratio * left * handle * (ratio * forearm[vertical] - left * arm[vertical]);
          const curve = positions[first[column] * 3 + axis] * (1 - blend) + positions[last[column] * 3 + axis] * blend + tangent;
          positions[index] += weight * (curve - positions[index]);
        }
      }
    }
    return true;
  };
}

function digitSurface(mesh, path, joints, base, radius, thumb, mirrored) {
  const rings = [], widths = [], owners = [], weights = [];
  function ring(segment, fraction, width, weight = 1) {
    const start = path[segment], end = path[segment + 1];
    rings.push(start.map((value, axis) => value + (end[axis] - value) * fraction));
    widths.push(width);
    owners.push(segment);
    weights.push(weight);
  }
  if (!thumb) {
    ring(0, 0.36, 0.96, 0.7);
    ring(0, 0.64, 0.99);
  }
  ring(0, 0.86, 1.02);
  ring(1, 0, 1.045, 0.5);
  ring(1, 0.22, 0.978);
  ring(1, 0.52, 0.94);
  ring(1, 0.8, 0.89);
  ring(2, 0, 0.91, 0.5);
  ring(2, 0.23, 0.82);
  ring(2, 0.52, 0.83);
  ring(2, 0.85, 0.84);
  const length = Math.hypot(...path[3].map((value, axis) => value - path[2][axis]));
  for (const angle of [0, 0.48, 0.92, 1.31]) ring(2, 1 + 0.77 * radius * Math.sin(angle) / length, 0.8 * Math.cos(angle));
  const sides = 16, start = mesh.colors.length;
  const root = mesh.branch(rings, widths.map(value => value * radius), sides, mirrored, row => {
    const index = owners[row], current = joints[index];
    if (weights[row] === 1) mesh.bind(current, current);
    else mesh.bind(current, joints[index - 1] ?? base, current, weights[row]);
  });
  for (let row = rings.length - 7; row <= rings.length - 3; row++) {
    for (let column = 0; column < sides; column++) {
      const offset = start + 3 * (sides * row + column);
      const depth = (mesh.positions[offset + 2] - rings[row][2]) / radius;
      if (depth < (row === rings.length - 7 || row === rings.length - 3 ? -0.61 : -0.46)) {
        mesh.colors[offset] = 241;
        mesh.colors[offset + 1] = 178;
        mesh.colors[offset + 2] = 151;
      }
    }
  }
  return root;
}

function armSurface(mesh, rig, side, sign, previous, unit, shoulders) {
  const { body, arm } = rig;
  const span = body.shoulder[0] / unit, elbow = body.elbow[1] / unit, reach = body.elbow[0] / unit;
  const length = body.forearmM / unit, wrist = elbow - length, stretch = body.handM / (176 * unit);
  const palmRows = [];
  const segment = (across, height, depth, width, radius, slope = 0, color = skin, palm = 0, socket = false) => {
    const loop = mesh.loop(previous.length, (cosine, sine, angle) => {
      const column = Math.round(angle * previous.length / (2 * Math.PI));
      if (socket && (column + 1) % previous.length < 11) return -1;
      if (palm) {
        const outer = clamp((-cosine - 0.05) * 1.15);
        const joint = outer > 0.62 ? 'little-0' : 'ring-0';
        const cup = Math.round(palm * outer * 5) / 5;
        mesh.bind(`${side}:capitate`, hand, cup ? `${side}:${joint}` : hand, cup);
      }
      return mesh.vertex([sign * (across + cosine * width), height + slope * cosine, depth + sine * radius], color);
    });
    mesh.stitch(previous, loop, sign < 0, column => palmRows.length && (column + 2) % previous.length < 12);
    previous = loop;
  };
  const upper = `${side}:humerus`, lower = `${side}:ulna`, twist = `${side}:radius`, hand = `${side}:hand`;
  const stretchY = height => height + Math.min(0, height - 1435) * ((1435 - elbow) / 312 - 1);
  const deltoid = [previous];
  for (const [outer, inner, high, low, depth, weight] of [
    [2, -16, 1509, 1316, 93, 0.18], [32, -12, 1500, 1323, 88, 0.42], [59, -8, 1466, 1320, 79, 0.7],
    [74, -6, 1412, 1311, 71, 0.9], [81, -4, 1360, 1294, 65, 1],
  ]) {
    mesh.bind(upper, `${side}:girdle`, upper, weight);
    segment(span + (outer + inner) / 2, (stretchY(high) + stretchY(low)) / 2, 0, (outer - inner) / 2,
      depth, (stretchY(high) - stretchY(low)) / 2);
    deltoid.push(previous);
  }
  shoulders.push(deltoid);
  mesh.bind(upper, upper);
  const folds = [];
  for (const [fraction, width, depth, forward] of [[0.56, 51, 64, 3], [0.46, 50, 64, 4], [0.36, 48, 59, 3],
    [0.26, 45, 54, 0], [0.18, 44, 49, -1]]) {
    segment(reach - 57 * fraction, elbow + fraction * (1435 - elbow), forward, width, depth, 22 * fraction);
    if (fraction <= 0.46) folds.push(previous);
  }
  for (const [relative, width, depth, center, weight] of [[35, 43, 45, -1, 0.04], [20, 43, 42, -1, 0.14],
    [9, 43, 40, -2, 0.32], [0, 43, 39, -2, 0.5], [-10, 42, 39, -2, 0.7], [-22, 41, 39, -2, 0.91]]) {
    mesh.bind(relative > 0 ? upper : lower, upper, lower, weight);
    segment(reach - 3 - relative * 0.12, elbow + relative, center, width, depth);
    folds.push(previous);
  }
  for (const [fraction, width, depth, weight] of [[0.15, 41, 39, 0], [0.23, 43, 42, 0.05], [0.34, 42, 41, 0.16],
    [0.46, 38, 37, 0.35], [0.61, 35, 30, 0.58], [0.75, 32, 26, 0.78], [0.86, 32, 23, 0.93], [0.92, 33, 22, 1]]) {
    mesh.bind(fraction < 0.4 ? lower : twist, lower, twist, weight);
    segment(reach + 3, elbow - fraction * length, 1, width, depth);
    if (fraction <= 0.46) folds.push(previous);
  }
  for (const [down, width, depth, weight] of [[-11, 34, 22, 0.14], [0, 34, 22, 0.52], [10, 33, 22, 0.88],
    [26, 35, 20, 1], [45, 38, 19, 1], [61, 40, 17, 1]]) {
    mesh.bind(down < 0 ? twist : `${side}:capitate`, twist, hand, weight);
    segment(reach + 2, wrist - down * stretch, down < 10 ? 2 : 5, width, depth, 0, skin, clamp((down - 30) / 50), down === 26 || down === 45);
    if (down >= 10) palmRows.push(previous);
  }
  const fingers = [], blend = [];
  let webVertices;
  for (const [index, digit] of ['thumb', 'index', 'middle', 'ring', 'little'].entries()) {
    const parts = arm.parts.filter(part => part.id.startsWith(`${digit}-`));
    const positions = parts.map(part => part.landmarks[1].point);
    if (!index) positions.unshift(parts[0].landmarks[0].point);
    const path = positions.map(([across, height, depth]) => [reach + across / unit, elbow + height / unit, depth / unit]);
    if (!index) path[0] = [reach + 12, wrist - 24 * stretch, 6];
    else {
      path[0][0] = 0.84 * path[0][0] + 0.16 * reach;
      path[0][1] += 12 * stretch;
    }
    const radius = [11, 9.2, 9.4, 8.8, 7.8][index];
    const joints = rig.digits[index].slice(index ? 1 : 0).map(({ id }) => `${side}:${id}`);
    const base = index ? `${side}:${digit}-0` : hand;
    mesh.color = skin;
    const root = digitSurface(mesh, path, joints, base, radius, !index, sign < 0);
    if (!index) {
      const socket = opening(palmRows, -2, 12);
      blend.push(...socket, ...root);
      mesh.bind(`${side}:capitate`, hand, joints[0], 0.46);
      bridge(mesh, socket, root, sign < 0, (first, second) => {
        const vertex = mesh.midpoint(first, second);
        blend.push(vertex);
        return vertex;
      });
      webVertices = blend.slice();
    } else {
      blend.push(...root);
      fingers.unshift({ root, base, knuckle: positions[0] });
    }
  }
  const webStart = mesh.owners.length;
  const edges = Array.from({ length: fingers.length + 1 }, (_, index) => {
    const left = fingers[Math.max(0, index - 1)].knuckle, right = fingers[Math.min(3, index)].knuckle;
    return left.map((value, axis) => (value + right[axis]) / (2 * unit));
  });
  webbing(mesh, previous, fingers.map(finger => finger.root), sign < 0, (column, row) => {
    const offset = Math.min(3, Math.floor(column)), fraction = column - offset;
    const { base } = fingers[offset];
    const low = edges[offset], high = edges[offset + 1];
    const [across, height, depth] = low.map((value, axis) => value + fraction * (high[axis] - value));
    const outer = Math.max(0, Math.abs(column - 2) - 1);
    mesh.bind(`${side}:capitate`, base);
    return mesh.vertex([sign * (reach + across + (column < 2 ? -1 : 1) * outer * (11 - 4 * row ** 2)),
      elbow + height + (2 + 5 * row ** 2) * stretch, depth + row * (14 - 5 * outer ** 2)]);
  });
  for (let vertex = webStart; vertex < mesh.owners.length; vertex++) blend.push(vertex);
  soften(mesh, blend, 3);
  const elbowFold = foldElbow(folds, upper, lower, 0.46 * (1435 - elbow + length) * unit);
  const thumb = side + ':thumb-0';
  const thumbWeb = junctionFilter(mesh, webVertices);
  return (positions, frames) => {
    const changed = elbowFold(positions, frames);
    // Spread opposition across the web without moving the knuckle or tip.
    const strength = clamp(1 - columnDot(frames[hand], 0, frames[thumb], 0));
    if (strength < 1e-5) return changed;
    thumbWeb(positions, 6, 0.8 * strength);
    return true;
  };
}

function legSurface(mesh, { body, templates, parts }, side, sign, previous, unit) {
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
    [0.535, 77, 85, 6, seam, 1, 14], [0.53, 77, 85, 6, skin, 1, 14], [0.47, 74, 84, 5, skin, 1, 8],
    [0.37, 69, 81, 3, skin, 1, 4], [0.27, 64, 75, 2, skin, 1, 0], [0.18, 59, 66, 3, skin, 1, 0],
  ]) {
    mesh.bind(`${side}:femur`, `${side}:pelvis`, thigh, weight);
    segment(95 + 13 * Math.sin(fraction * 3.1), knee + (905 - knee) * fraction, forward, width, depth, material, slope);
  }
  for (const [offset, width, radius, depth, weight] of [[46, 55, 60, 2, 0.04], [25, 54, 59, 2, 0.15],
    [10, 53, 58, 2, 0.35], [0, 52, 57, 2, 0.5], [-16, 51, 54, 0, 0.73], [-32, 50, 50, -2, 0.94]]) {
    mesh.bind(`${side}:patella`, thigh, shin, weight);
    segment(96, knee + offset, depth, width, radius);
  }
  mesh.bind(`${side}:tibia`, shin);
  for (const [fraction, across, width, depth, center] of [[0.87, 97, 48, 48, -5], [0.79, 98, 51, 54, -13],
    [0.72, 98, 54, 58, -16], [0.63, 99, 53, 60, -16], [0.53, 99, 49, 56, -13], [0.4, 98, 44, 49, -10],
    [0.28, 98, 39, 42, -7], [0.16, 99, 35, 37, -6], [0.09, 99, 34, 36, -6]]) {
    segment(across, 76 + (knee - 76) * fraction, center, width, depth);
  }
  const toeRows = [];
  for (const [height, width, depth, center, weight] of [[95, 36, 39, -6, 0.1], [78, 37, 44, -6, 0.45],
    [65, 38, 62, 5, 0.75], [53, 41, 89, 29, 0.95], [42, 45, 101, 40, 1], [33, 48, 114, 51, 1],
    [20, 50, 122, 56, 1], [9, 50, 121, 54, 1], [2, 44, 116, 51, 1]]) {
    mesh.bind(`${side}:talus`, shin, foot, weight);
    const loop = mesh.loop(previous.length, (cosine, sine, angle) => {
      const column = Math.round(angle * previous.length / (2 * Math.PI));
      if (height < 53 && height > 2 && column > 4 && column < 20) return -1;
      return mesh.vertex([
        sign * (98 + width * cosine * (1 + 0.33 * sine) - 9 * bell((height - 50) / 13) * Math.max(0, sine)),
        height, (center + depth * sine) * stretch - (height === 2 ? 39 * stretch * Math.max(0, sine) ** 3 : 0),
      ], skin);
    });
    mesh.stitch(previous, loop, sign < 0, column => height < 53 && column >= 4 && column < 20);
    if (height <= 53) toeRows.push(loop);
    previous = loop;
  }
  mesh.cap(previous, [sign * 98, 0, 50 * stretch], sign < 0);
  mesh.color = skin;
  const toes = [];
  for (const [index, width] of [12, 10, 9.8, 9.4, 9].entries()) {
    const bones = templates.filter(part => part.id.startsWith(`toe-${index + 1}-`));
    const path = bones.map(part => {
      const [across, height, depth] = part.landmarks[1].point;
      return [across / unit, height / unit, depth / unit];
    });
    const tipId = `${side}:toe-${index + 1}-3`;
    mesh.bind(tipId, parts.find(part => part.id === tipId).frame);
    path[0][2] += 10 * stretch;
    const tip = path.at(-1), radii = path.map((_, step) => width * (0.94 - 0.09 * step / (path.length - 1)));
    for (const angle of [0.42, 0.87, 1.32]) {
      path.push([tip[0], tip[1], tip[2] + width * Math.sin(angle)]);
      radii.push(width * 0.85 * Math.cos(angle));
    }
    toes.push(mesh.branch(path, radii, 16, sign < 0));
  }
  mesh.bind(`${side}:talus`, foot);
  const webStart = mesh.owners.length;
  webbing(mesh, opening(toeRows, 4, 16), toes, sign < 0, (column, row) => {
    const index = Math.min(4, Math.floor(column));
    const interpolate = values => values[index] + (column - index) * (values[index + 1] - values[index]);
    const outer = Math.max(0, Math.abs(column - 2.5) - 1.5);
    return mesh.vertex([sign * (interpolate([43, 68, 89, 110, 131, 153]) + (column < 2 ? 1 : -1) * 4 * outer * row ** 2),
      16 + row * (15 - 5 * outer), stretch * (interpolate([142, 147, 145, 139, 131, 122]) - 5 * row ** 2)]);
  });
  soften(mesh, [...toes.flat(), ...Array.from({ length: mesh.owners.length - webStart }, (_, index) => webStart + index)], 2);
}

export function regionIndices({ source, owners }, parts, include) {
  const selected = parts.map(include);
  const indices = [];
  for (let offset = 0; offset < source.indices.length; offset += 3) {
    const first = source.indices[offset], second = source.indices[offset + 1], third = source.indices[offset + 2];
    if (selected[owners[first] - 1] && selected[owners[second] - 1] && selected[owners[third] - 1]) {
      indices.push(first, second, third);
    }
  }
  return new source.indices.constructor(indices);
}

export function buildSkin(rig, chains = buildChains(rig, { slackMm: 2, stiffnessNPerMm: 9 }), paths = buildMusculature(rig)) {
  const mesh = new Envelope(rig.parts);
  mesh.color = skin;
  const unit = rig.body.scale / 1000;
  const shoulders = [];
  const loops = trunk(mesh, rig.body.shoulder[0] / unit, shoulders);
  const folds = [];
  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? 1 : -1;
    const { shoulder, hip } = loops(sign);
    folds.push(armSurface(mesh, rig, side, sign, shoulder, unit, shoulders));
    legSurface(mesh, rig, side, sign, hip, unit);
  }
  mesh.relaxLoops(shoulders, 6, (across, height) =>
    0.62 * clamp((height - 1280) / 60) * clamp((1550 - height) / 45) * (0.25 + 0.75 * clamp(Math.abs(across) / 100)));
  const shellEnd = sculptHead(mesh, skin, loops(1).neck);
  const rest = poseRig(rig), binding = mesh.compileSkin(rest, unit);
  const response = fitCover(binding, rig, chains, rest, paths);
  const detail = regionalOffsets(rig, binding);
  const bulge = new Float32Array(binding.source.positions.length);
  // A shoulder seam belongs to both the trunk and arm loops, even across
  // open rows. Compile neighbours once so we can discard the source mesh.
  const collar = rig.relaxCollar && mesh.loopFilter(shoulders, 5, (x, y) =>
    .65 * clamp((Math.abs(x)-50)/70) * clamp((y-1280)/40));
  function deform(frames, displacement) {
    let offsets = displacement;
    if (!offsets && !frames[reducedPose]) {
      offsets = detail(frames);
      if (!offsets) bulge.fill(0);
      if (response.apply(frames, offsets ?? bulge)) offsets ??= bulge;
    }
    const posed = binding.deform(frames, offsets);
    let changed = !!offsets;
    if (collar && frames.chest?.[skinTransform]) {
      collar(posed.positions);
      changed = true;
    }
    for (const fold of folds) changed = fold(posed.positions, frames) || changed;
    return changed && !displacement ? Surface.updateNormals(posed) : posed;
  }
  return { ...binding, deform, shellEnd, paths, response };
}
