# Sharing a junction

See [traffic training](traffic-training.md) for seeded policy search, resuming a checkpoint and independent evaluation at two solver rates.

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

## Offline 3D lab

Build with `node tools/workbench.mjs` and open `out/junction.html` directly in a modern browser. This file includes the body recipe, simulation and software renderer. No server, host map or checkpoint is required.

Run `node tools/junction-check.mjs` after the build for an optional browser check. It uses [the clip renderer's Playwright and Chrome setup](shorts.md#reproduce-locally) without FFmpeg. It verifies a mean absolute change below 0.01 per 8-bit channel after a backward and forward step, event seeking, camera changes, the blind failure, a ball exchange and viewport bounds after scrolling down to the last event.

| Action | Key or control |
| --- | --- |
| Walk or run across the junction, add a third walker, mix speeds | **1** through **4** |
| Temporary gate, detour, two tests of a shared lane, ball exchange | **5** through **9** |
| Permanent closure or three evaluation replays | Trial menu |
| Toggle peer observation and restart the same trial | **B** |
| Pause, play or replay the recorded poses | **P** |
| Step backward or forward by one saved pose | **J** or **N** |
| Finish solving, then inspect the closest approach | **F**, then **C** |
| Seek within the solved portion | Drag the time slider or select a logged event |
| Switch overview and tracking, rotate the camera | **V**, drag the scene |
| Discard the recording and solve again | **0** |

Switching solver rate or rule starts a fresh trial. Playback speed changes only the display clock. Each colored ring follows a measured horizontal center of mass. Solid trails show recent center paths, dashed lines show nominal routes and short crossbars mark goals. Read the closest distance between centers separately from the visible gap between skins. An overlap stops the run, including when a swept center distance drops below 0.70 m. A finish below the 0.90 m evaluation target gets a warning. A timeout is never labeled an arrival.

The [recorder](../src/training/shared-replay.mjs) advances a shared trial in blocks of eight or sixteen physics steps at 240 or 480 Hz. Each sample stores all rigid transforms in world placement, actor speeds, holds, arrival ticks, active barriers and ball position, orientation and velocity. The last sample includes the exact terminal tick, even between display frames. **C** selects the first sample reporting the running minimum so far. The physical minimum can occur up to one sample earlier. Events use their physics timestamps and seek to the first saved pose that includes them. Run `node tools/shared-replay.mjs` to compare against independently stepped bodies, contacts, gates and terminal failures.

### Compare a saved rule

Finish **4**, switch physics rates and finish again. The last result on that route stays in the inspector for comparison, including the first actor to yield. Use **Load local checkpoint** with `out/training/traffic-v2-7321/generation-4.json` after [training](traffic-training.md). The optional rule stays in memory. Selecting Default restores the original behavior.

The evaluation replays reconstruct three published test cases from their layout seeds. Detour A shows an overlap that the checkpoint avoids. In B it reduces the minimum gap from about 1.18 m to 0.83 m. In C both rules reach the overlap limit. Keep these examples out of training and use new cases for independent evaluation.

### Reserve a detour

Select **Detour C**, press **F** and check the event list. Select **Reserve detours** and press **F** again. The earlier rule requests braking at 7.1 s and both walkers briefly yield to one another. The optional rule requests braking at 5.5 s. The closest centers in the two runs are about 0.70 m and 1.45 m respectively. The earlier run stops at the overlap check.

The new rule uses an explicit signal from the navigator. Each actor reports the signed lateral target of its committed detour, zero during a planned return, or `null` for ordinary travel. The [traffic controller](../src/training/right-of-way.mjs) projects the current, target and original lane positions onto both routes. A lower-priority walker compares the peer's earliest entry with the time needed to clear the far edge. The hold can begin before the other walker has moved aside. A stationary upstream peer releases the crossing. The body still has to brake and balance.

Use `sharedTrial(body, scene, scene.routes, { traffic: guardedTraffic })` with `guardedTraffic` from the traffic controller to run it headlessly. This is a separate geometric rule. The original controller and learned checkpoint remain available for comparison. Actors need to share their intent for this to work. A pedestrian observed only through a host position supplies no planned detour.

Run `node tools/detour-guard.mjs` for the three regression cases. Add `71529 --sweep` for the eight fixed skills and 48 separate detours at both rates. The default qualified on 22 of 48 detours and the optional rule qualified on all 48. The smallest measured gap with the new rule was 1.117 m. Across the 44 runs where both rules qualified, average completion time rose by 0.24 s. These results cover the seeded right-angle layouts, with no assurance for arbitrary crossing angles.

## One clock

1. The host updates its obstacle queries at 30 Hz. At 10 Hz the [trial](../src/training/shared.mjs) freezes the same measured positions, velocities, route headings, remaining distances and previous holds for every participant. Every observation carries its integer tick.
2. The [traffic policy](../src/training/right-of-way.mjs) predicts intersection arrival from the current centers. An occupied crossing overrides priority. An upstream walker blocked by a gate releases the crossing. An existing yield persists through small speed fluctuations. A custom `decide(self, peers, traffic)` may return one peer ID to wait for or `null` to proceed.
3. All navigators issue commands before any body advances. A hold requests a stop through future steps. The next route starts at the measured position. Each body keeps recruiting muscles and solving contacts after reaching its destination.
4. After physics, check swept horizontal center separation, individual spherical probes at the tick boundary, support under loaded feet, obstruction and balance. The first failure ends the episode with the same tick for everyone. A successful finish requires every actor quiet and within 8 cm of its goal. The default limit is 30 s.

At a fixed solver rate, reversing the input order and varying batch sizes must reproduce events, actions, results and final generalized poses and velocities exactly. At different rates compare physical outcomes. A braking or release decision can shift by a 100 ms observation period.

## Following through a short exit

Run `node tools/convoy.mjs` to check two agents using the same opening, approaching at a walk or a run. The rear goal is 1.6 m before the leader's goal. Both must settle within 8 cm of their own marks. Seeds 4 and 1602 put the opening on opposite sides and leave only about 2.65 m after the clearance boundary.

The old planner always reserved 2.4 m to return to center plus 55 cm to settle. It could wait forever after the leader cleared the lane. The [navigator](../src/training/navigation.mjs) now keeps the settling distance and shortens the return curve only if the average lateral shift stays within 50 cm per metre forward. It samples the entire curve for obstructions. The constraint limits the average slope, not instantaneous acceleration. A setback of 2.5 m in the first case still leaves too little room. The rear walker must time out safely.

For a 94 cm shift the shortest permitted return needs 1.88 m plus 55 cm to settle. The regular 10 cm probes can overshoot the far edge. When the cutoff falls inside that final interval, the planner queries the center line at the latest legal turn before rejecting a short exit. The check covers 2.40 m and 2.44 m on both sides. The former must wait without committing to a bypass and the latter must arrive.

Add `--sweep` for 48 additional seeded layouts with both rates per layout. These tests use flat ground and the example body.

## Two walkers and one ball

Run `node tools/exchange.mjs`, or substitute `exchange()` from [the two-walker fixture](../src/training/exchange.mjs) for `junction()` above. The walkers approach one another from 5.5 m apart on lines offset by 25 cm. The starting position of a stationary 450 g ball puts it in a swing path. The walkers have ordinary walking commands. This is a contact test with a selected layout, without aiming or learned teamwork.

Supply a `scene.ball` or a `ball` option with `kg`, `radius`, world `position` and optional `velocity`, `spin`, `surface` and `floorFriction`. The latter two are friction coefficients. Pass `ball: null` to remove it. The optional fourth argument to `decide` is a frozen prop observation. The [coupled step](../src/motion/shared-ball.mjs) advances gravity once, solves all contacts in stable ID order between each round of joint and ground constraints, then integrates the ball once. Inspect `trial.field.prop` for the live sphere and `trial.touches` for consecutive loaded ticks per probe with player, link and world impulse on the ball in N·s.

Both rates produced two left-foot strikes, around 3.00 and 3.94 s. Maximum measured overlap stayed below 0.06 mm. The second strike reversed the forward velocity at both rates. The ball kept rolling after the walkers stopped. Its positions at that moment differed by about 43 cm between rates, mainly sideways. A second setup at 6 m spacing and 7.5 cm offset produced secondary shin contacts, with four total contact intervals at 240 Hz and six at 480 Hz. Treat exact return paths and secondary touches as rate-sensitive.

The check rotates and translates the scene, reverses input order and sums measured momentum over every link of each walker against gravity, floor and ball reactions. A distant ball follows the discrete ballistic solution and leaves both bodies unchanged. The ball interacts with the common level floor and body probes. Host clearance queries do not act on it.

## Evidence and limits

In the default three-person test the eastbound walker begins braking about 2.91 m into the approach, settles near 3.82 m and resumes at 9.5 s. All three arrive in about 20.4 s, with at least 1.03 m between centers. Disabling observation in the two-person crossing yields an overlap. A permanent closure times out. Removing one traveler's friction produces a fall with no forward center travel.

The 128 extra trials use equal approach lengths from 3 to 6.75 m at 90°, plus alternate distances at 1 and 2.1 radians. The smallest measured center gaps were 1.17 m or more for walking and 1.66 m or more for running. These figures apply to the example body and tested layouts.

The mixed-speed check uses `junction({ north: 4, east: 5.25, crossGait: 'run' })`. Both finish. At 240 Hz the walker yields to an occupied crossing. At 480 Hz the runner yields earlier. Completion differs by about 2.4 s. Compare who yields and when alongside the terminal outcome when tuning the policy.

A gate closing over an occupied point ends the trial at the host tick, before any new command. A missing floor under a loaded foot fails at the support check. Starting to brake only 5 cm before the destination overshoots it and fails the arrival check.

The controller uses fixed route headings and planned lateral detours. It cannot negotiate arbitrary head-on conflicts. Body overlap is a failed trial. There is no impulse exchange between people or collision response against the gate. The probes sample the articulated model and do not certify clearance of the rendered skin.
