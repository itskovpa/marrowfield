import { compose, identity, rotate, transform } from '../geometry/frame.mjs';

function surfaceContacts(vertices, origin, points) {
  const local = vertices.slice();
  for (let index = 0; index < 8; index++) points.push({ local: new Float64Array(3), radius: 0.001 });
  const regions = new Uint8Array(local.length / 3);
  for (let index = 0; index < local.length; index += 3) {
    local[index] -= origin.x;
    local[index + 1] -= origin.y;
    local[index + 2] -= origin.z;
    regions[index / 3] = Number(local[index] > 0) + 2 * (local[index + 1] > 0) + 4 * (local[index + 2] > 0);
  }
  return (rotation, shape) => {
    for (const point of points) point.low = Infinity;
    for (let index = 0; index < local.length; index += 3) {
      if (shape) {
        local[index] = shape[index] - origin.x;
        local[index + 1] = shape[index + 1] - origin.y;
        local[index + 2] = shape[index + 2] - origin.z;
      }
      const up = rotation[4] * local[index] + rotation[5] * local[index + 1] + rotation[6] * local[index + 2];
      const point = points[regions[index / 3]];
      if (up >= point.low) continue;
      point.low = up;
      point.local[0] = local[index];
      point.local[1] = local[index + 1];
      point.local[2] = local[index + 2];
    }
  };
}

export function tumble(mass, feet, scale, surface) {
  const origin = { ...mass };
  const response = surface?.sample ? surface : null;
  const vertices = response ? response.sample(0, mass.y) : surface;
  let time = 0;
  const points = [];
  const refresh = vertices && surfaceContacts(vertices, origin, points);
  const radiusSquared = 0.235 * scale * scale;
  let rotation = identity;
  function site(across, up, forward, radius) {
    if (!vertices) points.push({ local: [across, up, forward], radius });
  }
  for (const foot of feet) {
    for (const along of [-0.045, 0.15]) {
      site(foot.x + along * scale * Math.sin(foot.yaw) - origin.x, foot.y + 0.038 * scale - origin.y,
        foot.z + along * scale * Math.cos(foot.yaw) - origin.z, 0.038 * scale);
    }
    site((foot.x - origin.x) * 0.5, -0.49 * scale, (foot.z - origin.z) * 0.5 + 0.09 * scale, 0.085 * scale);
  }
  for (const sign of [-1, 1]) {
    const across = Math.cos(origin.yaw) * sign * scale, forward = -Math.sin(origin.yaw) * sign * scale;
    site(across * 0.11, -0.08 * scale, forward * 0.11, 0.145 * scale);
    site(across * 0.18, 0.43 * scale, forward * 0.18, 0.125 * scale);
  }
  site(0, 0.67 * scale, 0, 0.144 * scale);
  function step(dt, gravity, friction) {
    time += dt;
    mass.vy -= gravity * dt;
    const shape = response?.sample(time, mass.y);
    refresh?.(rotation, shape);
    let loaded = false;
    for (const point of points) {
      if (point.low === Infinity) continue;
      const [across, up, forward] = transform(rotation, point.local, 0);
      const gap = mass.y + up - point.radius;
      const speed = mass.vy + mass.wz * across - mass.wx * forward;
      // Changing limb geometry must not launch the torso. Resolve shape
      // penetration geometrically below without adding rebound velocity.
      const bias = gap < 0 ? (response ? 0 : 0.16) : 1;
      const normal = Math.max(0, -speed - bias * gap / dt) /
        (1 + (across ** 2 + forward ** 2) / radiusSquared);
      if (!normal) continue;
      loaded = true;
      mass.vy += normal;
      mass.wx -= forward * normal / radiusSquared;
      mass.wz += across * normal / radiusSquared;
      const vx = mass.vx + mass.wy * forward - mass.wz * up;
      const vz = mass.vz + mass.wx * up - mass.wy * across;
      const drag = Math.min(friction * normal / Math.max(1e-8, Math.hypot(vx, vz)),
        radiusSquared / (radiusSquared + across ** 2 + up ** 2 + forward ** 2));
      mass.vx -= drag * vx;
      mass.vz -= drag * vz;
      mass.wx -= up * drag * vz / radiusSquared;
      mass.wy += drag * (across * vz - forward * vx) / radiusSquared;
      mass.wz += up * drag * vx / radiusSquared;
    }
    if (loaded && response && mass.y < 0.53 * scale) {
      // Dampen rolling at distributed soft contacts after impact.
      const damping = Math.exp(-7 * dt);
      mass.wx *= damping;
      mass.wy *= damping;
      mass.wz *= damping;
    }
    mass.x += mass.vx * dt;
    mass.y += mass.vy * dt;
    mass.z += mass.vz * dt;
    const spin = Math.hypot(mass.wx, mass.wy, mass.wz);
    if (spin > 1e-9) rotation = compose(rotate([mass.wx, mass.wy, mass.wz], spin * dt), rotation);
    if (response) {
      refresh(rotation);
      for (const point of points) mass.y = Math.max(mass.y, point.radius - point.low);
    }
  }
  function frame() {
    const matrix = rotateOrigin(rotation, origin);
    matrix[3] += mass.x;
    matrix[7] += mass.y;
    matrix[11] += mass.z;
    return matrix;
  }
  return { origin, step, frame, response, get time() { return time; } };
}

function rotateOrigin(rotation, origin) {
  const frame = rotation.slice();
  const offset = transform(rotation, [-origin.x, -origin.y, -origin.z], 0);
  frame[3] = offset[0];
  frame[7] = offset[1];
  frame[11] = offset[2];
  return frame;
}
