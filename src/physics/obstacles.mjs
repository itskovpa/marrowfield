import { angularVelocity, segmentLayout } from './segments.mjs';
import { transform } from '../geometry/frame.mjs';
import { bounded } from './centroid.mjs';

// Upright sliding boxes constrained to the horizontal plane. The guide
// resists tipping and vertical motion. Lengths are metres, mass in kg.
export function obstacleField(state, body) {
  const { mass, dt, scale, momentum } = state;
  const boxes = [];
  const layout = segmentLayout(body);
  const probes = momentum.parts.map((part, i) => {
    const bone = part.name.split(':').at(-1);
    const radius = { head: .105, chest: .175, pelvis: .14, thigh: .105, shin: .09,
      foot: .085, humerus: .08, ulna: .062, hand: .059 }[bone];
    return { part, center: layout[i].center, radius: radius * scale, bottom: (bone === 'foot' ? .045 : radius) * scale };
  });

  function add(kind, distance, across = 0) {
    if (!['hurdle', 'block'].includes(kind) || !(distance > 0) || ![distance, across].every(Number.isFinite)) {
      throw new RangeError('Expected hurdle or block at a finite distance ahead');
    }
    const low = kind === 'hurdle', { yaw } = mass, s = Math.sin(yaw), c = Math.cos(yaw);
    const box = { kind, yaw, s, c, x: mass.x + distance * s + across * c,
      z: mass.z + distance * c - across * s, vx: 0, vz: 0,
      width: (low ? 1.15 : .84) * scale, depth: (low ? .09 : .55) * scale,
      height: (low ? .115 : 1.05) * scale, kg: (low ? 3 : 55) * scale ** 3, hits: 0 };
    boxes.push(box);
    return box;
  }
  function contact(box, hit) {
    // Resolve the most deeply overlapping segment first, once per tick.
    let best = 0, nx, nz, struck;
    const { c, s } = box, w = box.width / 2, d = box.depth / 2;
    for (const { part, radius, bottom } of probes) {
      const [x, y, z] = part.position;
      if (y - bottom >= box.height) continue;
      const a = (x - box.x) * c - (z - box.z) * s;
      const b = (x - box.x) * s + (z - box.z) * c;
      const da = a - bounded(a, -w, w), db = b - bounded(b, -d, d);
      const gap = Math.hypot(da, db);
      const depth = radius - gap;
      if (depth <= best) continue;
      const side = w - Math.abs(a) < d - Math.abs(b);
      const ux = gap ? da / gap : side ? Math.sign(a) || 1 : 0;
      const uz = gap ? db / gap : side ? 0 : Math.sign(b) || -1;
      best = depth;
      nx = ux * c + uz * s;
      nz = uz * c - ux * s;
      struck = part;
    }
    if (!struck) return;
    const [x, y, z] = struck.position, [cx, cy, cz] = momentum.center;
    // At a fall handoff the brace pose is reconstructed. Its finite
    // difference is not an impact speed. Use the tumbling body's twist.
    const vx = state.fallen ? mass.vx + mass.wy * (z - cz) - mass.wz * (y - cy) : struck.velocity[0];
    const vz = state.fallen ? mass.vz + mass.wx * (y - cy) - mass.wy * (x - cx) : struck.velocity[2];
    const approach = (box.vx - vx) * nx + (box.vz - vz) * nz;
    if (approach <= 0) return;
    // Inverse effective mass along the face normal includes r cross n.
    const ax = (y - cy) * nz, ay = (z - cz) * nx - (x - cx) * nz, az = -(y - cy) * nx;
    const [wx, wy, wz] = angularVelocity(momentum.inertia, ax, ay, az);
    const limb = struck.name.includes(':') && !state.fallen;
    const compliance = limb ? 1 / (3 * struck.kg) : 0;
    const impulse = approach / (1 / box.kg + 1 / momentum.kg + ax * wx + ay * wy + az * wz + compliance);
    box.vx -= nx * impulse / box.kg;
    box.vz -= nz * impulse / box.kg;
    hit(struck, nx * impulse, nz * impulse, box);
    box.hits++;
  }
  function advance(hit) {
    for (const box of boxes) {
      if (hit && Math.abs(box.x - mass.x) < 2 * scale && Math.abs(box.z - mass.z) < 2 * scale) contact(box, hit);
      const speed = Math.hypot(box.vx, box.vz);
      if (!speed) continue;
      const decay = Math.max(0, 1 - state.friction * state.gravity * dt / speed);
      box.x += box.vx * dt * .5 * (1 + decay);
      box.z += box.vz * dt * .5 * (1 + decay);
      box.vx *= decay;
      box.vz *= decay;
    }
  }
  // The prescribed brace changes shape during impact. Separate overlapping
  // probes along the face facing the body, even if a hand crossed the
  // center plane. Split displacement by inverse mass without adding bounce.
  function separate(frames) {
    for (const box of boxes) {
      if (Math.hypot(box.x - mass.x, box.z - mass.z) > 2 * scale) continue;
      const { s, c } = box, w = box.width / 2, d = box.depth / 2;
      const a = (mass.x - box.x) * c - (mass.z - box.z) * s;
      const b = (mass.x - box.x) * s + (mass.z - box.z) * c;
      const side = Math.abs(a) - w > Math.abs(b) - d;
      const sign = Math.sign(side ? a : b) || -1;
      const nx = sign * (side ? c : s), nz = sign * (side ? -s : c);
      let overlap = 0;
      for (const { part, center, radius, bottom } of probes) {
        const [x, y, z] = transform(frames[part.name], center);
        if (y - bottom >= box.height) continue;
        const across = Math.abs((x - box.x) * nz - (z - box.z) * nx);
        if (across > (side ? d : w) + radius) continue;
        const along = (x - box.x) * nx + (z - box.z) * nz;
        const half = side ? w : d;
        if (along < -half - radius) continue;
        overlap = Math.max(overlap, half + radius - along);
      }
      if (overlap < .001 * scale) continue;
      const correction = overlap - .0005 * scale;
      const shift = correction * box.kg / (box.kg + momentum.kg);
      box.x -= nx * (correction - shift);
      box.z -= nz * (correction - shift);
      mass.x += nx * shift;
      mass.z += nz * shift;
      for (const f of new Set(Object.values(frames))) {
        f[3] += nx * shift;
        f[11] += nz * shift;
      }
    }
  }
  return { boxes, add, advance, separate, clear() { boxes.length = 0; } };
}
