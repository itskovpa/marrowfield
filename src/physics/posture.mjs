export function postureDrive(model) {
  const { position, speed, links, mass, force, free, contacts } = model;
  const vector = () => new Float64Array(position.length);
  const desired = vector(), demand = vector(), rotation = vector(), correction = vector(), torques = vector();
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  function multiply(input, output) {
    for (let row = 0; row < mass.length; row++) {
      let sum = 0;
      for (let col = 0; col < mass.length; col++) sum += mass[row][col] * input[col];
      output[row] = sum;
    }
  }
  function moment(values, pivot, height) {
    let result = height * values[0] + (pivot - position[0]) * values[1];
    for (let index = 2; index < values.length; index++) result += values[index];
    return result;
  }
  function track(target, supports, floor, strength, disabled) {
    for (let index = 0; index < desired.length; index++) {
      const rate = 15;
      desired[index] = rate ** 2 * (target[index] - position[index]) - 2 * rate * speed[index];
    }
    multiply(desired, demand);
    for (let index = 0; index < demand.length; index++) demand[index] -= free[index];
    let rear = null, front = null;
    for (const index of supports) {
      const site = contacts[index];
      if (!rear || site.z < rear.z) rear = site;
      if (!front || site.z > front.z) front = site;
    }
    if (rear && front && demand[1] > 0) {
      const height = position[1] - floor;
      const requested = -moment(demand, 0, height) / demand[1];
      const pivot = clamp(requested, rear.z, front.z);
      if (pivot !== requested) {
        rotation.fill(1);
        rotation[0] = height;
        rotation[1] = pivot - position[0];
        multiply(rotation, correction);
        const change = -moment(demand, pivot, height) / moment(correction, pivot, height);
        for (let index = 0; index < demand.length; index++) demand[index] += change * correction[index];
      }
      const horizontal = demand[0], vertical = demand[1];
      const paired = supports.length === 4 && Math.abs(contacts[0].z - contacts[2].z) < 0.015;
      const mix = (pivot - rear.z) / Math.max(1e-8, front.z - rear.z);
      for (const index of supports) {
        const site = contacts[index];
        const fraction = paired ? 0.5 * (index % 2 ? mix : 1 - mix) : site === rear ? 1 - mix : site === front ? mix : 0;
        for (const axis of site.indices) {
          demand[axis] -= fraction * (site.tangent[axis] * horizontal + site.normal[axis] * vertical);
        }
      }
    }
    for (let index = demand.length - 1; index > 2; index--) {
      const { parent, torque } = links[index - 2];
      const limit = disabled === index ? 0 : strength * torque;
      const applied = clamp(demand[index], -limit, limit);
      torques[index] = applied;
      force[index] += applied;
      force[parent] -= applied;
      demand[parent] += demand[index];
    }
  }
  return { track, torques };
}
