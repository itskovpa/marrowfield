import { sharedTrial } from './shared.mjs';

// Capture one solve at 30 Hz, including the exact last tick. Seeking never
// touches a live body. Each pose owns a packed copy of the rigid transforms.
export function sharedReplay(body, scene, options = {}) {
  const hz = options.hz ?? 240;
  const trial = sharedTrial(body, scene, scene.routes, options);
  const { actors, result, events, touches } = trial;
  const frames = [], log = [];
  const cast = actors.map(({ id, lane, fx, fz, origin, state }) => ({
    id, lane, fx, fz, origin, links: state.model.links.map(({ name, bind }) => ({ name, bind })),
  }));
  const counts = actors.map(() => 0);
  let decisions = 0, contacts = 0;
  function sample(a, index) {
    const { state, result: r, actions, heldBy, arrival } = a;
    const { links, com } = state.model;
    const pose = new Float64Array(12 * links.length);
    for (let i = 0; i < links.length; i++) pose.set(links[i].frame, 12 * i);
    while (counts[index] < actions.length) {
      const action = actions[counts[index]++];
      log.push({ id: a.id, type: action.type, tick: Math.round(action.time * hz) });
    }
    const [vx, , vz] = com.velocity;
    const travel = state.travel;
    const motion = arrival ? 'arrived' : travel?.sideStepM ? 'sidestep' :
      travel?.braking && travel.active ? 'braking' : heldBy ? 'yielding' :
      travel?.active ? travel.gait : travel ? 'settling' : result.time < .6 ? 'ready' : 'waiting';
    return { pose, x: r.x, z: r.z, speed: Math.hypot(vx, vz), motion, heldBy, arrival,
      error: Math.hypot(r.remaining, r.across) };
  }
  function capture() {
    const { time, tick, status, failure, separation } = result;
    const ball = trial.field?.prop;
    const prop = ball && { position: ball.position.slice(), radius: ball.radius,
      velocity: ball.velocity.slice(), rotation: ball.rotation.slice() };
    while (decisions < events.length) log.push(events[decisions++]);
    while (contacts < touches?.length) {
      const { id, link, start } = touches[contacts++];
      log.push({ id, type: 'touch', link, tick: start });
    }
    const people = actors.map(sample);
    const boxes = scene.boxes?.map(b => ({ ...b })) ?? [];
    frames.push({ tick, time, status, failure, separation, people, prop, boxes, logSize: log.length });
  }
  capture();
  function advance(count = 1) {
    if (!Number.isSafeInteger(count) || count < 1) throw new RangeError('Expected positive frame count');
    for (let i = 0; i < count && result.status === 'moving'; i++) {
      trial.advance(hz / 30);
      capture();
    }
    return frames.at(-1);
  }
  return { hz, cast, frames, log, advance };
}
