import { Surface } from '../geometry/surface.mjs';
import { identity, rotate } from '../geometry/frame.mjs';

const green = [120, 221, 175], shade = [34, 65, 60], chalk = [232, 224, 172];

export function laneMeshes(shot) {
  const { lane, radius, forward, goal, tolerance } = shot;
  const end = Math.ceil(Math.max(goal + tolerance + 0.25, Math.max(...forward) + radius) / lane.step);
  const half = 0.53, turf = new Surface(), paint = [], pins = new Surface();
  function quad(points, color) {
    const first = turf.vertex(points[0]);
    for (let index = 1; index < 4; index++) turf.vertex(points[index]);
    turf.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    for (let index = 0; index < 4; index++) paint.push(...color);
  }
  function strip(left, right, start, stop, color, lift = 0) {
    const point = (lateral, depth) => [lateral, lane.sample(depth, {}).height + lift, depth];
    quad([point(left, start), point(left, stop), point(right, stop), point(right, start)], color);
  }
  const rows = lane.chunk(-2, end + 2);
  for (let index = 1; index < rows.length; index++) {
    const start = rows[index - 1], stop = rows[index];
    const field = Math.abs(goal - (start.forward + stop.forward) * 0.5) <= tolerance;
    const color = field ? [60, 154, 120] : index % 2 ? [62, 107, 92] : [57, 98, 86];
    strip(-half, half, start.forward, stop.forward, color);
    for (const sign of [-1, 1]) {
      const edge = half * sign;
      const points = [start, stop].map(row => [edge, row.height, row.forward]);
      const lower = points.map(([lateral, up, depth]) => [lateral, up - 0.08, depth]);
      const side = [points[0], lower[0], lower[1], points[1]];
      quad(sign < 0 ? side : side.reverse(), shade);
      const inside = edge - sign * 0.012;
      strip(Math.min(edge, inside), Math.max(edge, inside), start.forward, stop.forward, field ? green : chalk, 0.002);
      if (start.forward >= 0) strip(edge - (sign > 0 ? 0.07 : 0), edge + (sign < 0 ? 0.07 : 0), start.forward, start.forward + 0.009, chalk, 0.003);
    }
  }
  for (const row of [rows[0], rows.at(-1)]) {
    const points = [[-half, row.height, row.forward], [-half, row.height - 0.08, row.forward],
      [half, row.height - 0.08, row.forward], [half, row.height, row.forward]];
    quad(row === rows[0] ? points.reverse() : points, shade);
  }
  for (const mark of [goal - tolerance, goal + tolerance]) {
    strip(-half, half, mark, mark + 0.014, green, 0.003);
    for (const lateral of [-0.48, 0.48]) {
      const base = lane.sample(mark, {}).height;
      pins.profile([[lateral, base + 0.19, mark, 0.009, 0.009], [lateral, base, mark, 0.025, 0.025]], 10);
    }
  }
  for (const depth of [shot.gustStart, shot.gustEnd]) strip(-0.49, 0.49, depth, depth + 0.009, [246, 165, 90], 0.002);
  const ground = { ...turf.compile(), colors: Uint8ClampedArray.from(paint) };
  const markers = pins.compile(), shell = new Surface(), shadeMesh = new Surface();
  shell.oval([0, 0, 0], radius, radius, radius, 32);
  shadeMesh.oval([0, 0, 0], radius, 0.001, radius, 20);
  const ball = shell.compile(), shadow = shadeMesh.compile();
  ball.colors = new Uint8ClampedArray(ball.positions.length);
  for (let index = 0; index < ball.positions.length; index += 3) {
    const seam = Math.min(Math.abs(ball.positions[index + 1]), Math.abs(ball.positions[index + 2])) < 0.01 * radius;
    ball.colors.set(seam ? [130, 59, 31] : [255, 157, 60], index);
  }
  return { ground, markers, ball, shadow };
}

export function laneRenderer(shot) {
  const { lane, across, forward } = shot;
  const { ground, markers, ball, shadow } = laneMeshes(shot);
  return (draw, frame) => {
    draw(ground, identity, shade);
    draw(markers, identity, green);
    const level = lane.sample(forward[frame], {});
    const local = rotate([1, 0, 0], -Math.atan(level.slope));
    local[3] = across;
    local[7] = level.height + 0.003;
    local[11] = forward[frame];
    draw(shadow, local, shade);
    const position = identity.slice();
    position[3] = across;
    position[7] = shot.up[frame];
    position[11] = forward[frame];
    draw(ball, position, chalk);
  };
}
