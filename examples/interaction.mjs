import { footContact } from '../src/physics/foot.mjs';
import { regionAuthority } from '../src/motion/authority.mjs';
import { legStepper, recordLeg } from './kick.mjs';
import { createTarget } from './target.mjs';

function prepare(leg, body, frames, rate, drive) {
  const floor = footContact(body, leg.map(chain => chain.hinge));
  const lowZ = new Float64Array(frames).fill(Infinity), highZ = new Float64Array(frames).fill(-Infinity);
  const lowY = new Float64Array(frames).fill(Infinity), highY = new Float64Array(frames).fill(-Infinity);
  const substeps = rate / 60;
  recordLeg(leg, frames, rate, drive, true, (states, tick, dt) => {
    floor.step(states, null, 0, dt);
    const toe = floor.locate(states), frame = Math.floor(tick / substeps);
    lowZ[frame] = Math.min(lowZ[frame], toe.forward - toe.radius);
    highZ[frame] = Math.max(highZ[frame], toe.forward + toe.radius);
    lowY[frame] = Math.min(lowY[frame], toe.up - toe.radius);
    highY[frame] = Math.max(highY[frame], toe.up + toe.radius);
  });
  function gap(frame, ball) {
    const along = Math.max(0, lowZ[frame] - ball.forward, ball.forward - highZ[frame]);
    const above = Math.max(0, lowY[frame] - ball.up, ball.up - highY[frame]);
    const accelerationBound = 9.81 + 0.6 / ball.massKg;
    const travel = (Math.hypot(ball.speed, ball.rise) + accelerationBound / 60) / 60;
    return Math.hypot(along, above) - ball.radiusM - travel;
  }
  const joints = leg.map(({ angle, speed, torque, passive }) => ({ angle, speed, torque, passive }));
  const muscles = leg.flatMap(chain => chain.muscles.map(({ length, force, activity }) => ({ length, force, activity })));
  return { joints, muscles, gap };
}

export function shotRecorder(leg, body, frames, rate, drive) {
  const clip = prepare(leg, body, frames, rate, drive);
  const substeps = rate / 60, dt = 1 / rate;
  return settings => {
    const { shot, interact, ball } = createTarget(body, leg, settings, frames, rate);
    const step = legStepper(leg, frames, rate, drive);
    const select = regionAuthority(0.06, 0.12, 6);
    shot.dynamic = new Uint8Array(frames);
    shot.evaluations = 0;
    let live = false;
    for (let tick = 0; tick <= (frames - 1) * substeps; tick++) {
      if (live) {
        step.evaluate(tick);
        shot.evaluations++;
      }
      if (tick % substeps === 0) {
        const frame = tick / substeps;
        const next = select(clip.gap(frame, ball), live && step.matched(clip, frame));
        if (!live || !next) step.restore(clip, frame);
        live = next;
        shot.dynamic[frame] = Number(live);
        step.save(frame);
      }
      if (live) step.advance(tick, interact);
      else interact(null, tick, dt);
    }
    return shot;
  };
}
