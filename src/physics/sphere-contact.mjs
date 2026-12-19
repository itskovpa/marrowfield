// Sphere contacts. Each row points from a body probe (or the
// floor) toward the sphere. All reported impulses act ON the sphere.
const vec = () => new Float64Array(3);
function dot(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}
function cross(out, a, b, scale = 1) {
  out[0] = scale * (a[1] * b[2] - a[2] * b[1]);
  out[1] = scale * (a[2] * b[0] - a[0] * b[2]);
  out[2] = scale * (a[0] * b[1] - a[1] * b[0]);
}
function axis(size) {
  return { unit: vec(), lever: vec(), row: new Float64Array(size), response: new Float64Array(size), total: 0 };
}
function constraint(size) {
  const axes = [axis(size), axis(size), axis(size)];
  return { axes, normal: axes[0].unit, point: vec(), impulse: vec(), probe: null, gap: 0,
    friction: 0, target: 0, normalGain: 0, tangentGain: 0, normalImpulse: 0 };
}

function surfaceFriction(value) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError('Invalid surface friction');
  return value;
}

export function sphereContacts(prop, initialFriction = .5) {
  let friction = surfaceFriction(initialFriction);
  const { position, velocity, spin, kg, inertia, radius } = prop;
  const pool = [], contacts = [], ground = constraint(0);
  const fromBody = vec(), fromFloor = ground.impulse;
  let dt, supported;

  function prepare(c, probe, gap, mu, x, y, z, body = null) {
    c.body = body;
    c.probe = probe;
    c.gap = gap;
    c.friction = mu;
    // Allow travel up to contact this tick. No prescribed impact bounce.
    c.target = -Math.max(0, gap) / dt;
    const [normal, first, second] = c.axes;
    const n = normal.unit, t = first.unit;
    n[0] = x; n[1] = y; n[2] = z;
    const length = Math.hypot(x, z);
    t[0] = length ? z / length : 1;
    t[1] = 0;
    t[2] = length ? -x / length : 0;
    cross(second.unit, n, t);
    for (let k = 0; k < 3; k++) c.point[k] = position[k] - radius * n[k];
    for (const a of c.axes) {
      a.total = 0;
      cross(a.lever, n, a.unit, -radius);
      if (probe) body.contactRow(probe.link, c.point, a.unit, a.row, a.response);
    }
    c.normalGain = 1 / (1 / kg + dot(normal.row, normal.response));
    // Both tangent directions share a scalar step. Bound it by the
    // largest eigenvalue of the 2x2 inverse effective mass so projection
    // onto the friction disk is independent of the chosen tangent basis.
    const u = dot(first.row, first.response), v = dot(second.row, second.response);
    const uv = dot(first.row, second.response);
    c.tangentGain = 1 / (1 / kg + radius ** 2 / inertia + .5 * (u + v + Math.hypot(u - v, 2 * uv)));
  }

  function begin(port, step, gravity, floor, floorFriction) {
    dt = step;
    velocity[1] -= gravity * dt;
    contacts.length = 0;
    fromBody.fill(0);
    fromFloor.fill(0);
    const gap = position[1] - radius - floor;
    supported = gap <= Math.max(.002, dt * (1 - velocity[1]));
    if (supported) prepare(ground, null, gap, floorFriction, 0, 1, 0);
    if (Array.isArray(port)) {
      for (const body of port) include(body);
    } else include(port);
  }
  function include(body) {
    for (const p of body.probes) {
      const dx = position[0] - p.position[0], dy = position[1] - p.position[1], dz = position[2] - p.position[2];
      const reach = radius + p.radius;
      const distance = Math.hypot(dx, dy, dz), gap = distance - reach;
      if (distance < 1e-12) throw new RangeError('Coincident sphere and probe centers');
      const vx = velocity[0] - dot(p.J[0], body.v), vy = velocity[1] - dot(p.J[1], body.v);
      const vz = velocity[2] - dot(p.J[2], body.v);
      const closing = -(dx * vx + dy * vy + dz * vz) / distance;
      // Leave room for another constraint (e.g. a landing) to change
      // the approach speed later in the same solve.
      if (gap > Math.max(.005, dt * (closing + 2.5))) continue;
      const i = contacts.length;
      if (pool[i]?.axes[0].row.length !== body.v.length) pool[i] = constraint(body.v.length);
      const c = pool[i];
      prepare(c, p, gap, friction, dx / distance, dy / distance, dz / distance, body);
      contacts.push(c);
    }
  }

  function relative(a, body) {
    return dot(a.unit, velocity) + dot(a.lever, spin) - (body ? dot(a.row, body.v) : 0);
  }
  // Keep the normal on the current line of centers. A predicted normal
  // applied at today's centers gives a spinning probe a fictitious
  // closing speed and even a frictionless impact a torque.
  function sweptTarget(c, speed) {
    const { gap, probe, body } = c, r = radius + probe.radius, distance = r + gap;
    const dx = velocity[0] - dot(probe.J[0], body.v), dy = velocity[1] - dot(probe.J[1], body.v);
    const dz = velocity[2] - dot(probe.J[2], body.v);
    const lateral2 = dt * dt * Math.max(0, dx * dx + dy * dy + dz * dz - speed * speed);
    // Maximize (sqrt(r² - (t * lateralSpeed)²) - distance) / t
    // over the tick. The tightest bound occurs at tangency or at dt.
    const tangent2 = gap * (distance + r);
    if (lateral2 * distance * distance >= r * r * tangent2) {
      return -Math.sqrt(lateral2 * tangent2) / (r * dt);
    }
    return -(gap + lateral2 / (r + Math.sqrt(r * r - lateral2))) / dt;
  }
  function update(a, total, body) {
    const delta = total - a.total;
    if (!delta) return;
    a.total = total;
    for (let k = 0; k < 3; k++) {
      velocity[k] += a.unit[k] * delta / kg;
      spin[k] += a.lever[k] * delta / inertia;
    }
    if (body) body.contactImpulse(a.row, a.response, -delta);
  }
  function project(c) {
    const [normal, first, second] = c.axes;
    const speed = relative(normal, c.body);
    if (c.probe && c.gap > 0) {
      c.target = sweptTarget(c, speed);
    } else if (c.probe && c.gap < 0) {
      // Curved limb motion can accumulate a small overlap over many
      // ticks. Correct up to half while compressed. Remove this row's
      // own impulse when estimating the available closing speed.
      const closing = normal.total / c.normalGain - speed;
      c.target = Math.max(0, Math.min(.1, -.5 * c.gap / dt, .65 * closing));
    }
    const load = Math.max(0, normal.total + (c.target - speed) * c.normalGain);
    if (!load && !normal.total) return;
    update(normal, load, c.body);
    const u = first.total - relative(first, c.body) * c.tangentGain;
    const v = second.total - relative(second, c.body) * c.tangentGain;
    const scale = Math.min(1, c.friction * load / Math.max(1e-15, Math.hypot(u, v)));
    update(first, u * scale, c.body);
    update(second, v * scale, c.body);
  }
  function solve() {
    for (const contact of contacts) project(contact);
    if (supported) project(ground);
  }
  function report(c) {
    c.normalImpulse = c.axes[0].total;
    c.impulse.fill(0);
    for (const a of c.axes) for (let k = 0; k < 3; k++) c.impulse[k] += a.total * a.unit[k];
  }
  function finish() {
    if (supported) report(ground);
    for (const c of contacts) {
      report(c);
      for (let k = 0; k < 3; k++) fromBody[k] += c.impulse[k];
    }
    prop.integrate(dt);
  }
  function reset() {
    prop.reset();
    friction = initialFriction;
    contacts.length = 0;
    fromBody.fill(0);
    fromFloor.fill(0);
  }
  return {
    prop, contacts, fromBody, fromFloor, begin, solve, finish, reset,
    get friction() { return friction; },
    set friction(value) { friction = surfaceFriction(value); },
  };
}
