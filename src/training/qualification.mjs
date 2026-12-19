// Compare paired trips. A cheaper trip elsewhere cannot cancel a lost
// success. Missing starts must agree and never count as completed travel.
export function qualifyRoutes(pairs) {
  let comparable = 0, reference = 0, candidate = 0, absent = 0, costChange = 0;
  const lost = [], gained = [], unsafe = [], mismatched = [];
  for (const { scene, before, after } of pairs) {
    if (before.status === 'no-start' || after.status === 'no-start') {
      if (before.status !== after.status) mismatched.push(scene);
      else absent++;
      continue;
    }
    comparable++;
    if (before.passed) reference++;
    if (after.passed) candidate++;
    if (before.passed && !after.passed) lost.push(scene);
    if (!before.passed && after.passed) gained.push(scene);
    if (before.passed && after.passed) costChange += after.cost - before.cost;
    if (after.status === 'fell' && before.status !== 'fell') unsafe.push(scene);
  }
  const eligible = candidate > 0 && !lost.length && !unsafe.length && !mismatched.length &&
    (candidate > reference || costChange <= 0);
  return { comparable, reference, candidate, absent, lost, gained, unsafe, mismatched, costChange, eligible };
}
