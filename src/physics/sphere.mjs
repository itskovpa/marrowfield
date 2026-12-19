import { compose, identity, rotate } from '../geometry/frame.mjs';

const vector = () => new Float64Array(3);
function triple(values) {
  if (values?.length !== 3 || !Array.from(values).every(Number.isFinite)) {
    throw new RangeError('Expected three finite coordinates');
  }
  return new Float64Array(values);
}

// Solid, homogeneous sphere in world coordinates. Metres, kilograms,
// seconds and radians. Inertia is isotropic so spin stays in world axes.
export function solidSphere({ kg, radius, position, velocity = [0, 0, 0], spin = [0, 0, 0] }) {
  const inertia = .4 * kg * radius ** 2;
  if (![kg, radius, inertia].every(x => Number.isFinite(x) && x > 0)) throw new RangeError('Invalid sphere');
  const start = [triple(position), triple(velocity), triple(spin)];
  const p = vector(), v = vector(), w = vector(), rotation = new Float64Array(identity);
  function reset() {
    p.set(start[0]);
    v.set(start[1]);
    w.set(start[2]);
    rotation.set(identity);
  }
  function integrate(dt) {
    for (let k = 0; k < 3; k++) p[k] += v[k] * dt;
    const angle = Math.hypot(w[0], w[1], w[2]) * dt;
    if (angle > 0) rotation.set(compose(rotate(w, angle), rotation));
  }
  reset();
  return { kg, radius, inertia, position: p, velocity: v, spin: w, rotation, reset, integrate };
}
