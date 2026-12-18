import { transform } from '../geometry/frame.mjs';

// Reduced segment mass fractions, symmetric about the midline. Endpoints
// are in the posed rig's metre frame. The weights sum to one.
export function bodyCenter(body, frames, points) {
  const { scale, hip, knee, ankle, forearmM, shoulder, elbow } = body;
  const center = [0, 0, 0];
  function add(frame, point, weight) {
    const p = transform(frame, point);
    if (points) points.push([p[1], p[2], weight]);
    for (let i = 0; i < 3; i++) center[i] += weight * p[i];
  }
  add(frames.pelvis, [0, hip[1] + .06 * scale, 0], .16);
  add(frames.chest, [0, 1.26 * scale, .014 * scale], .34);
  add(frames.head, [0, 1.64 * scale, .028 * scale], .08);
  const mid = (a, b) => a.map((v, i) => (v + b[i]) / 2);
  for (const key of ['left:', 'right:']) {
    add(frames[key + 'thigh'], mid(hip, knee), .10);
    add(frames[key + 'shin'], mid(knee, ankle), .046);
    add(frames[key + 'foot'], [ankle[0], .04 * scale, .065 * scale], .014);
    add(frames[key + 'humerus'], shoulder.map((v, i) => (v - elbow[i]) / 2), .028);
    add(frames[key + 'ulna'], [0, -forearmM / 2, 0], .016);
    add(frames[key + 'hand'], [0, -body.palmM, 0], .006);
  }
  return center;
}

// For each time interval L = L_pose + I * correctionRate about the
// transverse axis. Choose one L so the total correction returns to zero
// at touchdown. Only the common rotation changes, preserving joint angles.
export function tumblePitch(body, pose, begin, end, samples = 72) {
  const step = (end - begin) / samples;
  const inverse = new Float64Array(samples), spin = new Float64Array(samples);
  let total = 0, inverseSum = 0, prior;
  for (let i = 0; i <= samples; i++) {
    const points = [];
    const [, y, z] = bodyCenter(body, pose(begin + i * step), points);
    let inertia = 0, momentum = 0;
    for (const [j, p] of points.entries()) {
      p[0] -= y;
      p[1] -= z;
      if (!prior) continue;
      const [a, b, weight] = prior[j];
      momentum += weight * (a * p[1] - b * p[0]);
      inertia += weight * ((a + p[0]) ** 2 + (b + p[1]) ** 2) / 4;
    }
    if (prior) {
      total += spin[i - 1] = momentum / inertia;
      inverseSum += inverse[i - 1] = 1 / inertia;
    }
    prior = points;
  }
  const angles = new Float64Array(samples + 1);
  for (let i = 0; i < samples; i++) angles[i + 1] = angles[i] + total / inverseSum * inverse[i] - spin[i];
  return t => {
    const f = Math.max(0, Math.min(samples, (t - begin) / step)), i = Math.min(samples - 1, Math.floor(f));
    return angles[i] + (angles[i + 1] - angles[i]) * (f - i);
  };
}

// Solve the initial velocity from the two support configurations. During
// flight, folding the limbs moves the pelvis relative to this parabola.
export function freeFlight(start, end, seconds, gravity) {
  if (!(seconds > 0 && gravity > 0)) throw new RangeError('Expected positive flight time and gravity');
  const velocity = start.map((v, i) => (end[i] - v) / seconds);
  velocity[1] += gravity * seconds / 2;
  return time => start.map((v, i) => v + time * (velocity[i] - (i === 1 ? gravity * time / 2 : 0)));
}
