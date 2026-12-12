export function createLane(seed, edits = {}) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 65535) throw new RangeError('Expected a 16-bit lane seed');
  const step = 0.25;
  const offsets = new Map();
  for (const [key, value] of Object.entries(edits)) {
    const index = Number(key);
    if (!Number.isInteger(index) || String(index) !== key || index < 4 || index > 48 ||
        !Number.isFinite(value) || Math.abs(value) > 0.02) throw new RangeError('Invalid lane edit');
    offsets.set(index, value);
  }
  function height(index) {
    if (index <= 3) return 0;
    const distance = (index - 3) * step;
    const phase = seed * 2.39996323;
    return 0.032 * (Math.sin(phase + 2.05 * distance) - Math.sin(phase)) +
      0.011 * Math.sin(distance * (4 + seed % 7 / 4)) + (offsets.get(index) ?? 0);
  }
  function sample(forward, result) {
    const index = Math.floor(forward / step), start = height(index), end = height(index + 1);
    result.slope = (end - start) / step;
    result.height = start + (forward - step * index) * result.slope;
    return result;
  }
  function chunk(first, count) {
    return Array.from({ length: count + 1 }, (_, offset) => {
      const index = first + offset;
      return { forward: index * step, height: height(index) };
    });
  }
  return { seed, step, height, sample, chunk };
}
