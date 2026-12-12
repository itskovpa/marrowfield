import { measureRoute } from './route.mjs';
import { stepTension } from './muscle.mjs';

export function recruit(units, count) {
  const capacity = new Float64Array(count * 2), residual = new Float64Array(count);
  return (angles, request, drive, dt, torque) => {
    capacity.fill(0);
    torque.fill(0);
    for (const unit of units) {
      measureRoute(unit.path, angles);
      unit.command = 0;
      const { arms } = unit.path;
      for (let axis = 0; axis < arms.length; axis++) {
        capacity[2 * axis + Number(arms[axis] < 0)] += unit.maxN * Math.abs(arms[axis]);
      }
    }
    residual.set(request);
    for (let pass = 0; pass < 4; pass++) {
      for (let axis = 0; axis < count; axis++) {
        const negative = residual[axis] < 0;
        const available = capacity[2 * axis + Number(negative)];
        if (available < 1e-8) continue;
        const increment = Math.abs(residual[axis]) / available;
        for (const unit of units) {
          const { arms } = unit.path;
          if (!arms[axis] || (arms[axis] < 0) !== negative) continue;
          const change = Math.min(1 - unit.command, increment);
          unit.command += change;
          for (let joint = 0; joint < arms.length; joint++) residual[joint] -= change * unit.maxN * arms[joint];
        }
      }
    }
    for (const unit of units) {
      const tension = stepTension(unit, drive * unit.command, dt);
      const { arms } = unit.path;
      for (let axis = 0; axis < arms.length; axis++) torque[axis] += tension * arms[axis];
    }
  };
}
