export function ease(phase) {
  return phase ** 3 * (10 + phase * (6 * phase - 15));
}

export function easeRate(phase) {
  return 30 * phase ** 2 * (1 - phase) ** 2;
}

export function sampleClip(keys, time, target) {
  let index = 1;
  while (index < keys.length - 1 && time > keys[index][0]) index++;
  const start = keys[index - 1];
  const end = keys[index];
  const span = end[0] - start[0];
  const phase = Math.max(0, Math.min(1, (time - start[0]) / span));
  const delta = end[1] - start[1];
  target.angle = start[1] + delta * ease(phase);
  target.speed = delta * easeRate(phase) / span;
  target.acceleration = delta * 60 * phase * (1 - phase) * (1 - 2 * phase) / (span * span);
}

export function recoverPose(state, target, elapsed, duration, output) {
  const phase = Math.max(0, Math.min(1, elapsed / duration));
  const weight = 1 - ease(phase);
  output.angle = target.angle + weight * (state.angle - target.angle);
  output.speed = target.speed + weight * (state.speed - target.speed) -
    easeRate(phase) * (state.angle - target.angle) / duration;
}
