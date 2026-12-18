import { soleSupport } from './support.mjs';
import { angularVelocity } from './segments.mjs';

export const bounded = (value, low, high) => Math.min(high, Math.max(low, value));

export function centroid(body) {
  const scale = body.scale, kg = 72.2 * scale ** 3;
  const tiltInertia = 14 * scale ** 5, yawInertia = 2.8 * scale ** 5;
  const support = soleSupport(body), height = 0.966 * scale;
  const mass = {};
  function reset() {
    Object.assign(mass, { x: 0, y: height, z: 0.032 * scale, vx: 0, vy: 0, vz: 0,
      pitch: 0, roll: 0, yaw: 0, wx: 0, wy: 0, wz: 0 });
  }
  reset();

  function push(acrossNs, forwardNs, above = 0.27 * scale, offsetX = 0, offsetZ = 0, inertia) {
    mass.vx += acrossNs / kg;
    mass.vz += forwardNs / kg;
    const x = forwardNs * above, y = offsetZ * acrossNs - offsetX * forwardNs, z = -acrossNs * above;
    const dw = inertia ? angularVelocity(inertia, x, y, z) : [x / tiltInertia, y / yawInertia, z / tiltInertia];
    mass.wx += dw[0];
    mass.wy += dw[1];
    mass.wz += dw[2];
  }

  function advance(dt, gravity, friction, command, balance) {
    const { points, pressure } = support;
    const { x, y, z, pitch, roll, yaw, wx, wy, wz } = mass;
    const normal = command && points.length ?
      kg * bounded(gravity + 240 * (command.height - y) - 25 * mass.vy, 0, 2 * gravity) : 0;
    let forceX = 0, forceZ = 0, torqueX = 0, torqueY = 0, torqueZ = 0;
    if (normal > 0) {
      const response = balance?.solve(normal, 92, tiltInertia, tiltInertia);
      const pitchDemand = response?.pitch ?? -tiltInertia * (92 * pitch + 18 * wx);
      const rollDemand = response?.roll ?? -tiltInertia * (92 * roll + 18 * wz);
      support.distribute(command.x + rollDemand / normal, command.z - pitchDemand / normal);
      const desiredX = ((x - pressure.x) * normal + rollDemand) / y;
      const desiredZ = ((z - pressure.z) * normal - pitchDemand) / y;
      const yawDemand = yawInertia * (85 * (command.yaw - yaw) - 16 * wy)
        - (pressure.z - z) * desiredX + (pressure.x - x) * desiredZ;
      let spread = 0;
      for (const point of points) {
        spread += point.weight * ((point.x - pressure.x) ** 2 + (point.z - pressure.z) ** 2);
      }
      const couple = yawDemand / Math.max(0.001 * scale ** 2, spread);
      for (const point of points) {
        const lateral = desiredX + couple * (point.z - pressure.z);
        const forward = desiredZ - couple * (point.x - pressure.x);
        const gain = Math.min(1, friction * normal / Math.max(1e-10, Math.hypot(lateral, forward)));
        point.normal = normal * point.weight;
        point.fx = point.weight * gain * lateral;
        point.fz = point.weight * gain * forward;
        forceX += point.fx;
        forceZ += point.fz;
        torqueX -= y * point.fz + (point.z - z) * point.normal;
        torqueY += (point.z - z) * point.fx - (point.x - x) * point.fz;
        torqueZ += y * point.fx + (point.x - x) * point.normal;
      }
    }
    mass.vx += dt * forceX / kg;
    mass.vy += dt * (normal / kg - gravity);
    mass.vz += dt * forceZ / kg;
    mass.wx += dt * torqueX / tiltInertia;
    mass.wy += dt * torqueY / yawInertia;
    mass.wz += dt * torqueZ / tiltInertia;
    mass.x += dt * mass.vx;
    mass.y += dt * mass.vy;
    mass.z += dt * mass.vz;
    mass.pitch += dt * mass.wx;
    mass.yaw += dt * mass.wy;
    mass.roll += dt * mass.wz;
  }
  return { kg, height, tiltInertia, yawInertia, support, mass, reset, push, advance };
}
