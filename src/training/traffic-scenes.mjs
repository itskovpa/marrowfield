import { junction } from './junction.mjs';
import { exchange } from './exchange.mjs';
import { convoy } from './convoy.mjs';

export const skills = ['crossing', 'running', 'three', 'reopen', 'bypass', 'sealed', 'exchange', 'mixed'];
const kinds = ['walk', 'run', 'walk-run', 'run-walk', 'three-way', 'follow', 'detour', 'temporary'];

export function randomStream(seed) {
  let bits = seed;
  return () => (bits = (Math.imul(bits, 1664525) + 1013904223) >>> 0);
}

// A layout seed has a dedicated high bit for held-out evaluation.
// Generate one balanced block at a time, independently of policy proposals.
export function trafficCases(seed, count, evaluation = false) {
  const next = randomStream(seed);
  return Array.from({ length: count }, (_, i) => ({
    kind: kinds[i % kinds.length], seed: (next() >>> 1) + (evaluation ? 2 ** 31 : 0),
  }));
}

export function trafficScene({ kind, seed, eastShift = 0, gait: approach, setback }) {
  switch (kind) {
    case 'convoy': return convoy(seed, approach, setback);
    case 'crossing': return junction();
    case 'running': return junction({ gait: 'run', east: 4, north: 4 });
    case 'three': return junction({ third: true });
    case 'reopen': return junction({ gate: 'temporary' });
    case 'bypass': return junction({ gate: 'detour', north: 7 });
    case 'sealed': return junction({ gate: 'sealed' });
    case 'exchange': return exchange();
    case 'mixed': return junction({ north: 4, east: 5.25, crossGait: 'run' });
  }
  if (!kinds.includes(kind) || seed !== (seed >>> 0)) throw new RangeError('Invalid traffic case');
  const next = randomStream(seed), unit = () => next() / 2 ** 32;
  const north = 3.5 + 3 * unit(), east = north + 2.4 * (unit() - .5) + eastShift;
  const angle = 1.05 + 1.1 * unit();
  if (kind === 'three-way') return junction({ north, east, third: true, angle: 1.4 + .34 * unit() });
  if (kind === 'temporary' || kind === 'detour') {
    return junction({ gate: kind, north: 6.7 + unit(), east, changeAt: 2 + unit(), reopenAt: 7 + 3 * unit() });
  }
  if (kind === 'follow') {
    const scene = junction({ north, gait: unit() < .5 ? 'run' : 'walk' });
    const lead = scene.routes[0], gap = 1.35 + 1.25 * unit();
    scene.routes[1] = { ...lead, id: 'rear', priority: 1, z: lead.z - gap, distance: lead.distance + gap - 1.5 };
    return scene;
  }
  const [gait, crossGait = gait] = kind.split('-');
  const scene = junction({ north, east, angle, gait, crossGait });
  if (unit() < .5) scene.routes[0].priority = 2;
  return scene;
}
