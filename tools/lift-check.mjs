import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { recordLift, recovery } from '../examples/lift.mjs';
import { stepHinge } from '../src/physics/hinge.mjs';
import { downwardForce } from '../src/physics/field.mjs';
import { encodeGlb } from '../src/io/glb.mjs';
import { readBinary } from './performance-reader.mjs';

const radians = Math.PI / 180;
const close = (actual, expected, tolerance = 1e-6) => assert(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);

function oscillator(rate) {
  const hinge = { inertiaKgM2: 0.19, minRad: -Math.PI, maxRad: Math.PI };
  const initial = 100 * radians, state = { angle: initial, speed: 0 };
  const omega = 4 * Math.PI, decay = 0.1 * omega, damped = Math.sqrt(omega ** 2 - decay ** 2);
  let peakDeg = 0, peakRadS = 0;
  for (let tick = 1; tick <= 2 * rate; tick++) {
    const torque = -hinge.inertiaKgM2 * (omega ** 2 * state.angle + 2 * decay * state.speed);
    stepHinge(state, hinge, torque, 1 / rate);
    if (tick % (rate / 60)) continue;
    const time = tick / rate, envelope = initial * Math.exp(-decay * time);
    const sine = Math.sin(damped * time);
    const angle = envelope * (Math.cos(damped * time) + decay * sine / damped);
    const speed = -envelope * omega ** 2 * sine / damped;
    peakDeg = Math.max(peakDeg, Math.abs(state.angle - angle) / radians);
    peakRadS = Math.max(peakRadS, Math.abs(state.speed - speed));
  }
  return { peakDeg, peakRadS };
}

let previous = oscillator(120);
for (const rate of [240, 480, 960]) {
  const errors = oscillator(rate);
  assert(errors.peakDeg < previous.peakDeg * 0.55 && errors.peakRadS < previous.peakRadS * 0.55);
  previous = errors;
}
assert(previous.peakDeg < 0.65 && previous.peakRadS < 0.054);

const recipe = JSON.parse(await readFile(new URL('../examples/lift.json', import.meta.url), 'utf8'));
const base = recordLift(recipe), fine = recordLift(recipe, 480);
const { field } = recipe;
assert.equal(base.steps, 564);
assert.equal(downwardForce(field, field.startS), field.downN);
assert.equal(downwardForce(field, field.endS), 0);
for (const actor of [{ ...recipe.actor, id: 'observer' }, { ...recipe.actor, positionM: [0, 0, field.radiusM + 0.001] }]) {
  const idle = recordLift({ ...recipe, actor });
  assert.equal(idle.steps, 0);
  assert.deepEqual(idle.reaction, base.clip);
}
for (const [frame, angle] of base.reaction.angle.entries()) {
  const time = frame / 60;
  assert(angle >= base.body.hinge.minRad && angle <= base.body.hinge.maxRad);
  close(angle, fine.reaction.angle[frame], 0.5 * radians);
  if (time > field.startS && time < field.endS + recovery) continue;
  for (const key of ['angle', 'speed']) assert.equal(base.reaction[key][frame], base.clip[key][frame]);
}
assert(base.reaction.angle[180] < base.clip.angle[180] - 30 * radians);

const times = Float32Array.of(0, 0.25, 1.75, 2);
const part = { name: 'Test hinge', positions: Float32Array.of(0, 0, 0, 0, 1, 0, 0, 0, 1),
  normals: Float32Array.of(1, 0, 0, 1, 0, 0, 1, 0, 0), indices: Uint16Array.of(0, 1, 2) };
const track = { angle: times.map(time => 0.6 * time), speed: times.map(() => 0.6) };
const baked = encodeGlb([part], times, [{ name: 'Turn', part: part.name, track, axis: [-1, 0, 0] }]);
const { document, data } = readBinary(baked);
const { channels, samplers } = document.animations[0];
assert.deepEqual(channels[0].target, { node: 0, path: 'rotation' });
const sampler = samplers[channels[0].sampler];
assert.equal(sampler.interpolation, 'CUBICSPLINE');
assert.deepEqual(data(sampler.input), times);
const values = data(sampler.output);
assert.equal(values.length, times.length * 12);
for (const [index, time] of times.entries()) {
  const offset = index * 12, half = -0.3 * time;
  close(values[offset + 4], Math.sin(half));
  close(values[offset + 7], Math.cos(half));
  for (const tangent of [offset, offset + 8]) {
    close(values[tangent], -0.3 * Math.cos(half));
    close(values[tangent + 3], 0.3 * Math.sin(half));
  }
  if (!index) continue;
  const duration = time - times[index - 1];
  const interpolate = axis => (27 * values[offset - 8 + axis] + 5 * values[offset + 4 + axis]) / 32 +
    duration * (9 * values[offset - 4 + axis] - 3 * values[offset + axis]) / 64;
  close(2 * Math.atan2(interpolate(0), interpolate(3)), -0.6 * (time - 0.75 * duration), 0.0001);
}
console.log('Oscillator convergence, field scope, lift handoffs, angular bounds and unequal cubic rotation intervals passed');
