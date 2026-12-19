# Learning a stride

Use the [walking lab](walking.md#muscle-balance) for manual experiments. All training and tests also run headlessly with Node from the repository root.

## Matching the earlier movement

The walking lab defaults to **Match locomotion**. [The same pose function](../src/motion/stride-pose.mjs) supplies the earlier Locomotion controller and the muscle controller. Walking uses CMU 02_01 when available locally and a procedural cycle otherwise. Running uses the earlier approximation informed by CMU 02_03. Neither provides measured muscle excitations.

At the start of travel, [the reference](../src/motion/stride-reference.mjs) samples 32 phases. It keeps the mean and first two harmonics of chest, neck, shoulder, elbow, forearm and wrist angles. Their derivatives guide muscle recruitment through acceleration, steady travel and braking. The chest counters measured pelvis rotation. The support solve includes their coupled yaw acceleration. The legs follow revised step timing, clearance and foot roll. The renderer reads the same simulated segments used for momentum and collisions.

Run `node tools/stride-reference.mjs` to compare both muscle gaits with the earlier movement at equal target speeds. It aligns measured ankle crossings and averages complete strides at 48 phases. The table gives RMS errors for the original and compact matched profiles at 240 Hz with the local CMU walk. The current lab uses the [longer steps](#longer-steps-and-cushioned-landings) printed as `long`. Step duration is an absolute difference. Fore-aft separation is the left joint position minus the right along +Z.

| Metric | Walk 0.8 m/s, original → matched | Run 1.65 m/s, original → matched |
| --- | ---: | ---: |
| Step duration (ms) | 214 → 99 | 118 → 106 |
| Wrist separation (mm) | 85 → 15 | 261 → 165 |
| Ankle separation (mm) | 75 → 49 | 81 → 82 |
| Chest pitch (°) | 1.62 → 0.71 | 10.38 → 0.95 |
| Head yaw (°) | 5.46 → 0.90 | 6.33 → 1.48 |
| Head pitch (°) | 10.98 → 0.75 | 0.60 → 0.34 |
| Knee pitch difference (°) | 18.47 → 15.36 | 41.03 → 33.61 |

These are comparisons with the earlier lab. Human fidelity remains unvalidated. Running still has short steps, limited knee flexion and substantial wrist error. The test also checks 480 Hz, forward momentum, flight, upright braking, loss of traction and release of muscle drive.

For headless use, set `actor.reference` before travel. Use the local cycle returned by `walkCycle`, `null` for procedural tracking or `undefined` for the training baseline. The navigation and junction labs use separate timing for short routes and braking. Choose **Training baseline** to reproduce the training checks. Sidesteps, the two-touch ball benchmark and the passing lab retain their calibrated muscle tasks.

### Heel lift and braking

The free run increases swing clearance by up to 35 mm at 1.65 m/s. The correction fades to zero by ±0.115 m/s from that pace. Foot rotation peaks later than lift, and the lateral position request follows measured balance error within 90 mm. Braking allows one extra weight transfer and progressively reduces the lift. The final foot aims alongside the measured support foot to account for slip. A new command preserves the 0.85 s settling interval. The next run can lead with either foot according to residual pelvic yaw.

Against the first matched run in `0fd90d3`, peak knee bend increased from 73.2° to 81.4° at 240 Hz. Trunk yaw error increased from 5.60° to 5.96°. Both rates had at least 15 ms of flight on all 21 complete steps measured. When cached, CMU 02_03 provides a separate pace check. In frames 0–160 the performer moved at 2.58 m/s along +Z and reached 111.6° of projected left knee bend. The speed and projection differ from the lab trial.

The peak vertical load averaged over 1/48 s was 1.98 body weights at 240 Hz and 1.86 at 480 Hz. A single tick reached 2.98 and 5.05 body weights respectively, up from 2.27 and 2.63. Rigid contact concentrates the impulse into fewer milliseconds at higher rates. Treat individual peaks as solver diagnostics.

### Longer steps and cushioned landings

The walking lab uses `stance(rig, 240, { runningShoes: true })` with the matched reference. Omit the option for the previous rigid contact. Both stride choices in the lab keep the same contact material throughout the session. Only the matched reference requests the longer steps. Navigation, interaction benchmarks and training keep their original solver settings.

Walking at 0.8 m/s takes 640 ms per step, with a lower swing and less vertical bounce. Running at 1.65 m/s takes 325 ms. During the second half of swing the ankle requests up to 0.21 rad of extra dorsiflexion. The foot lands heel first, rolls towards flat and flexes the loaded knee. These are muscle recruitment requests. The body can still slip, miss a step or fall.

Each sole corner uses a unilateral spring and damper integrated implicitly in the [contact solver](../src/physics/articulated.mjs). The design values are 150 kN/m and 400 N·s/m per corner. The friction limit uses the resulting normal impulse. The simulated pad has no separate visual mesh. The measured maximum compression in steady running was 6.4 mm.

Run `node tools/landing.mjs` for a passive impact check and paired trials against the matched profile from `abb574f`. The table uses the default adult with the cached walk. It measures successive loaded ankle positions along +Z from 3 to 9 seconds. A stride contains two steps. Loads are in body weights and slip is tangential probe speed weighted by normal force relative to body weight.

| Trial | Step cm | Steps/min | Peak tick | Peak over 1/48 s | Slip mm/s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Walk 240 Hz | 46.4 → 51.2 | 103 → 94 | 2.43 → 1.77 | 1.49 → 1.46 | 4.45 → 3.20 |
| Walk 480 Hz | 46.4 → 51.2 | 103 → 94 | 2.64 → 1.79 | 1.52 → 1.53 | 2.75 → 2.62 |
| Run 240 Hz | 45.7 → 53.6 | 217 → 185 | 2.98 → 2.22 | 1.98 → 1.74 | 10.61 → 14.15 |
| Run 480 Hz | 45.7 → 53.6 | 216 → 185 | 5.05 → 1.97 | 1.86 → 1.81 | 7.57 → 9.31 |

Running slip increased. Longer leg excursions also increase ankle separation error against the earlier animation. The landing test checks alternating steps, real flight, sole angle at load transfer and 42 ms later, knee flexion over 83 ms, friction, momentum and braking. Human force-plate validation remains open. In a straight-line sweep at 0.05 m/s intervals with braking at 7.5 s, the actor braced from 1.10 m/s walking at 240 Hz, 1.15 m/s walking at 480 Hz and 2.00 m/s running at both rates.

## What changes during learning

The controller has an explicit step schedule. A seeded population search varies step period, support transfer, height, swing clearance, vertical oscillation, timing, stance width, feedback gain, foot roll and arm swing. The search starts from the checked-in profiles. Speed is the requested task. The run profile combines selected search parameters with a manually set elbow bend. There is no motion clip or neural policy in this path.

Every tick, the [planner](../src/motion/muscle-gait.mjs) compares measured center of mass position and velocity with a 2.4 s preview of planned foot support. It requests a pressure shift, foot trajectories and upper-body motion. The [inverse dynamics estimate](../src/motion/stride-forces.mjs) solves for pelvis translation and yaw accelerations and twelve leg accelerations. It estimates the joint moments needed under the planned support loads.

The 64 opposing muscle-tendon units on 32 joint axes turn those requests into tension with delayed activation and torque feedback. Contact impulses come from the articulated body's floor solver. No step pins a sole, sets the pelvis position or guarantees lift-off. A braking request can trim future foot placements within bounds. A late request can miss the target.

The [articulated solver](../src/physics/articulated.mjs) advances total linear momentum from external forces and impulses. Each time step advances the mass center by that new momentum times the step duration divided by total mass. After rotating the segments it recovers the pelvis translation from the mass-weighted geometry. The [ballistic test](../tools/muscle-balance.mjs) independently sums link positions and checks all three directions during an airborne hand impulse and muscle contractions.

```js
import { stance } from './src/motion/stance.mjs';

// rig is the result of buildRig(buildBody(recipe.body)).
const actor = stance(rig, 240);
actor.travelTo('run', 1.65);
for (let i = 0; i < 2400; i++) actor.step();
actor.travelTo(null);
for (let i = 0; i < 840; i++) actor.step();
console.log(actor.mass, actor.steps, actor.fallen);
```

Distances are in metres, time in seconds and angles in radians. Local travel is along +Z with +Y up. The nominal adult on level ground at friction 0.85 supports 0.8 m/s walking and 1.65 m/s running. The run uses short, fast steps with some slip. Human motion fidelity, other bodies, turns, slopes and the full slider ranges remain unvalidated.

## Run and inspect the search

```sh
node tools/train-stride.mjs walk 1 311
node tools/train-stride.mjs run 2 311
node tools/train-stride.mjs run 1 311 out/training/run-311/generation-2.json
node tools/muscle-gait.mjs
```

Each generation tests 24 profiles on up to eight workers. Each [trial](../src/training/stride.mjs) starts with a fresh body, settles for 0.5 s, then allows 2 s to get moving before scoring 3 s of travel. Qualification requires the full trial, alternating foot loads above 65% of body weight and mean speed within 0.1 m/s of target. Running requires repeated flight intervals of at least 15 ms. Walking allows less than 20 ms total airborne time. Scoring penalizes load-weighted slip, speed error, sway and activation effort. Qualifiers at 240 Hz repeat at 480 Hz. The worse score counts, with a bonus for qualifying at both rates.

The four highest scores seed the next generation. Inspect `winner.passed` and both trials before adopting any parameters. Checkpoints contain the random state, generation, elite profiles and winner. A resume uses the saved random state for sampling and its output directory suffix. The count requests additional generations. Rerunning the same seed from scratch can overwrite its local checkpoints. Nothing runs after the command exits or automatically replaces the source presets.

The [regression checks](../tools/muscle-gait.mjs) exercise longer journeys, stopping and gait changes, a lateral push, loss of grip at rest and in motion, and loss of muscle drive. They sum external horizontal impulses and compare with measured segment momentum. Keep challenge trials separate from fitness evaluation.

## Test a host environment

```js
import { courseRunner } from './src/training/course.mjs';

const world = {
  blocked: (x, y, z, radius, height) => false,
  height: (x, y, z) => 0,
};
const runner = courseRunner(body, world, {
  x: 0, y: 0, z: 0, yaw: Math.PI / 2, distance: 7, brakeM: 1.16, gait: 'run',
});
while (runner.result.status === 'moving') runner.advance(8);
console.log(runner.result);
```

For a 30 Hz host, advance the world once and each 240 Hz runner eight ticks per frame. Yaw rotates local +Z toward world +X. Supply clearance against geometry and nearby actors plus the floor elevation under each loaded sole. Return an unavailable height for a missing floor. A difference over 5 mm ends a level-ground trial. A runner records `stopped`, `blocked`, `uneven`, `fell` or `timeout`. Score the remaining signed distance as well as status. A quiet stop can be off target.

These shadow trials query the host read-only. Independent workers improve one shared profile. They cannot push props, change host state or learn cooperation merely by running in parallel.

## Learn when to yield

Run `node tools/train-crossing.mjs`. Two runners approach in opposite directions on parallel paths. A third has to cross both. The [crossing controller](../src/training/crossing.mjs) computes the intersections from straight routes and uses lane order as fixed priority. Each runner sees the others' progress from the same tick. A waiting runner continues balancing. Once released it commits to the route.

The learned parameter is the lead in metres required before the third runner may start. The controller compares the remaining distances to each intersection, assuming comparable speeds. This lead differs from actual body separation. The search compares six thresholds on two approaches, rejects any overlap or failed destination and minimizes total time across runners. It requires at least 0.8 m between horizontal centers and at most 8 cm of stop error. Center distance is a clearance proxy. A breach below 0.7 m for the reference adult ends the trial without simulating an impact.

The simultaneous start failed both training layouts. A 0.3 m threshold failed one. The selected 0.6 m threshold also finished a third approach at 480 Hz with about 1.05 m minimum separation. Inspect the complete trials and held-out run in `out/training/crossing.json`. These results apply to the example layouts and preset.

Use `clearLane(body, world, lane)` to screen starts against a host snapshot, then `crossingTrial(body, world, lanes, gapM)` with the same fixed-step loop as a single runner. Report blocked layouts separately. Choosing another starting location tests placement. Mid-stride rerouting requires steering and braking decisions during travel.

## Train a detour

Run these commands from the root with Node. The two training commands exercise checkpoint resume.

```sh
node tools/train-navigation.mjs 1 311
node tools/train-navigation.mjs 1 311
node tools/navigation.mjs
node tools/workbench.mjs
```

Open `out/navigation.html`. Use **W** or **R** for the approach, **P** to pause, **V** for the overhead camera and **0** to replay. Compare **Before training** and **Trained** on Detour B. The initial setting cannot find a wide enough path. The selected setting moves planned supports 0.94 m sideways over 2.4 m of forward travel. **Load checkpoint** reads the two dimensions from a local navigation JSON file and runs them on the selected course. No host files are required for playback.

The [planner](../src/training/navigation.mjs) samples clearance and floor height every 10 cm ahead at 10 Hz. It tries both sides, sends a smooth lateral profile to the foot planner and returns to the original line. A runner brakes to quiet stance before approaching on foot. When neither side is open, it keeps balancing and checking for clearance. The [course](../src/training/course.mjs) checks the actual body center and loaded sole supports every physics tick. No clearance query moves the character.

### Interrupt a detour

Choose **Opening changes sides** in the navigation lab. The switch is scheduled for 5.25 s on foot or 9.05 s with a running start. The simulation samples it on the next 30 Hz host tick. The log shows when the barrier moves and when the controller responds. To try your own timing, choose **Switch the opening yourself** and press **G** once after the barrier appears. You can pause with **P** first. Replay with **0** for another attempt. The dashed line marks the center and the green stripe marks the goal.

The planner checks the remaining curve while walking. A new obstruction requests braking along the current path. If it lies within twice the lane braking distance, shorten the remaining placements as far as the stride planner allows. The final pressure target lies between the last two foot placements. Once settled, measure the lateral position and test a return or a bypass on either side. A fresh approach allows an average lateral shift of up to 0.45 m per metre forward. If that still leaves too little room, check lateral clearance and the exit before taking paired steps across the lane. The planner checks that crossing again during travel.

Run `node tools/replanning.mjs --full` for 52 trials at 240 and 480 Hz. The [changing gates](../src/training/gates.mjs) switch the open side early or late, block a bypass, close temporarily, block the return path or stay sealed. Four additional tests interrupt the sideways motion itself. The checks include floor impulses, continuity through restarts and holding a displaced position while waiting. A sealed route must time out safely.

For the wider timing comparison, run `node tools/gate-sweep.mjs 240` and `node tools/gate-sweep.mjs 480`. Each writes 128 outcomes to `out/qa/gate-sweep-HZ.json`. The two sides, two approaches and two barrier changes each use 16 times a quarter second apart. In the 240 Hz comparison against `ff06199`, successful trips rose from 68 to 116 with no lost successes. At 480 Hz the revised controller finished the same 116. Four walking approaches were blocked after a late change. Eight running starts missed the 30 s deadline. These counts describe the synthetic corridor only.

Append `--between` to each sweep command for a second grid shifted 0.125 s earlier. These held-out times gave 118 finishes, four blocks and six timeouts at each rate. The two grids use separate report files. Compare the outcomes by scenario, since the total alone could hide a regression.

The body still faces forward on a level corridor. Changes inside the stopping distance can cause a block. The 48 scheduled interruption trials separately check that the articulated probes stay at least 5 cm from the corridor boundaries and gate boxes on every physics tick. This samples the body at discrete sites. Other actors and props receive no contact forces from the clearance queries.

### Step aside from rest

The optional `world.traffic()` query returns the other actors with stable `id` and world coordinates `x, y, z` in metres. Include those actors in `world.blocked` as well. The [observer](../src/training/overtaking.mjs) measures their motion at 10 Hz. A nearby actor approaching from behind can trigger a sidestep before departure or after braking. The planner checks lateral clearance first, then waits to rejoin the route when a passing actor is still in the way.

For a direct trial, settle a `muscleBalance` state and set `state.travel = muscleSidestep(state, .32)` from the [gait module](../src/motion/muscle-gait.mjs). Signed distances up to 0.6 m use paired steps, each covering up to 0.19 m sideways. The outside foot leads. A 0.34 s step period gives a brief overlap of support requests. The solver determines whether each foot actually carries weight.

Longer crossings up to 2 m use steps of at most 0.245 m at 0.30 s per step. A stop request reserves at least one step plus a transfer before closing the feet, up to the end of the sequence. Run `node tools/sidestep.mjs` to check lead foot, ground impulses, loss of grip, interrupted crossings, measured separation and a late warning at two solver rates. This maneuver begins from standing. An actor overtaking during travel or starting too close can still block a trip.

A forward hold keeps the overtaking observer active. Once settled, the follower may step sideways if the host reports room. With less than 2 s of estimated warning, the controller requests 0.82 m lateral clearance, 0.14 s of preparation and a 0.30 s step period. The same contact solver still decides foot loading. The held test approaches from either side at 1.84 m/s, checks that the follower stays within 2 cm of its forward mark for four seconds, then checks the return and arrival. There is no sideways escape through a wall.

### What persists

The [trainer](../tools/train-navigation.mjs) runs a bounded number of generations across up to five workers. Each generation samples a walking start and a running start. All candidates see the same seeded scenes. It compares the incumbent, three preset choices and two random variations, removing duplicates. Only offset and approach length are learned. Sensing, braking, route order and gait selection are programmed. The [fixture](../src/training/corridor.mjs) varies the available side, barrier dimensions, arrival time and destination.

A pass requires a quiet stop within 8 cm of the goal before the 30 s trial expires. Rank by passes, then minimize time, sampled load-weighted slip, squared activation and endpoint error. Reject candidates that lose any current baseline pass. Replay the first and most recent successful layout for each gait plus one recent unsuccessful trip. Unavailable starts are recorded separately. This bounded sample can miss regressions, so keep the independent checks.

The reports in `out/training/corridor-311/generation-N.json` contain the full candidates, actions and outcomes. `latest.json` holds the selected parameters, random state and replay seeds. Repeat the command with the same seed to add generations. Use another seed to start a separate run. Run only one writer per host and seed. Training stops after the requested generations. Adopting a preset for the lab is a separate, reviewed change.

### Compare a saved controller with the lab preset

Run `node tools/qualify-navigation.mjs out/training/corridor-311/latest.json 20 1723`. The last two numbers specify the number of evaluation trips and a separate random seed. Optionally add a local host module as the last argument. Choose fresh seeds for final evaluation and keep them separate from parameter search.

The [comparison](../tools/qualify-navigation.mjs) runs both policies on the same scenes. It first tests five public interruptions, including one at 480 Hz. Then it alternates walking and running approaches in the evaluation host. A missing start on both sides is reported separately. A mismatch in start availability invalidates the comparison. A candidate must clear the interruption checks, finish at least one host trip, preserve every reference success and introduce no new falls. Ties in completed trips require equal or lower aggregate cost on paired successes.

Results go to `out/training/qualification-HOST-SEED-gGENERATION.json`. Every batch updates the report. Check `complete` before using `eligible`. The command exits normally on a completed comparison, including a rejected candidate. Repeating the same host, evaluation seed and generation replaces the report. Neither the source preset nor the training checkpoint changes.

### Connect an offline game host

Pass a trusted local module as the third argument, for example `node tools/train-navigation.mjs 2 311 ./my-host.mjs`. The module runs in each Node worker and exports a lowercase alphanumeric or hyphenated `id` and a synchronous `createScene(seed, gait)`. Give each host version a distinct ID for separate checkpoints. Return `null` for an unavailable start. Otherwise return these fields.

- `lane` supplies the start, yaw, distance, gait and braking distance as in the single-runner example. Use metres and radians.
- `world` implements the same support and obstruction queries. Check live actors in addition to static geometry.
- `tick(time)` advances a fresh deterministic game instance by one 30 Hz frame before advancing the agent. The argument is elapsed simulation time in seconds.
- Optional synchronous `dispose()` releases scene resources after a trial, including on failure. The [worker pool](../tools/navigation-batch.mjs) also retires a worker after at most twelve episodes to bound the number of retained native worlds.

The navigation trainer runs independent episodes. Use the [shared junction](shared.md) for agents that observe one another during travel and replan as a route changes. Unrestricted map navigation remains future work.
