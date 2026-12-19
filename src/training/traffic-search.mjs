import { defaultTraffic } from './right-of-way.mjs';
import { trafficCases, skills, randomStream } from './traffic-scenes.mjs';
import { compareTraffic } from './traffic-score.mjs';

const ranges = {
  margin: [.94, 1.16], headway: [.85, 2.4], lookahead: [1.32, 1.85],
  paceWeight: [0, 1], following: [.3, .9],
};
const format = 'shared-traffic-v2';
export const blockSize = 8;
export const guardCases = skills.map(kind => ({ kind }));

export function initialTraffic(seed) {
  if (seed !== (seed >>> 0)) throw new RangeError('Expected unsigned seed');
  return { format, seed, generation: 0, policy: { ...defaultTraffic, paceWeight: 0, following: .65 } };
}

export function readTraffic(saved) {
  if (saved?.format !== format || saved.seed !== (saved.seed >>> 0) ||
      !Number.isSafeInteger(saved.generation) || saved.generation < 1 ||
      !Number.isFinite(saved.policy?.returnBuffer ?? 0) ||
      saved.policy?.returnBuffer < 0 || saved.policy?.returnBuffer > 1 ||
      !Object.entries(ranges).every(([k, [lo, hi]]) => Number.isFinite(saved.policy?.[k]) &&
        saved.policy[k] >= lo && saved.policy[k] <= hi)) throw new Error('Invalid shared traffic checkpoint');
  return saved;
}

// Every earlier training layout is replayed, including failures. Rebuild
// the exact training sequence from its original seed on resume.
export function generationPlan(saved) {
  const generation = saved.generation + 1;
  const cases = [...guardCases, ...trafficCases(saved.seed, generation * blockSize)];
  const next = randomStream(saved.seed ^ Math.imul(generation, 2654435761));
  // After three generations of approach timing, alternate those updates
  // with fitting the allowance for peers returning from a detour.
  const policies = [saved.policy];
  if (generation >= 4 && generation % 2 === 0) {
    const step = Math.max(.015625, .25 * .5 ** ((generation - 4) / 2));
    const center = generation === 4 ? .5 : saved.policy.returnBuffer ?? 0;
    for (let k = -2; k <= 2; k++) {
      const returnBuffer = center + k * step;
      if (returnBuffer >= 0 && returnBuffer <= 1 && returnBuffer !== (saved.policy.returnBuffer ?? 0)) {
        policies.push({ ...saved.policy, returnBuffer });
      }
    }
    return { generation, cases, policies };
  }
  policies.push({ ...initialTraffic(saved.seed).policy, paceWeight: .25 });
  for (const radius of [1, .6, .3, .15]) {
    const policy = { ...saved.policy };
    for (const [k, [lo, hi]] of Object.entries(ranges)) {
      const t = next() / 2 ** 32;
      const center = saved.policy[k];
      const proposed = radius === 1 ? lo + t * (hi - lo) : center + (2 * t - 1) * radius * (hi - lo);
      policy[k] = Number(Math.min(hi, Math.max(lo, proposed)).toFixed(3));
    }
    policies.push(policy);
  }
  const keys = [...Object.keys(ranges), 'returnBuffer'];
  const unique = policies.filter((p, i) => policies.findIndex(q => keys.every(k => p[k] === q[k])) === i);
  return { generation, cases, policies: unique };
}

export function selectTraffic(cases, rows) {
  const scores = rows.map(row => compareTraffic(cases, rows[0], row));
  let winner = 0;
  if (rows[0].slice(0, guardCases.length).some(r => !r.passed)) throw new Error('Incumbent failed a required skill');
  for (let i = 1; i < scores.length; i++) {
    const candidate = scores[i], best = scores[winner];
    if (!candidate.eligible) continue;
    if (candidate.candidate > best.candidate ||
        (candidate.candidate === best.candidate && candidate.costChange < best.costChange)) winner = i;
  }
  return { winner, scores };
}
