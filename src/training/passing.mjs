import { muscleBalance } from '../motion/muscle-balance.mjs';
import { footPass } from '../motion/foot-pass.mjs';
import { solidSphere } from '../physics/sphere.mjs';
import { sphereContacts } from '../physics/sphere-contact.mjs';

// A flat practice lane for the reference adult. Positive X is the
// walker's left. The stripe measures passage and exerts no forces.
export function passingTrial(body, {
  hz = 240, kg = .7, x = .14, aim = -.6, aimed = true, friction = .85, surface = .5,
} = {}) {
  if (!Number.isSafeInteger(hz) || hz < 240 || !Number.isFinite(x) || !Number.isFinite(aim) ||
      !Number.isFinite(friction) || friction < 0) throw new RangeError('Invalid pass trial');
  const state = muscleBalance(body, hz), { model } = state;
  const ball = solidSphere({ kg, radius: .12, position: [x, .12, 1.3] });
  const field = state.contacts = sphereContacts(ball, surface);
  state.friction = friction;
  const start = ball.position.slice();
  const goal = { x: x + aim, z: start[2] + 1.4, width: .56 };
  const result = { time: 0, tick: 0, status: 'moving', contact: null, crossing: null, settled: false,
    impulse: [0, 0, 0], request: null, committedAt: null, peakSpeed: 0 };
  let quiet = 0, controller;
  function retarget(offset) {
    if (!Number.isFinite(offset)) throw new RangeError('Invalid pass target');
    if (result.request?.committed || result.contact || state.bracing || result.status !== 'moving') return false;
    goal.x = x + offset;
    controller?.replan();
    return true;
  }
  function outcome() {
    if (state.bracing || state.fallen) return 'fell';
    if (!result.contact) return 'no contact';
    if (result.contact.link !== result.request?.foot + ':foot') return 'wrong contact';
    if (!result.settled) return 'unsettled';
    if (!result.crossing) return 'short';
    return result.crossing.inside ? 'passed' : 'wide';
  }
  function advance(ticks = 1) {
    if (!Number.isSafeInteger(ticks) || ticks < 1) throw new RangeError('Expected positive tick count');
    for (let i = 0; i < ticks && result.status === 'moving'; i++) {
      if (!state.travel && !state.bracing && result.time >= .5) {
        controller = footPass(state, ball, goal, aimed);
        result.request = controller.request;
        state.travel = controller.gait;
      }
      const [oldX, , oldZ] = ball.position;
      state.step();
      result.time = ++result.tick / hz;
      if (result.request?.committed && result.committedAt == null) result.committedAt = result.time;
      for (let k = 0; k < 3; k++) result.impulse[k] += field.fromBody[k];
      if (!result.contact) {
        const c = field.contacts.find(c => c.normalImpulse > 1e-8);
        if (c) result.contact = { time: result.time, link: c.probe.link.name };
      }
      result.peakSpeed = Math.max(result.peakSpeed, Math.hypot(...ball.velocity));
      const [bx, , bz] = ball.position;
      if (!result.crossing && oldZ < goal.z && bz >= goal.z) {
        const f = (goal.z - oldZ) / (bz - oldZ);
        const across = oldX + f * (bx - oldX), error = across - goal.x;
        result.crossing = { x: across, time: (result.tick - 1 + f) / hz, error,
          inside: Math.abs(error) + ball.radius <= goal.width / 2 };
      }
      const stopped = state.travel && !state.travel.active && !state.bracing && Math.hypot(...model.com.velocity) < .02;
      quiet = stopped ? quiet + 1 : 0;
      result.settled = quiet >= .25 * hz;
      if (result.time >= 5.75 || (result.settled && result.crossing)) {
        result.status = outcome();
      }
    }
    return result;
  }
  return { state, ball, start, goal, result, advance, retarget };
}
