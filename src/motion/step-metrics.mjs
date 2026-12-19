// Sample the physics clock, independent of display rate and playback speed.
export function stepMetrics() {
  const values = { cadence: 0, contact: 0, speed: 0, flight: 0, knee: 0, length: 0, peakN: 0 };
  let landing, length, previous, steps, left, right, flight, knee, peak;
  function reset() {
    landing = left = right = null;
    length = previous = steps = 0;
    values.cadence = values.contact = values.speed = 0;
    values.length = values.flight = values.knee = flight = knee = 0;
    values.peakN = peak = 0;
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
    if (state.flight) flight += dt;
    if (feet[0].knee != null) knee = Math.max(knee, feet[0].knee, feet[1].knee);
    if (!feet[0].planted && left !== null) values.contact = time - left;
    if (!feet[1].planted && right !== null) values.contact = time - right;
    left = feet[0].planted ? left ?? time : null;
    right = feet[1].planted ? right ?? time : null;
    // Include the first loaded tick in the new step even when the peak
    // falls between rendered frames.
    const load = state.soleLoadN ?? 0;
    if (state.steps === steps) {
      peak = Math.max(peak, load);
      return;
    }
    if (landing !== null && time > landing) {
      values.cadence = 60 / (time - landing);
      values.speed = length / (time - landing);
      values.length = length;
      values.flight = flight;
      values.knee = knee;
      values.peakN = peak;
    }
    length = flight = knee = 0;
    peak = load;
    landing = time;
    steps = state.steps;
  }
  reset();
  return { values, sample, reset };
}
