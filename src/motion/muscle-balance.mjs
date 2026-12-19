import { articulatedBody } from '../anatomy/articulation.mjs';
import { antagonists } from '../physics/antagonists.mjs';
import { bounded } from '../physics/centroid.mjs';

// Compute a feasible pressure target from the desired floating-base
// wrench. This is only an estimate for recruitment. The floor solver
// independently determines the impulses the character actually receives.
function recruitment(model) {
  const { q, v, rotation, mass, free, joints, probes } = model;
  const desired = q.slice(), demand = q.slice(), rest = q.slice();
  const soles = probes.filter(p => p.side != null);
  const mid = k => soles.reduce((sum, p) => sum + p.position[k], 0) / soles.length;
  const offsetX = rest[0] - mid(0), offsetZ = rest[2] - mid(2);
  function plan(target) {
    const rate = 7;
    desired[0] = 45 * (mid(0) + offsetX - q[0]) - 12 * v[0];
    desired[1] = 90 * (target[1] - q[1]) - 17 * v[1];
    desired[2] = 45 * (mid(2) + offsetZ - q[2]) - 12 * v[2];
    desired[3] = -49 * rotation[9] - 14 * v[3];
    desired[4] = -45 * rotation[2] - 12 * v[4];
    desired[5] = 49 * rotation[1] - 14 * v[5];
    for (const { index: i } of joints) desired[i] = rate ** 2 * (target[i] - q[i]) - 2 * rate * v[i];
    for (let i = 0; i < q.length; i++) {
      let value = -free[i];
      for (let j = 0; j < q.length; j++) value += mass[i][j] * desired[j];
      demand[i] = value;
    }
    const [fx, fy, fz, tx, , tz] = demand;
    if (fy > 0) {
      const x = q[0] + (tz - q[1] * fx) / fy;
      const z = q[2] - (tx + q[1] * fz) / fy;
      const lx = (soles[0].position[0] + soles[3].position[0]) / 2;
      const rx = (soles[4].position[0] + soles[7].position[0]) / 2;
      const left = bounded((x - rx) / Math.max(.05, lx - rx), 0, 1);
      for (let i = 0; i < 8; i++) {
        const p = soles[i], base = i < 4 ? 0 : 4;
        const heel = (soles[base].position[2] + soles[base + 2].position[2]) / 2;
        const toe = (soles[base + 1].position[2] + soles[base + 3].position[2]) / 2;
        const front = bounded((z - heel) / Math.max(.05, toe - heel), 0, 1);
        const weight = .5 * (i < 4 ? left : 1 - left) * (i % 2 ? front : 1 - front);
        for (const j of p.link.path) demand[j] -= weight * (fx * p.J[0][j] + fy * p.J[1][j] + fz * p.J[2][j]);
      }
    }
    // Local stretch feedback also stabilizes joint motion that produces
    // little change in the net wrench while both feet are on the floor.
    for (const { index: i, peak } of joints) {
      demand[i] += peak * (1.1 * (target[i] - q[i]) - .065 * v[i]);
    }
    return demand;
  }
  return { plan, rest };
}

export function muscleBalance(body, hz = 240) {
  if (!Number.isFinite(hz) || hz < 240) throw new RangeError('Balance needs at least 240 Hz');
  const model = articulatedBody(body), muscles = antagonists(model), policy = recruitment(model);
  const dt = 1 / hz, target = model.q.slice();
  const state = { model, muscles, target, dt, time: 0, strength: 1, friction: .85, gravity: 9.81,
    disabled: '', bracing: false, fallen: false, contacts: null };
  const pushes = [];
  const brace = policy.rest.slice();
  // Once the trunk tips far enough, replace the double-support request
  // with protective joint recruitment. Contact still decides the landing.
  function protect(demand) {
    const chest = model.byName.chest.frame;
    if (!state.bracing && (Math.abs(chest[9]) > .36 || Math.abs(chest[1]) > .36 || model.com.position[1] < .76 * body.scale)) {
      const forward = chest[9] > .2, back = chest[9] < -.2;
      state.bracing = true;
      brace.set(policy.rest);
      brace[model.byName.head.joints[0].index] = forward ? -.22 : .38;
      for (const side of ['left:', 'right:']) {
        const joint = name => model.byName[side + name].joints[0].index;
        brace[joint('humerus')] = forward ? .24 : .75;
        brace[joint('humerus') + 1] = forward ? -1.65 : back ? -.45 : -.75;
        brace[joint('ulna')] = -.4;
        brace[joint('hand')] = .6;
        brace[joint('thigh')] = forward ? -.52 : -1;
        brace[joint('shin')] = forward ? .95 : 1.24;
      }
    }
    if (!state.bracing) return;
    for (const { index: i, peak } of model.joints) {
      demand[i] = peak * (1.45 * (brace[i] - model.q[i]) - .105 * model.v[i]);
    }
  }
  function reset() {
    state.travel = null;
    state.time = 0;
    state.bracing = state.fallen = false;
    pushes.length = 0;
    model.reset();
    state.contacts?.reset();
    muscles.reset();
    target.set(policy.rest);
  }
  function push(name, x, z) {
    const link = model.byName[name];
    if (!link || !Number.isFinite(x + z)) throw new RangeError('Invalid push');
    const ticks = Math.round(.1 * hz);
    pushes.push({ site: link.site, ticks, fx: x / (ticks * dt), fz: z / (ticks * dt) });
  }
  function recruit() {
    model.prepare(state.gravity);
    const moving = state.travel?.active && !state.bracing;
    const demand = moving ? state.travel.plan(target) : policy.plan(target);
    protect(demand);
    if (state.bracing && state.travel) state.travel.active = false;
    muscles.drive(demand, state.fallen ? .24 * state.strength : state.strength, dt, !state.time, state.disabled, moving ? 2 : 0);
    for (let k = pushes.length - 1; k >= 0; k--) {
      const p = pushes[k], { J } = p.site;
      for (const i of p.site.link.path) model.force[i] += p.fx * J[0][i] + p.fz * J[2][i];
      if (!--p.ticks) pushes.splice(k, 1);
    }
  }
  function finish() {
    state.time += dt;
    if (model.com.position[1] < .54 * body.scale) state.fallen = true;
  }
  function step() {
    recruit();
    model.advance(dt, state.friction, 0, 24, state.contacts);
    finish();
  }
  return Object.assign(state, { step, recruit, finish, reset, push });
}
