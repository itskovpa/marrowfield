export function disturbanceSequence(parts, disturb, seed, intensity = .75) {
  if (!Number.isInteger(seed) || !(intensity > 0 && intensity <= 1)) throw new RangeError('Invalid sequence');
  let value = seed >>> 0;
  const random = () => ((value = (Math.imul(value, 1664525) + 1013904223) >>> 0) / 4294967296);
  let clock = .48 + random() * .6;
  return dt => {
    if ((clock -= dt) > 0) return;
    const part = parts[Math.floor(random() * parts.length)];
    const angle = random() * Math.PI * 2;
    const type = random() < .6 ? 'move' : 'push';
    const size = intensity * (.55 + .45 * random()) * (type === 'move' ? 1 : 21);
    disturb(part.name, type, size * Math.cos(angle), size * Math.sin(angle));
    clock += .68 + random() * 1.15;
  };
}
