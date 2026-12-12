import { Surface } from '../geometry/surface.mjs';

const sides = [-1, 1];

function skull(mesh) {
  mesh.oval([0, 1.682, -0.009], 0.077, 0.078, 0.096, 28);
  mesh.oval([0, 1.637, -0.014], 0.067, 0.051, 0.069, 20);
  mesh.oval([0, 1.592, 0.055], 0.041, 0.024, 0.026, 16);
  mesh.oval([0, 1.549, 0.057], 0.03, 0.013, 0.021, 16);
  for (const sign of sides) {
    const face = (width, height, depth) => [sign * width, height, depth];
    mesh.sweep([face(0, 1.643, 0.075), face(0.026, 1.649, 0.078), face(0.052, 1.641, 0.066),
      face(0.058, 1.622, 0.061), face(0.041, 1.603, 0.07), face(0.018, 1.605, 0.076),
      face(0.009, 1.621, 0.08), face(0, 1.643, 0.075)],
      [0.009, 0.01, 0.009, 0.006, 0.008, 0.007, 0.006, 0.008]);
    mesh.sweep([face(0.064, 1.625, 0), face(0.069, 1.61, 0.04), face(0.048, 1.605, 0.063),
      face(0.028, 1.589, 0.066)], [0.008, 0.006, 0.012, 0.01]);
    mesh.sweep([face(0.054, 1.609, 0.005), face(0.052, 1.563, 0.012), face(0.028, 1.553, 0.055),
      face(0, 1.548, 0.069)], [0.01, 0.012, 0.01, 0.01]);
    mesh.shaft(face(0.002, 1.638, 0.076), face(0.009, 1.61, 0.092), 0.004);
    for (let tooth = 0; tooth < 6; tooth++) {
      const depth = 0.08 - tooth ** 2 * 0.0007;
      mesh.oval(face(0.0035 + tooth * 0.0066, 1.573, depth), 0.0034, 0.007, 0.005, 8);
      mesh.oval(face(0.0035 + tooth * 0.0066, 1.563, depth - 0.002), 0.0034, 0.006, 0.005, 8);
    }
  }
}

function spineDepth(height) {
  return -0.044 + 0.026 * Math.cos((height - 1.09) * 13);
}

function trunk(mesh) {
  for (let index = 0; index < 24; index++) {
    const height = 1.005 + index * 0.024;
    const depth = spineDepth(height);
    const width = 0.026 - index * 0.00057;
    mesh.oval([0, height, depth], width, 0.012, width * 0.87);
    mesh.sweep([[-width * 1.55, height, depth - 0.01], [0, height, depth],
      [width * 1.55, height, depth - 0.01]], [0.005, 0.009, 0.005]);
    mesh.shaft([0, height, depth - 0.005], [0, height - 0.012, depth - 0.044], 0.006);
  }
  mesh.sweep([[0, 1.416, 0.077], [0, 1.376, 0.097], [0, 1.288, 0.113],
    [0, 1.239, 0.106]], [0.02, 0.012, 0.014, 0.005], 12);
  mesh.sweep([[0, 1.02, -0.035], [0, 0.969, -0.062], [0, 0.909, -0.043]], [0.031, 0.038, 0.01]);
  for (const sign of sides) {
    for (let rib = 0; rib < 12; rib++) {
      const height = 1.445 - rib * 0.022;
      const back = spineDepth(height) - 0.014;
      const width = 0.078 + 0.067 * Math.sin((rib + 0.35) * Math.PI / 14);
      const front = 0.077 + 0.033 * Math.sin(rib * Math.PI / 12);
      const arc = rib < 7 ? 0.985 : [0.93, 0.87, 0.81, 0.61, 0.47][rib - 7];
      const path = [];
      for (let sample = 0; sample <= 18; sample++) {
        const phase = arc * sample / 18;
        const angle = Math.PI * phase;
        path.push([sign * (0.008 + width * Math.sin(angle)),
          height - (0.043 + 0.004 * rib) * phase - 0.025 * Math.sin(angle) ** 2,
          back + (front - back) * (1 - Math.cos(angle)) / 2]);
      }
      mesh.sweep(path, rib > 9 ? 0.004 : 0.0056);
    }
    const hip = (width, height, depth) => [sign * width, height, depth];
    mesh.sweep([hip(0.025, 0.984, -0.058), hip(0.079, 1.022, -0.045),
      hip(0.133, 1.039, -0.012), hip(0.143, 1.02, 0.03), hip(0.11, 0.94, 0.002)],
      [0.021, 0.028, 0.019, 0.014, 0.02], 12);
    mesh.sweep([hip(0.054, 0.983, -0.039), hip(0.09, 0.979, -0.011),
      hip(0.102, 0.926, -0.008)], [0.039, 0.042, 0.027], 12);
    mesh.sweep([hip(0.096, 0.943, 0), hip(0.079, 0.912, 0.043), hip(0.012, 0.885, 0.061),
      hip(0.034, 0.849, 0.024), hip(0.069, 0.85, -0.012), hip(0.097, 0.93, -0.005)],
      [0.023, 0.015, 0.016, 0.012, 0.017, 0.017], 12);
  }
}

function girdle(mesh, sign, shoulder) {
  const outer = shoulder[0];
  mesh.sweep([[0, 1.407, 0.074], [sign * 0.061, 1.418, 0.082],
    [sign * outer * 0.73, 1.446, 0.026], [sign * outer, 1.461, 0]], [0.01, 0.007, 0.008, 0.011]);
  mesh.sweep([[sign * 0.082, 1.293, -0.063], [sign * 0.099, 1.385, -0.065],
    [sign * outer, 1.449, -0.019]], [0.005, 0.024, 0.012]);
}

function upperArm(mesh, sign, shoulder, elbow) {
  const joint = [sign * shoulder[0], shoulder[1], shoulder[2]];
  mesh.oval(joint, 0.026, 0.026, 0.026, 16);
  mesh.shaft(joint, [sign * elbow[0], elbow[1], elbow[2]], 0.0125, 12);
  mesh.oval([sign * elbow[0], elbow[1], 0], 0.031, 0.018, 0.017);
}

function lowerArm(mesh, sign, origin, length, handScale) {
  const local = (width, down, depth) => [origin[0] + sign * width, origin[1] - down, origin[2] + depth];
  const wrist = (width, down, depth) => local(width, length + down * handScale, depth);
  mesh.sweep([local(-0.013, -0.009, -0.008), local(-0.014, 0.02, -0.006),
    local(-0.017, length * 0.46, 0), wrist(-0.016, -0.02, 0.004), wrist(-0.016, 0, 0.004)],
    [0.012, 0.013, 0.0068, 0.006, 0.009], 12);
  mesh.sweep([local(0.013, 0.009, 0), local(0.013, 0.025, 0), local(0.019, 0.095, 0.008),
    wrist(0.014, -0.048, 0.005), wrist(0.012, 0.002, 0.006)], [0.011, 0.007, 0.008, 0.008, 0.016], 12);
  for (let row = 0; row < 2; row++) {
    for (let column = 0; column < 4; column++) {
      mesh.oval(wrist((column - 1.5) * 0.013, 0.009 + row * 0.013, 0.006), 0.0075, 0.007, 0.009, 8);
    }
  }
  for (let finger = 0; finger < 4; finger++) {
    const width = (finger - 1.5) * 0.018;
    let down = [0.078, 0.086, 0.091, 0.085][finger];
    let joint = wrist(width, down, 0.009);
    mesh.shaft(wrist(width * 0.7, 0.025, 0.006), joint, 0.0042);
    for (const segment of [0.042, 0.025, 0.018]) {
      down += segment * [0.74, 0.94, 1, 0.93][finger];
      const end = wrist(width * (1 + down * 0.8), down, 0.01 + 2.8 * (down - 0.09) ** 2);
      mesh.shaft(joint, end, 0.0025 + 0.026 * segment, 6);
      joint = end;
    }
  }
  const thumb = [wrist(0.02, 0.022, 0.009), wrist(0.047, 0.055, 0.022),
    wrist(0.057, 0.081, 0.035), wrist(0.058, 0.104, 0.043)];
  for (let index = 1; index < thumb.length; index++) mesh.shaft(thumb[index - 1], thumb[index], 0.004);
}

function leg(mesh, sign) {
  const local = (width, height, depth = 0) => [sign * width, height, depth];
  mesh.oval(local(0.098, 0.923), 0.026, 0.026, 0.026);
  mesh.sweep([local(0.1, 0.924), local(0.144, 0.894), local(0.136, 0.852), local(0.107, 0.666, 0.022),
    local(0.087, 0.532, 0.014), local(0.085, 0.504, 0.012)], [0.018, 0.027, 0.017, 0.014, 0.022, 0.031], 12);
  mesh.oval(local(0.085, 0.497, 0.044), 0.019, 0.024, 0.009);
  mesh.oval(local(0.085, 0.499, 0.004), 0.038, 0.022, 0.028);
  mesh.sweep([local(0.084, 0.477, 0.012), local(0.084, 0.446, 0.014), local(0.09, 0.378, 0.022),
    local(0.096, 0.171, 0), local(0.095, 0.081), local(0.095, 0.067)],
    [0.034, 0.025, 0.016, 0.011, 0.018, 0.023], 12);
  mesh.shaft(local(0.115, 0.453, -0.001), local(0.125, 0.057), 0.0075);
  mesh.oval(local(0.103, 0.027, -0.022), 0.031, 0.027, 0.041);
  mesh.oval(local(0.103, 0.05, 0.012), 0.03, 0.021, 0.035);
  mesh.oval(local(0.107, 0.037, 0.06), 0.039, 0.021, 0.034);
  for (let toe = 0; toe < 5; toe++) {
    const width = 0.079 + toe * 0.019;
    const depth = 0.154 - toe ** 2 * 0.0016;
    mesh.shaft(local(0.088 + toe * 0.012, 0.04, 0.068), local(width, 0.015, depth), 0.007);
    mesh.shaft(local(width, 0.015, depth), local(width + 0.004, 0.012, depth + 0.029), 0.0054);
    mesh.shaft(local(width + 0.004, 0.012, depth + 0.029), local(width + 0.008, 0.01, depth + 0.05), 0.0045);
  }
}

function scaffold(shoulder) {
  const fixed = new Surface();
  skull(fixed);
  trunk(fixed);
  for (const sign of sides) {
    girdle(fixed, sign, shoulder);
    leg(fixed, sign);
  }
  return fixed;
}

export function buildScaffold(body) {
  return scaffold(body.shoulder.map(value => value / body.scale)).compile(body.scale);
}

export function buildSkeleton(body) {
  const { scale } = body;
  const shoulder = body.shoulder.map(value => value / scale);
  const elbow = body.elbow.map(value => value / scale);
  const fixed = scaffold(shoulder);
  const moving = new Surface();
  for (const sign of sides) upperArm(fixed, sign, shoulder, elbow);
  const handScale = body.handM / (0.176 * scale);
  lowerArm(fixed, -1, [-elbow[0], elbow[1], elbow[2]], body.forearmM / scale, handScale);
  lowerArm(moving, 1, [0, 0, 0], body.forearmM / scale, handScale);
  return [
    { name: 'Skeleton', translation: [0, 0, 0], ...fixed.compile(scale) },
    { name: 'Elbow.L', translation: body.elbow, ...moving.compile(scale) },
  ];
}
