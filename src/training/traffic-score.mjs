import { sharedTrial } from './shared.mjs';

// Each result belongs to one complete physics run. Keep arrival ticks
// distinct from the final tick, when everyone has reached quiet stance.
export function trafficEpisode(body, scene, kind, policy, hz, decide) {
  if (!scene) return { hz, status: 'no-start', passed: false };
  const seconds = kind === 'sealed' ? 15 : 30;
  const trial = sharedTrial(body, scene, scene.routes, { hz, seconds, traffic: policy, decide });
  const result = trial.advance(seconds * hz);
  const runners = trial.actors.map(a => ({
    id: a.id, arrival: a.arrival, error: Math.hypot(a.result.remaining, a.result.across),
    actions: a.actions.map(event => event.type),
  }));
  const { status, separation, tick, failure } = result;
  const events = trial.events;
  const order = events.filter(e => e.type === 'yield').map(e => [e.id, e.peer]);
  const touches = trial.touches?.map(t => [t.id, t.link]);
  const safe = separation >= .9 * body.scale;
  let passed = safe && status === 'stopped' && runners.every(a => a.arrival && a.error <= .08);
  const north = runners.find(r => r.id === 'north');
  if (kind === 'sealed') {
    passed = safe && status === 'timeout' && failure.id === 'north' && north.actions.includes('wait') &&
      !trial.actors[0].state.travel && !!runners[1].arrival;
  } else if (kind === 'reopen') {
    passed &&= north.actions.includes('wait') && north.actions.includes('resume');
  } else if (kind === 'bypass') {
    passed &&= north.actions.includes('bypass') && order.length === 1;
  } else if (kind === 'exchange') {
    passed &&= touches.length === 2 && touches[0][0] === 'out' && touches[1][0] === 'back' &&
      touches.every(([, link]) => link === 'left:foot') && trial.field.prop.velocity[2] < -1;
  } else if (['crossing', 'running', 'three'].includes(kind)) {
    passed &&= order.length === runners.length - 1 && trial.actors.slice(1).every(a =>
      a.actions.length === 2 && a.actions[0].type === 'wait' && a.actions[0].progress > .1 &&
      a.actions[1].type === 'resume');
  }
  const elapsed = runners.reduce((sum, a) => sum + (a.arrival ?? tick) / hz, 0);
  return { hz, status, tick, failure, passed, separation, events, order, runners, touches, elapsed };
}

export function pairedScore(results) {
  const [a, b] = results;
  if (results.length !== 2 || a.hz !== 240 || b.hz !== 480) throw new RangeError('Expected paired rates');
  const absent = results.some(r => r.status === 'no-start');
  const passed = results.every(r => r.passed);
  const changed = !absent && JSON.stringify(a.order) !== JSON.stringify(b.order);
  // Optimize time spent by all actors. Repeated stops and sensitivity
  // to the physics rate both cost time in this objective.
  const cost = passed ? Math.max(a.elapsed, b.elapsed) + .4 * Math.max(a.order.length, b.order.length) +
    Math.abs(a.elapsed - b.elapsed) + (changed ? 2 : 0) : 0;
  return { results, absent, passed, changed, cost };
}

export function compareTraffic(cases, before, after) {
  if (!cases.length || before.length !== cases.length || after.length !== cases.length) {
    throw new RangeError('Expected complete traffic comparison');
  }
  const lost = [], gained = [], unsafe = [], mismatched = [];
  let reference = 0, candidate = 0, absent = 0, costChange = 0, flipsBefore = 0, flipsAfter = 0;
  for (let i = 0; i < cases.length; i++) {
    const scene = cases[i], a = before[i], b = after[i];
    if (a.absent || b.absent) {
      if (![...a.results, ...b.results].every(r => r.status === 'no-start')) mismatched.push(scene);
      else absent++;
      continue;
    }
    if ([...a.results, ...b.results].some(r => r.start !== a.results[0].start)) {
      mismatched.push(scene);
      continue;
    }
    reference += Number(a.passed);
    candidate += Number(b.passed);
    if (!a.passed && b.passed) gained.push(scene);
    if (a.results.some((r, j) => r.passed && !b.results[j].passed)) lost.push(scene);
    if (b.results.some((r, j) => (['overlap', 'fell', 'blocked', 'uneven', 'invalid', 'prop overlap'].includes(r.status) &&
        r.status !== a.results[j].status) || r.status === 'invalid' || !Number.isFinite(r.separation))) unsafe.push(scene);
    if (a.passed && b.passed) {
      costChange += b.cost - a.cost;
      flipsBefore += Number(a.changed);
      flipsAfter += Number(b.changed);
    }
  }
  const safe = !lost.length && !unsafe.length && !mismatched.length;
  const eligible = safe && candidate > 0 && flipsAfter <= flipsBefore && (gained.length > 0 || costChange <= 0);
  return { reference, candidate, absent, lost, gained, unsafe, mismatched, costChange, flipsBefore, flipsAfter, safe, eligible };
}
