const limbs = ['reach', 'bend', 'wrist', 'hip', 'knee', 'ankle'];
const keys = new Set(['lean', 'nod', ...['left', 'right'].flatMap(side => limbs.map(key => `${side}:${key}`))]);

export function bakeAction(chains, rateHz, events = []) {
  const frames = chains[0].angle.length;
  const tracks = [], samples = [];
  for (const { side, key, angle, speed } of chains) {
    if (angle.length !== frames || speed.length !== frames) throw new RangeError('Mismatched action tracks');
    if (angle.every(value => value === 0) && speed.every(value => value === 0)) continue;
    tracks.push(side ? `${side}:${key}` : key);
    for (let frame = 0; frame < frames; frame++) samples.push(angle[frame], speed[frame]);
  }
  return { version: 1, frames, rateHz, tracks, events, samples: Float32Array.from(samples) };
}

export function createReplay({ version, frames, rateHz, tracks, events, samples }) {
  if (version !== 1 || !Number.isSafeInteger(frames) || frames < 2 || !Number.isFinite(rateHz) || rateHz <= 0 ||
      !Array.isArray(tracks) || tracks.some(key => !keys.has(key)) || new Set(tracks).size !== tracks.length ||
      !(samples instanceof Float32Array) || samples.length !== frames * tracks.length * 2 || !samples.every(Number.isFinite)) {
    throw new RangeError('Invalid pitch action');
  }
  const duration = (frames - 1) / rateHz;
  if (!Array.isArray(events) || !events.every(({ name, time }) => typeof name === 'string' && name &&
      Number.isFinite(time) && time >= 0 && time <= duration)) throw new RangeError('Invalid action event');
  const pose = { reduced: true, left: {}, right: {} }, speed = { left: {}, right: {} };
  const bindings = tracks.map((track, index) => {
    const [scope, key] = track.split(':');
    return { position: key ? pose[scope] : pose, velocity: key ? speed[scope] : speed, key: key ?? scope, offset: index * frames * 2 };
  });
  function sample(time) {
    if (!Number.isFinite(time)) throw new RangeError('Expected finite playback time');
    const phase = Math.max(0, Math.min(time * rateHz, frames - 1));
    const index = Math.min(Math.floor(phase), frames - 2), fraction = phase - index;
    for (const { position, velocity, key, offset } of bindings) {
      const base = offset + index * 2;
      const start = samples[base], delta = samples[base + 2] - start;
      const initial = samples[base + 1] / rateHz, final = samples[base + 3] / rateHz;
      const quadratic = 3 * delta - 2 * initial - final, cubic = final + initial - 2 * delta;
      position[key] = start + fraction * (initial + fraction * (quadratic + fraction * cubic));
      velocity[key] = rateHz * (initial + fraction * (2 * quadratic + fraction * 3 * cubic));
    }
    return pose;
  }
  return { duration, events, sample, speed };
}
