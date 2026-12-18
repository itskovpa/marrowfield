// Coulomb friction in the floor plane. Inputs are impulses per kg (m/s).
// Sharing one budget between both axes prevents diagonal acceleration gains.
export function traction(mass, dx, dz, normal, friction) {
  const request = Math.hypot(dx, dz);
  const fraction = request ? Math.min(1, Math.max(0, friction * normal) / request) : 1;
  mass.vx += fraction * dx;
  mass.vz += fraction * dz;
  return fraction;
}

// Plan the horizontal motion of the body proxy across loading, extension,
// flight, braking and settling. The articulated pose supplies the endpoints.
// The normal impulse in each stance is weight*time plus the change in
// vertical speed. Distribute that budget uniformly within each phase.
export function contactPlan(motion, centerAt, gravity, rest, finish) {
  const { duration, takeoff, touch } = motion;
  const phases = [];
  const zero = [0, 0, 0];
  let start = 0, position = rest, velocity = zero;
  function add(end, target, speed = zero, normal = gravity) {
    const span = end - start;
    const a = position, b = target, u = velocity, v = speed;
    phases.push({ end, normal, sample(t) {
      const p = 1 - (end - t) / span;
      const coordinate = j => a[j] + (b[j] - a[j]) * p * p * (3 - 2 * p) +
        p * (1 - p) * span * ((1 - p) * u[j] - p * v[j]);
      const rate = j => (b[j] - a[j]) * 6 * p * (1 - p) / span +
        u[j] * (1 - p) * (1 - 3 * p) + v[j] * p * (3 * p - 2);
      return { x: coordinate(0), z: coordinate(2), vx: rate(0), vz: rate(2) };
    } });
    start = end;
    position = target;
    velocity = speed;
  }
  if (takeoff) {
    const from = centerAt(takeoff), to = centerAt(touch), air = touch - takeoff;
    const launch = from.map((x, i) => (to[i] - x) / air);
    launch[1] += .5 * gravity * air;
    const impact = launch.slice();
    impact[1] -= gravity * air;
    const load = takeoff * .35, brake = (duration - touch) * .32;
    add(takeoff - load, centerAt(takeoff - load));
    add(takeoff, from, launch, gravity + launch[1] / load);
    add(touch, to, impact, 0);
    add(touch + brake, to.map((x, i) => x + .4 * brake * impact[i]), zero, gravity - impact[1] / brake);
  } else {
    // Split entry, balanced inversion, then controlled descent.
    for (const fraction of [.2, .4, .6, .8]) add(fraction * duration, centerAt(fraction * duration));
  }
  add(duration, finish);
  return phases;
}

// Split a fixed step at exact contact events. Never borrow traction from
// flight. Slip is the difference between the feasible and requested paths.
export function followPlan(phases, mass, time, dt, friction) {
  let t = time - dt, target, normal = 0;
  const vx = mass.vx, vz = mass.vz;
  for (const phase of phases) {
    if (t >= phase.end) continue;
    const end = Math.min(time, phase.end), h = end - t;
    const priorX = mass.vx, priorZ = mass.vz;
    target = phase.sample(end);
    const impulse = phase.normal * h;
    normal += impulse;
    const grip = traction(mass, target.vx - priorX, target.vz - priorZ, impulse, friction);
    const before = phase.sample(t);
    if (grip === 1 && impulse > 0 && Math.hypot(priorX - before.vx, priorZ - before.vz) < 1e-8) {
      // Exact integral of the quadratic velocity when the full impulse
      // is feasible. Retain any displacement from previous sliding.
      mass.x += target.x - before.x;
      mass.z += target.z - before.z;
    } else {
      mass.x += (priorX + mass.vx) * .5 * h;
      mass.z += (priorZ + mass.vz) * .5 * h;
    }
    t = end;
    if (t >= time) break;
  }
  return { dx: mass.x - target.x, dz: mass.z - target.z, vx: mass.vx - target.vx, vz: mass.vz - target.vz,
    normal: normal / dt, ax: (mass.vx - vx) / dt, az: (mass.vz - vz) / dt };
}
