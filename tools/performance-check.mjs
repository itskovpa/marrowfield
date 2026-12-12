import assert from 'node:assert/strict';
import { readPerformance } from './performance-reader.mjs';

export function checkPerformance(bytes, times, sample, shot) {
  const decoded = readPerformance(bytes);
  if (decoded.times) assert.deepEqual(decoded.times, Float32Array.from(times));
  let count = 0, peak = 0, sum = 0;
  for (let frame = 0; frame < times.length; frame++) {
    const { positions, ball } = decoded.pose(frame);
    if (shot) {
      assert(Math.hypot(ball[0] - shot.across, ball[1] - shot.up[frame], ball[2] - shot.forward[frame]) < 1e-6);
    } else assert.equal(ball, null);
    const expected = sample(frame).positions;
    assert.equal(positions.length, expected.length);
    for (let offset = 0; offset < positions.length; offset += 3) {
      const delta = (positions[offset] - expected[offset]) ** 2 + (positions[offset + 1] - expected[offset + 1]) ** 2 +
        (positions[offset + 2] - expected[offset + 2]) ** 2;
      sum += delta;
      peak = Math.max(peak, delta);
      count++;
    }
  }
  console.log(`Decoded ${count} vertex samples, RMS ${(1000 * Math.sqrt(sum / count)).toFixed(4)} mm, worst ${(1000 * Math.sqrt(peak)).toFixed(4)} mm`);
  assert(peak < 1e-6, 'Decoded vertex differs by at least 1 mm');
}
