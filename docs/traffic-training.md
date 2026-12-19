# Learning when to yield

This experiment tunes one [decision rule](../src/training/right-of-way.mjs) for every participant in a [shared junction](shared.md). The rule gets a common 10 Hz observation. Its only action is to wait for one peer or release the hold. Navigation, muscle recruitment, ground contact and the 240 or 480 Hz dynamics still determine the movement. This is direct policy search. The rule has no neural network and no control over object transforms.

## Reproduce the search

```sh
node tools/traffic-check.mjs
node tools/train-traffic.mjs 4 7321
node tools/qualify-traffic.mjs out/training/traffic-v2-7321/generation-4.json 64 19739
```

A fresh seed starts at the shipped rule. Each training invocation adds the requested number of generations. Four invocations of one generation use the same proposals and layouts as one invocation of four. Run a single writer per seed. The [trainer](../tools/train-traffic.mjs) atomically replaces the generation report, then `latest.json` in the same directory. The latter is the restart point. An interrupted generation can be repeated from the last completed one. Keep the same body recipe, code revision and simulation environment when resuming.

To try a particular checkpoint without changing the default, load the policy and pass it to the ordinary headless trial.

```js
import { loadTraffic } from './tools/traffic-files.mjs';
import { sharedTrial } from './src/training/shared.mjs';
import { junction } from './src/training/junction.mjs';

const saved = await loadTraffic('out/training/traffic-v2-7321/generation-4.json');
const scene = junction({ north: 4, east: 5.25, crossGait: 'run' });
const trial = sharedTrial(body, scene, scene.routes, { traffic: saved.policy, hz: 480 });
trial.advance(30 * 480);
console.log(trial.events, trial.result);
```

## What changes

| Parameter | Meaning | Search range |
| --- | --- | --- |
| `margin` | Desired crossing clearance in metres before adjusting for the intersection angle | 0.94–1.16 |
| `headway` | Extra seconds allowed for the higher-priority peer to arrive | 0.85–2.4 |
| `lookahead` | Seconds of nominal forward travel added to the approach horizon | 1.32–1.85 |
| `paceWeight` | Fraction of nominal pace blended into the measured speed estimate | 0–1 |
| `following` | Extra metres reserved behind a leader on a parallel path | 0.3–0.9 |
| `returnBuffer` | Fraction of a nearer intersection shift reserved when a peer could return from a detour | 0–1 |

The original rule uses measured forward speed with a floor at 75% of gait pace. Blending reduces sensitivity to which part of the stride is sampled. A bypass displaces the intersection of two route headings. Use the peer's observed lateral displacement beyond 5 cm, projected along the current route, to start checking sooner when a return could bring that intersection closer. No future trajectory is supplied.

The [search](../src/training/traffic-search.mjs) compares the incumbent with a pace-only variation and seeded proposals at different distances from the incumbent. Starting at generation four, even generations fit the return allowance while holding the other values fixed. Odd generations resume tuning approach timing and distances. Ties retain the incumbent.

## Protect earlier behavior

Each generation adds eight [randomized layouts](../src/training/traffic-scenes.mjs) and replays all earlier layouts including failures. The layouts vary distances, headings, priority, gaits, number of actors, following gaps and the timing of route changes. Eight fixed skills run alongside them. These cover crossing on foot and at a run, three people, a temporary gate, a bypass, a sealed route, a two-player ball exchange and a mixed-speed crossing.

The [checks](../src/training/traffic-score.mjs) require at least 0.90 m center separation for the reference body, a stop within 8 cm of each destination, and the expected behavior at both rates. In the fixed walking, running and three-person crossings each yielding actor must travel first, request a single wait and resume once. The sealed route requires a safe timeout with the other participant already home. This counts as passing a safety test and never as an arrival.

A candidate cannot lose a previously successful case at either rate, introduce a new hazard or change the start. Require no increase in the number of cases where the sequence of yielding actors and peers differs between rates on common successes. Prefer more paired successes. On common passes minimize the sum of the following costs per layout.

- The larger of the two totals of individual arrival times in seconds.
- The absolute difference between those totals.
- 0.4 seconds per yield using the higher count at either rate.
- Two seconds if the sequence of yielding actors and peers changes between rates.

These weights express engineering preferences. They are separate from physical forces and from wall-clock training time. Every report retains failures, action order, elapsed ticks, final errors and closest approach.

## Independent evaluation

The [evaluator](../tools/qualify-traffic.mjs) freezes a checkpoint and compares it against the original rule in fresh worlds. Held-out layout seeds have the high bit set. Training seeds have it clear. Use new evaluation seeds after revising a policy and keep evaluation outcomes out of training. A report covers one host, checkpoint generation and evaluation seed. Repeating the same command replaces that report. Check both `complete` and `eligible`. The latter permits review only. The command never replaces the runtime default.

To evaluate another environment, append the path of a trusted local module exporting a unique lowercase alphanumeric or hyphenated `id` and synchronous `createScene(seed, gait)`. Return a fresh scene with two or more `routes`, `world.height`, `world.blocked`, optional `tick(time)` and optional `dispose()`. Use metres and seconds. Use `null` for an unavailable start. Only expose read-only support and clearance queries to Marrowfield. Keep private adapters, local layouts and generated reports under ignored `out/`. The comparison rejects inconsistent starts and excludes matching missing starts. Workers retire after two external worlds to limit native memory use.

Training may reuse an outcome on deterministic public fixtures only when every agent makes exactly the same decision at every observation for the entire episode. A single disagreement requires another run from the start. Evaluation always runs separate simulations. Use `node tools/traffic-check.mjs --benchmark` to compare complete first-generation results and wall time with and without reuse.

## Reference run

Seed 7321, generation four, selected a pace weight of 0.25 and a return allowance of 0.50. The other four values matched the original rule. All 32 training layouts and eight fixed skills passed at both rates. In the fixed mixed crossing the same actor yielded at both rates. The previous timing difference of 2.42 seconds fell below 3 ms.

Evaluation seed 19739 rejected that checkpoint. On 64 held-out layouts the original rule passed 60 and the candidate passed 62. The candidate recovered three detours but reduced the gap on one earlier success from 1.18 m to about 0.83 m. One more layout ended in overlap under both policies. Keep the original default. Passing the fixed examples alone is insufficient for promotion.

Run `node tools/traffic-sweep.mjs out/training/traffic-v2-7321/generation-4.json 52673` to [check sensitivity to initial position](../tools/traffic-sweep.mjs). On 16 additional detours, move the eastbound start 5 cm in either direction and keep the original start as a control. Preserve the destination and barrier schedule. The candidate passed all 48 starts at both rates. The original passed 32, including all three starts on nine layouts. Three layouts changed outcome with the shift. This diagnostic leaves the independent rejection in force.

Across four generations, 1,200 policy, layout and rate combinations used 507 full simulations. On an Intel Core i7-14700KF with Node 26.13.1 and seven workers, the first-generation comparison took 62.72 s for 192 independent simulations and 31.13 s for 84 simulations with reuse. The complete result objects matched exactly. A smaller four-layout pilot was slower with reuse because the last worker had several long runs. The pool schedules the longer tasks first.
