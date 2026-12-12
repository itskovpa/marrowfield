import { advanceHinge } from '../src/physics/hinge.mjs';
import { fiberTorque } from '../src/physics/fiber.mjs';
import { recruit } from '../src/physics/recruit.mjs';
import { ease, easeRate } from '../src/motion/clip.mjs';

const keys = [[0, 0, 0, 0], [0.55, 0, 0, 0], [1.65, 12, 39, 6], [2, 12, 39, 6],
  [2.55, 30, 7, 4], [3, 30, 7, 4], [4.1, 16, 29, 3], [5.4, 0, 0, 0]];

function command(time, target, velocity) {
  let index = 1;
  while (index < keys.length - 1 && time > keys[index][0]) index++;
  const start = keys[index - 1], end = keys[index];
  const duration = end[0] - start[0], phase = Math.min(1, (time - start[0]) / duration);
  const blend = ease(phase), slope = easeRate(phase) / duration;
  for (let axis = 0; axis < 3; axis++) {
    const change = end[axis + 1] - start[axis + 1];
    target[axis] = (start[axis + 1] + blend * change) * Math.PI / 180;
    velocity[axis] = slope * change * Math.PI / 180;
  }
}

export function recordLeg(chains, frames, rate, drive, active, interact) {
  const states = chains.map(() => ({ angle: 0, speed: 0 }));
  const units = chains.flatMap(chain => chain.muscles);
  const solve = recruit(units, 3);
  const track = () => new Float64Array(frames);
  for (const chain of chains) Object.assign(chain, { angle: track(), speed: track(), passive: track(), torque: track() });
  for (const unit of units) {
    Object.assign(unit, { activity: track(), force: track(), length: track(), lengthM: unit.restM, activation: 0, tensionN: 0 });
    if (!active) unit.length.fill(unit.restM);
  }
  if (!active) return;
  const vector = () => new Float64Array(3);
  const angles = vector(), target = vector(), velocity = vector(), request = vector(), torque = vector(), passive = vector();
  const dt = 1 / rate, substeps = rate / 60;
  for (let tick = 0; tick <= (frames - 1) * substeps; tick++) {
    const frame = tick / substeps;
    command(tick * dt, target, velocity);
    for (let axis = 0; axis < 3; axis++) {
      const { angle, speed } = states[axis];
      const { hinge, fibers } = chains[axis];
      angles[axis] = angle;
      passive[axis] = fiberTorque(fibers, angle, speed);
      const gain = axis === 2 ? 2000 : 430, damping = axis === 2 ? 58 : 32;
      request[axis] = hinge.inertiaKgM2 * (gain * (target[axis] - angle) + damping * (velocity[axis] - speed));
    }
    solve(angles, request, drive, dt, torque);
    if (Number.isInteger(frame)) {
      for (let axis = 0; axis < 3; axis++) {
        const chain = chains[axis];
        chain.angle[frame] = states[axis].angle;
        chain.speed[frame] = states[axis].speed;
        chain.passive[frame] = passive[axis];
        chain.torque[frame] = torque[axis];
      }
      for (const unit of units) {
        unit.length[frame] = unit.lengthM;
        unit.force[frame] = unit.tensionN;
        unit.activity[frame] = unit.activation;
      }
    }
    for (let axis = 0; axis < 3; axis++) {
      const { hinge } = chains[axis];
      const drag = 6 * hinge.inertiaKgM2 * states[axis].speed;
      states[axis].speed += dt * (torque[axis] + passive[axis] - drag) / hinge.inertiaKgM2;
    }
    if (interact) interact(states, tick, dt);
    for (let axis = 0; axis < 3; axis++) advanceHinge(states[axis], chains[axis].hinge, dt);
  }
}
