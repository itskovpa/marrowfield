# Sharing a junction

Run `node tools/shared.mjs` for two and three muscle-driven travelers. Add `--sweep` for 128 more trials across three crossing angles, walking and running, and two physics rates. The fixture runs in Node without rendering, a game engine or a map.

```js
import { junction } from './src/training/junction.mjs';
import { sharedTrial } from './src/training/shared.mjs';

const scene = junction({ third: true });
const trial = sharedTrial(body, scene, scene.routes, { hz: 240 });
while (trial.result.status === 'moving') trial.advance(8);
console.log(trial.result, trial.events);
```

Pass a body from `buildBody`. Each route has a unique string `id`, a priority (lower goes first, ties by ID), starting center `x, z`, floor height `y`, yaw in radians from +Z toward +X, travel distance in metres and a gait. All actors share one level. The [fixture](../src/training/junction.mjs) can close the north approach temporarily (`gate: 'temporary'`), indefinitely (`'sealed'`) or leave space to pass (`north: 7, gate: 'detour'`).

## One clock

1. The host updates its obstacle queries at 30 Hz. At 10 Hz the [trial](../src/training/shared.mjs) freezes the same measured positions, velocities, route headings, remaining distances and previous holds for every participant. Every observation carries its integer tick.
2. The [traffic policy](../src/training/right-of-way.mjs) predicts intersection arrival from the current centers. An occupied crossing overrides priority. An upstream walker blocked by a gate releases the crossing. An existing yield persists through small speed fluctuations. A custom `decide(self, peers, traffic)` may return one peer ID to wait for or `null` to proceed.
3. All navigators issue commands before any body advances. A hold requests a stop through future steps. The next route starts at the measured position. Each body keeps recruiting muscles and solving contacts after reaching its destination.
4. After physics, check swept horizontal center separation, individual spherical probes at the tick boundary, support under loaded feet, obstruction and balance. The first failure ends the episode with the same tick for everyone. A successful finish requires every actor quiet and within 8 cm of its goal. The default limit is 30 s.

At a fixed solver rate, reversing the input order and varying batch sizes must reproduce events, actions, results and final generalized poses and velocities exactly. At different rates compare physical outcomes. A braking or release decision can shift by a 100 ms observation period.

## Evidence and limits

In the default three-person test the eastbound walker begins braking about 2.91 m into the approach, settles near 3.82 m and resumes at 9.5 s. All three arrive in about 20.4 s, with at least 1.03 m between centers. Disabling observation in the two-person crossing yields an overlap. A permanent closure times out. Removing one traveler's friction produces a fall with no forward center travel.

The 128 extra trials use equal approach lengths from 3 to 6.75 m at 90°, plus alternate distances at 1 and 2.1 radians. The smallest measured center gaps were 1.17 m or more for walking and 1.66 m or more for running. These figures apply to the example body and tested layouts.

The controller uses fixed route headings and planned lateral detours. It cannot negotiate arbitrary head-on conflicts. Body overlap is a failed trial. There is no impulse exchange between people or collision response against the gate. The probes sample the articulated model and do not certify clearance of the rendered skin.
