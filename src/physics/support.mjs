// Roll about the outside of the sole, including soft tissue over the toe.
export const footPivot = (body, pitch) => (pitch > 0 ? 0.201 : -0.07) * body.footM / 0.25;

const turn = (start, end, point) =>
  (end.x - start.x) * (point.z - start.z) - (end.z - start.z) * (point.x - start.x);

export function contactHull(points, hull) {
  hull.length = 0;
  points.sort((first, second) => first.x - second.x || first.z - second.z);
  for (let pass = 0; pass < 2; pass++) {
    const start = hull.length;
    for (let index = 0; index < points.length; index++) {
      const point = points[pass ? points.length - 1 - index : index];
      while (hull.length >= start + 2 && turn(hull.at(-2), hull.at(-1), point) <= 0) hull.pop();
      hull.push(point);
    }
    hull.pop();
  }
}

export function soleSupport(body) {
  const scale = body.scale, length = body.footM / 0.25;
  const corners = Array.from({ length: 8 }, (_, index) => ({
    side: index >> 2, across: (index & 1 ? 1 : -1) * 0.042 * scale,
    along: (index & 2 ? 0.14 : -0.06) * length, weight: 0, normal: 0, fx: 0, fz: 0,
  }));
  const points = [], hull = [], center = {}, pressure = {};
  function update(feet) {
    points.length = hull.length = 0;
    center.x = center.z = 0;
    for (const point of corners) {
      point.normal = point.fx = point.fz = point.weight = 0;
      const foot = feet[point.side];
      if (!foot?.planted) continue;
      if (foot.rock && point.along * foot.rock < 0) continue;
      const sine = Math.sin(foot.yaw), cosine = Math.cos(foot.yaw);
      const along = foot.rock || point.along;
      point.x = foot.x + cosine * point.across + sine * along;
      point.z = foot.z - sine * point.across + cosine * along;
      center.x += point.x;
      center.z += point.z;
      points.push(point);
    }
    if (!points.length) return;
    center.x /= points.length;
    center.z /= points.length;
    contactHull(points, hull);
  }

  function distribute(across, forward) {
    if (!points.length) return;
    const target = { x: across, z: forward };
    let best = Infinity, first, second, firstWeight, secondWeight;
    for (let index = 0; index < hull.length; index++) {
      const start = hull[index], end = hull[(index + 1) % hull.length];
      const area = turn(center, start, end);
      // When only a toe edge remains, project onto the segment below.
      const left = area > 0 ? turn(center, target, end) / area : -1;
      const right = area > 0 ? turn(center, start, target) / area : -1;
      if (left >= 0 && right >= 0 && left + right <= 1) {
        first = start;
        second = end;
        firstWeight = left;
        secondWeight = right;
        break;
      }
      const dx = end.x - start.x, dz = end.z - start.z;
      const fraction = Math.max(0, Math.min(1, ((across - start.x) * dx + (forward - start.z) * dz) / (dx * dx + dz * dz)));
      const distance = (start.x + dx * fraction - across) ** 2 + (start.z + dz * fraction - forward) ** 2;
      if (distance < best) {
        best = distance;
        first = start;
        second = end;
        firstWeight = 1 - fraction;
        secondWeight = fraction;
      }
    }
    const shared = Math.max(0, 1 - (firstWeight + secondWeight)) / points.length;
    for (const point of points) point.weight = shared;
    first.weight += firstWeight;
    second.weight += secondWeight;
    pressure.x = center.x * shared * points.length + first.x * firstWeight + second.x * secondWeight;
    pressure.z = center.z * shared * points.length + first.z * firstWeight + second.z * secondWeight;
  }
  return { corners, points, hull, center, pressure, update, distribute };
}
