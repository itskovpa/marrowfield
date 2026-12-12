import { releaseControls } from '../examples/passive.mjs';
import { radians } from '../examples/pose.mjs';
import { fiberTorque } from '../src/physics/fiber.mjs';
import { fiberColors } from '../src/render/fibers.mjs';
import { slider } from './controls.mjs';

export function releasePanel(element, change) {
  const setters = releaseControls.map(([id, label, unit, step, min, max]) => {
    const set = slider(element('material'), id, label, unit, step, value => change(id, value));
    return settings => set(settings[id], min, max);
  });
  const forces = [element('front-force'), element('back-force')];
  forces.forEach((output, index) => { output.parentElement.style.color = fiberColors[index]; });
  let previous, limit;
  const horizontal = degrees => 36 + degrees * 189 / 145;
  const vertical = torque => 49 - torque * 40 / limit;
  return ({ release, recipe }) => {
    element('release').hidden = !release;
    if (!release) return;
    const { frame } = recipe.workbench;
    const { angle, speed, fibers } = release;
    if (previous !== release) {
      previous = release;
      for (const set of setters) set(recipe.workbench.release);
      const curve = Array.from({ length: 146 }, (_, degrees) => fiberTorque(fibers, degrees * radians, 0));
      limit = Math.ceil(Math.max(...curve.map(Math.abs)) * 10) / 10 || 1;
      element('upper').textContent = `+${limit}`;
      element('lower').textContent = `−${limit}`;
      element('profile').setAttribute('points', curve.map((value, degrees) =>
        `${horizontal(degrees).toFixed(2)},${vertical(value).toFixed(2)}`).join(' '));
    }
    const degrees = angle[frame] / radians;
    const torque = fiberTorque(fibers, angle[frame], 0);
    element('flexion').textContent = `${degrees.toFixed(1)}°`;
    element('torque').textContent = `${torque.toFixed(3)} N·m`;
    element('cursor').setAttribute('cx', horizontal(degrees));
    element('cursor').setAttribute('cy', vertical(torque));
    fiberTorque(fibers, angle[frame], speed[frame]);
    forces.forEach((output, index) => { output.textContent = `${fibers[index].tensionN.toFixed(1)} N`; });
  };
}
