function fingerprint({ positions, indices }) {
  let hash = 2166136261;
  for (const array of [positions, indices]) {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    for (const byte of bytes) hash = Math.imul(hash ^ byte, 16777619);
  }
  return hash >>> 0;
}

export function bakeDeformation(mesh, tissue, frames, rateHz, interval = 2, thresholdM = 0.00025) {
  if (!Number.isInteger(interval) || interval < 1 || (frames - 1) % interval || frames < 2 ||
      !Number.isFinite(rateHz) || rateHz <= 0 || !Number.isFinite(thresholdM) || thresholdM < 0) {
    throw new RangeError('Invalid deformation sampling');
  }
  const count = (frames - 1) / interval + 1;
  const peak = new Float32Array(mesh.positions.length);
  for (let frame = 0; frame < frames; frame += interval) {
    const offsets = tissue.solve(frame);
    for (const vertex of tissue.sites) {
      for (let index = vertex * 3; index < vertex * 3 + 3; index++) peak[index] = Math.max(peak[index], Math.abs(offsets[index]));
    }
  }
  const channels = [];
  let maximum = 0;
  for (const [index, value] of peak.entries()) {
    if (value > thresholdM) channels.push(index);
    maximum = Math.max(maximum, value);
  }
  const unitM = maximum / 127 || 1;
  const values = new Int8Array(count * channels.length);
  for (let sample = 0; sample < count; sample++) {
    const offsets = tissue.solve(sample * interval);
    for (let index = 0; index < channels.length; index++) {
      values[sample * channels.length + index] = Math.round(offsets[channels[index]] / unitM);
    }
  }
  return { version: 1, shape: fingerprint(mesh), count, rateHz: rateHz / interval, unitM, channels, values };
}

export function deformationPlayer(mesh, { version, shape, count, rateHz, unitM, channels, values }) {
  if (version !== 1 || shape !== fingerprint(mesh) || !Number.isSafeInteger(count) || count < 2 ||
      !Number.isFinite(rateHz) || rateHz <= 0 || !Number.isFinite(unitM) || unitM <= 0 ||
      !Array.isArray(channels) || channels.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.positions.length) ||
      !(values instanceof Int8Array) || values.length !== channels.length * count) throw new RangeError('Incompatible deformation cache');
  const shift = new Float32Array(mesh.positions.length);
  return time => {
    if (!Number.isFinite(time)) throw new RangeError('Expected finite playback time');
    const phase = Math.max(0, Math.min(time * rateHz, count - 1));
    const sample = Math.min(Math.floor(phase), count - 2), fraction = phase - sample;
    const first = sample * channels.length, second = first + channels.length;
    for (let index = 0; index < channels.length; index++) {
      const start = values[first + index];
      shift[channels[index]] = unitM * (start + fraction * (values[second + index] - start));
    }
    return shift;
  };
}
