import { solidSphere } from '../physics/sphere.mjs';
import { sphereContacts } from '../physics/sphere-contact.mjs';

// Integrate the prop once per tick, with one common set of contact
// constraints. The solve order depends on identity, never right of way.
export function sharedBall(actors, settings) {
  const { floorFriction = .85, surface = .5 } = settings;
  if (!Number.isFinite(floorFriction) || floorFriction < 0) throw new RangeError('Invalid ball floor friction');
  const ball = solidSphere(settings), field = sphereContacts(ball, surface);
  const ports = actors.slice().sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    .map(a => a.placement.contactPort());
  const states = actors.map(a => a.state), { dt } = states[0];
  const floor = actors[0].origin[1];
  const touches = [], last = new Map();
  let tick = 0;
  if (ball.position[1] < floor + ball.radius - 1e-9) throw new RangeError('Ball starts below the floor');
  function step() {
    const { gravity } = states[0];
    for (const state of states) {
      if (state.gravity !== gravity || state.dt !== dt || state.contacts) {
        throw new RangeError('Shared ball needs one gravity, clock and contact solve');
      }
    }
    for (const state of states) {
      state.recruit();
      state.model.freeStep(dt);
    }
    field.begin(ports, dt, gravity, floor, floorFriction);
    for (const state of states) state.model.prepareConstraints(dt, 0);
    for (let pass = 0; pass < 24; pass++) {
      for (const state of states) state.model.solveConstraints(state.friction);
      field.solve();
    }
    field.finish();
    tick++;
    // Consecutive loaded ticks from the same probe form one touch.
    for (const { probe, impulse, normalImpulse } of field.contacts) {
      if (normalImpulse <= 1e-8) continue;
      let touch = last.get(probe);
      if (!touch || touch.end < tick - 1) {
        touch = { id: probe.id, link: probe.link.name, start: tick, end: tick, impulse: [0, 0, 0] };
        touches.push(touch);
        last.set(probe, touch);
      }
      touch.end = tick;
      for (let k = 0; k < 3; k++) touch.impulse[k] += impulse[k];
    }
    for (const state of states) {
      state.model.finishStep(dt);
      state.finish();
    }
  }
  function observe() {
    return Object.freeze({ radius: ball.radius, kg: ball.kg, position: Object.freeze([...ball.position]),
      velocity: Object.freeze([...ball.velocity]), spin: Object.freeze([...ball.spin]) });
  }
  return { field, step, observe, touches };
}
