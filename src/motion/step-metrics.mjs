// Sample the physics clock, independent of display rate and playback speed.
export function stepMetrics() {
  const values = { cadence: 0, contact: 0, speed: 0 };
  let landing, length, previous, steps, left, right;
  function reset() {
    landing = left = right = null;
    length = previous = steps = 0;
    values.cadence = values.contact = values.speed = 0;
  }
  function sample(state) {
    const { time, feet, mass, dt } = state;
    if (time <= previous || state.fallen || state.actionFrames || state.mode === 'Standing') {
      reset();
      steps = state.steps;
      return;
    }
    previous = time;
    length += Math.hypot(mass.vx, mass.vz) * dt;
    if (!feet[0].planted && left !== null) values.contact = time - left;
    if (!feet[1].planted && right !== null) values.contact = time - right;
    left = feet[0].planted ? left ?? time : null;
    right = feet[1].planted ? right ?? time : null;
    if (state.steps === steps) return;
    if (landing !== null && time > landing) {
      values.cadence = 60 / (time - landing);
      values.speed = length / (time - landing);
    }
    length = 0;
    landing = time;
    steps = state.steps;
  }
  reset();
  return { values, sample, reset };
}
