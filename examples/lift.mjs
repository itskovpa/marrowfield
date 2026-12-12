import { buildBody } from '../src/anatomy/body.mjs';
import { recoverPose, sampleClip } from '../src/motion/clip.mjs';
import { downwardForce, inScope } from '../src/physics/field.mjs';
import { stepHinge, trackingTorque } from '../src/physics/hinge.mjs';

const keys = [[0, 12], [0.5, 12], [2, 102], [3.8, 102], [5.5, 12], [6, 12]]
  .map(([time, degrees]) => [time, degrees * Math.PI / 180]);
const duration = keys.at(-1)[0];
const samplesPerSecond = 60;
export const recovery = 0.6;
const gravity = 9.81;

function makeTrack(count) {
  return { angle: new Float64Array(count), speed: new Float64Array(count) };
}

export function recordLift(recipe, ticksPerSecond = 240, referenceOnly = false) {
  const { version, actor, field } = recipe;
  const substeps = ticksPerSecond / samplesPerSecond;
  if (version !== 1) throw new RangeError('Expected a version 1 recipe');
  if (!Number.isInteger(substeps) || substeps < 2 || substeps > 32) {
    throw new RangeError('Use a tick rate from 120 to 1920 Hz in multiples of 60');
  }
  if (![field.startS, field.endS, field.downN].every(Number.isFinite) || field.startS < 0 ||
      field.endS - field.startS < 1 / ticksPerSecond || field.endS + recovery > duration ||
      field.downN < 0 || field.downN > 100) {
    throw new RangeError('Use 0–100 N for at least one tick and leave 0.6 s for recovery in the six-second take');
  }
  const body = buildBody(recipe.body);
  const { hinge, palmM } = body;
  const enabled = inScope(actor, field) && field.downN > 0;
  const count = samplesPerSecond * duration + 1;
  const times = new Float32Array(count);
  const clip = makeTrack(count);
  const reaction = makeTrack(count);
  const target = { angle: 0, speed: 0, acceleration: 0 };
  const state = { angle: 0, speed: 0 };
  const pose = { angle: 0, speed: 0 };
  const gain = 17;
  const damping = 1.45 * Math.sqrt(gain * hinge.inertiaKgM2);
  let steps = 0;

  for (let tick = 0; tick <= duration * ticksPerSecond; tick++) {
    const time = tick / ticksPerSecond;
    const dynamic = !referenceOnly && enabled && time >= field.startS && time < field.endS + recovery;
    const keyframe = tick % substeps === 0;
    if (!dynamic && !keyframe) continue;
    sampleClip(keys, time, target);
    if (dynamic && steps === 0) {
      state.angle = target.angle;
      state.speed = target.speed;
    }
    if (keyframe) {
      const frame = tick / substeps;
      times[frame] = time;
      clip.angle[frame] = target.angle;
      clip.speed[frame] = target.speed;
      if (dynamic) recoverPose(state, target, time - field.endS, recovery, pose);
      reaction.angle[frame] = dynamic ? pose.angle : target.angle;
      reaction.speed[frame] = dynamic ? pose.speed : target.speed;
    }
    if (!dynamic) continue;
    const motor = trackingTorque(state, target, hinge, gravity, gain, damping, 24);
    const moment = gravity * hinge.massMomentKgM + downwardForce(field, time) * palmM;
    stepHinge(state, hinge, motor - moment * Math.sin(state.angle), 1 / ticksPerSecond);
    steps++;
  }
  return { body, times, clip, reaction, steps, enabled, referenceOnly };
}
