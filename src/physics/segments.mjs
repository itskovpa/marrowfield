// Rigid mass properties in each bone frame. The limb fractions are the
// existing flight model's estimates. Lengths follow the assembled rig.
// A solid ellipsoid with full diameters d has variance d² / 20 per axis.
const cache = new WeakMap();
export function segmentLayout(body) {
  if (cache.has(body)) return cache.get(body);
  const { scale: s, hip, knee, ankle, forearmM, shoulder, elbow, handM, footM } = body;
  const layout = [];
  function add(name, fraction, center, width, height, depth) {
    layout.push({ name, fraction, center, spread: [width, height, depth].map(d => d / Math.sqrt(20)) });
  }
  add('pelvis', .16, [0, hip[1] + .06 * s, 0], .31 * s, .28 * s, .22 * s);
  add('chest', .34, [0, 1.26 * s, .014 * s], 2 * shoulder[0], .48 * s, .215 * s);
  add('head', .08, [0, 1.64 * s, .028 * s], .16 * s, .25 * s, .2 * s);
  const mid = (a, b) => a.map((v, i) => (v + b[i]) / 2);
  for (const key of ['left:', 'right:']) {
    add(key + 'thigh', .10, mid(hip, knee), .16 * s, hip[1] - knee[1], .17 * s);
    add(key + 'shin', .046, mid(knee, ankle), .10 * s, knee[1] - ankle[1], .11 * s);
    add(key + 'foot', .014, [ankle[0], .04 * s, .26 * footM], .1 * s, .09 * s, footM);
    add(key + 'humerus', .028, shoulder.map((v, i) => (v - elbow[i]) / 2), .10 * s, body.upperArmM, .10 * s);
    add(key + 'ulna', .016, [0, -forearmM / 2, 0], .08 * s, forearmM, .075 * s);
    add(key + 'hand', .006, [0, -body.palmM, 0], .085 * s, handM, .04 * s);
  }
  cache.set(body, layout);
  return layout;
}

const vector = () => new Float64Array(3);

// For an articulated tree the velocity of each material vector is
// available directly, including on the very first frame after an impulse.
export function treeMomentum({ links, com }) {
  const parts = links.map(({ name, kg }) => ({
    name, kg, position: vector(), velocity: vector(), linear: vector(), angular: vector(), spin: vector(),
  }));
  const linear = vector(), angular = vector();
  function sample() {
    angular.fill(0);
    linear.fill(0);
    for (let i = 0; i < links.length; i++) {
      const { site, kg, radii } = links[i], part = parts[i];
      part.position.set(site.position);
      part.velocity.set(site.velocity);
      for (let k = 0; k < 3; k++) {
        const a = (k + 1) % 3, b = (k + 2) % 3;
        const orbital = (site.position[a] - com.position[a]) * site.velocity[b] -
          (site.position[b] - com.position[b]) * site.velocity[a];
        let spin = 0;
        for (const p of radii) spin += p.position[a] * p.velocity[b] - p.position[b] * p.velocity[a];
        part.spin[k] = kg * spin;
        linear[k] += part.linear[k] = kg * site.velocity[k];
        angular[k] += part.angular[k] = kg * (orbital + spin);
      }
    }
  }
  return { parts, kg: com.kg, center: com.position, linear, angular, sample };
}

// Each sample stores the center and three rotated covariance axes. Keeping
// axes as vectors handles the mirrored frames on the right side as well.
export function segmentMotion(body, kg) {
  const layout = segmentLayout(body);
  const parts = layout.map(({ name, fraction }) => ({
    name, kg: fraction * kg, position: vector(), velocity: vector(), linear: vector(),
    angular: vector(), spin: vector(),
  }));
  const center = vector(), linear = vector(), angular = vector(), inertia = new Float64Array(9);
  let prev = new Float64Array(12 * parts.length), next = prev.slice();
  function sample(frames, dt = 0, correlation) {
    center.fill(0);
    linear.fill(0);
    angular.fill(0);
    inertia.fill(0);
    for (let i = 0; i < parts.length; i++) {
      const { name, fraction, center: p, spread } = layout[i];
      const f = frames[name], part = parts[i];
      for (let j = 0; j < 3; j++) {
        const a = i * 12 + j, row = j * 4;
        const x = f[row] * p[0] + f[row + 1] * p[1] + f[row + 2] * p[2] + f[row + 3];
        part.velocity[j] = dt ? (x - part.position[j]) / dt : 0;
        linear[j] += part.linear[j] = part.kg * part.velocity[j];
        center[j] += fraction * x;
        next[a] = part.position[j] = x;
        for (let k = 0; k < 3; k++) next[a + 3 * (k + 1)] = f[row + k] * spread[k];
      }
    }
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i], w = part.kg;
      const base = 12 * i;
      for (let j = 0; j < 3; j++) next[base + j] -= center[j];
      part.angular.fill(0);
      part.spin.fill(0);
      // The first cross product is orbital. The remaining three integrate
      // spin over the segment's mass distribution, about its own center.
      for (let k = base; k < base + 12; k += 3) {
        const x = next[k], y = next[k + 1], z = next[k + 2];
        if (correlation) for (let j = 0; j < 3; j++) {
          const value = w * prev[k + j];
          correlation[j] += x * value;
          correlation[j + 3] += y * value;
          correlation[j + 6] += z * value;
        }
        inertia[0] += w * (y * y + z * z);
        inertia[4] += w * (x * x + z * z);
        inertia[8] += w * (x * x + y * y);
        inertia[1] -= w * x * y;
        inertia[2] -= w * x * z;
        inertia[5] -= w * y * z;
        if (!dt) continue;
        const out = k === base ? part.angular : part.spin;
        out[0] += w * (prev[k + 1] * z - prev[k + 2] * y) / dt;
        out[1] += w * (prev[k + 2] * x - prev[k] * z) / dt;
        out[2] += w * (prev[k] * y - prev[k + 1] * x) / dt;
      }
      for (let j = 0; j < 3; j++) angular[j] += part.angular[j] += part.spin[j];
    }
    inertia[3] = inertia[1];
    inertia[6] = inertia[2];
    inertia[7] = inertia[5];
    const old = prev;
    prev = next;
    next = old;
  }
  return { parts, kg, center, linear, angular, inertia, sample };
}

// Solve I omega = angular momentum, in world coordinates.
export function angularVelocity(I, x, y, z) {
  const a = I[4] * I[8] - I[5] * I[7], b = I[2] * I[7] - I[1] * I[8], c = I[1] * I[5] - I[2] * I[4];
  const d = I[5] * I[6] - I[3] * I[8], e = I[0] * I[8] - I[2] * I[6], f = I[2] * I[3] - I[0] * I[5];
  const g = I[3] * I[7] - I[4] * I[6], h = I[1] * I[6] - I[0] * I[7], i = I[0] * I[4] - I[1] * I[3];
  const det = I[0] * a + I[1] * d + I[2] * g;
  return [(a * x + b * y + c * z) / det, (d * x + e * y + f * z) / det, (g * x + h * y + i * z) / det];
}
