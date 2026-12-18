export function planarTree(links, probes) {
  const size = links.length + 2;
  const vector = () => new Float64Array(size);
  const position = vector(), speed = vector(), free = vector(), force = vector(), scratch = vector();
  const mass = Array.from({ length: size }, vector), lower = Array.from({ length: size }, vector);
  const sine = vector(), cosine = vector();
  const points = [];
  function point(index, forward, up) {
    const path = [];
    while (index >= 2) {
      path.push({ index, forward, up });
      const link = links[index - 2];
      index = link.parent;
      forward = link.forward;
      up = link.up;
    }
    const tangent = vector(), normal = vector();
    tangent[0] = normal[1] = 1;
    const site = { path, tangent, normal, indices: [0, 1, ...path.map(segment => segment.index)] };
    points.push(site);
    return site;
  }
  const centers = links.map((link, index) => point(index + 2, link.centerZ, link.centerY));
  const stops = [];
  for (const [offset, { parent, min, max }] of links.entries()) {
    if (parent < 2) continue;
    const index = offset + 2, axis = vector();
    axis[index] = 1;
    axis[parent] = -1;
    stops.push({ index, parent, min, max, axis, direction: vector() });
  }
  const contacts = probes.map(({ link, forward, up, radius = 0 }) => Object.assign(point(link, forward, up), {
    link, radius, vertical: vector(), horizontal: vector(), normalNs: 0, tangentNs: 0,
  }));
  const com = {};
  function locate(pose = position) {
    for (let index = 2; index < size; index++) {
      sine[index] = Math.sin(pose[index]);
      cosine[index] = Math.cos(pose[index]);
    }
    for (const site of points) {
      site.z = pose[0];
      site.y = pose[1];
      site.vz = speed[0];
      site.vy = speed[1];
      site.az = site.ay = 0;
      for (const { index, forward, up } of site.path) {
        const offsetZ = forward * cosine[index] + up * sine[index];
        const offsetY = up * cosine[index] - forward * sine[index];
        const rate = speed[index];
        site.z += offsetZ;
        site.y += offsetY;
        site.tangent[index] = offsetY;
        site.normal[index] = -offsetZ;
        site.vz += offsetY * rate;
        site.vy -= offsetZ * rate;
        site.az -= offsetZ * rate * rate;
        site.ay -= offsetY * rate * rate;
      }
    }
    let total = 0, forward = 0, up = 0, vz = 0, vy = 0;
    for (let index = 0; index < links.length; index++) {
      const { kg } = links[index], center = centers[index];
      total += kg;
      forward += kg * center.z;
      up += kg * center.y;
      vz += kg * center.vz;
      vy += kg * center.vy;
    }
    com.kg = total;
    com.z = forward / total;
    com.y = up / total;
    com.vz = vz / total;
    com.vy = vy / total;
    return com;
  }

  function solve(rhs, result) {
    for (let row = 0; row < size; row++) {
      let value = rhs[row];
      for (let col = 0; col < row; col++) value -= lower[row][col] * result[col];
      result[row] = value / lower[row][row];
    }
    for (let row = size - 1; row >= 0; row--) {
      let value = result[row];
      for (let col = row + 1; col < size; col++) value -= lower[col][row] * result[col];
      result[row] = value / lower[row][row];
    }
  }

  function prepare(gravity) {
    locate();
    free.fill(0);
    for (const row of mass) row.fill(0);
    for (let index = 0; index < links.length; index++) {
      const { kg, inertia } = links[index];
      const { tangent, normal, indices, az, ay } = centers[index];
      mass[index + 2][index + 2] += inertia;
      for (const row of indices) {
        free[row] -= kg * (tangent[row] * az + normal[row] * (gravity + ay));
        for (const col of indices) mass[row][col] += kg * (tangent[row] * tangent[col] + normal[row] * normal[col]);
      }
    }
    for (let row = 0; row < size; row++) {
      for (let col = 0; col <= row; col++) {
        let value = mass[row][col];
        for (let inner = 0; inner < col; inner++) value -= lower[row][inner] * lower[col][inner];
        lower[row][col] = col === row ? Math.sqrt(value) : value / lower[col][col];
      }
    }
    force.set(free);
  }

  function dot(first, second) {
    let value = 0;
    for (let index = 0; index < size; index++) value += first[index] * second[index];
    return value;
  }
  function impulse(direction, amount) {
    for (let index = 0; index < size; index++) speed[index] += direction[index] * amount;
  }
  function push(site, newtonSeconds) {
    solve(site.tangent, scratch);
    impulse(scratch, newtonSeconds);
  }
  const active = [], limits = [];
  function advance(dt, floor, friction, belt = 0, iterations = 14) {
    solve(force, scratch);
    impulse(scratch, dt);
    active.length = 0;
    limits.length = 0;
    for (const stop of stops) {
      const { index, parent, min, max, axis, direction } = stop;
      const angle = position[index] - position[parent];
      const margin = 0.04 + Math.abs(speed[index] - speed[parent]) * dt;
      if (angle > min + margin && angle < max - margin) continue;
      solve(axis, direction);
      stop.inverse = 1 / (direction[index] - direction[parent]);
      stop.low = (min - angle) * (angle < min ? 0.25 : 1) / dt;
      stop.high = (max - angle) * (angle > max ? 0.25 : 1) / dt;
      limits.push(stop);
    }
    for (const site of contacts) {
      site.normalNs = site.tangentNs = 0;
      const gap = site.y - site.radius - floor;
      if (gap > Math.max(0.001, -dt * dot(site.normal, speed))) continue;
      site.limit = -(gap < 0 ? 0.24 : 1) * gap / dt;
      solve(site.normal, site.vertical);
      solve(site.tangent, site.horizontal);
      site.inverseN = 1 / dot(site.normal, site.vertical);
      site.inverseT = 1 / dot(site.tangent, site.horizontal);
      active.push(site);
    }
    for (let pass = 0; pass < iterations; pass++) {
      for (const stop of limits) {
        const rate = speed[stop.index] - speed[stop.parent];
        const change = Math.min(stop.high, Math.max(stop.low, rate)) - rate;
        if (change) impulse(stop.direction, change * stop.inverse);
      }
      for (const site of active) {
        const normal = Math.max(0, site.normalNs + (site.limit - dot(site.normal, speed)) * site.inverseN);
        impulse(site.vertical, normal - site.normalNs);
        site.normalNs = normal;
        const bound = friction * normal;
        const tangent = Math.max(-bound, Math.min(bound, site.tangentNs + (belt - dot(site.tangent, speed)) * site.inverseT));
        impulse(site.horizontal, tangent - site.tangentNs);
        site.tangentNs = tangent;
      }
    }
    for (let index = 0; index < size; index++) position[index] += dt * speed[index];
    locate();
  }
  return { position, speed, links, mass, centers, contacts, force, free, point, com, prepare, advance, locate, push };
}
