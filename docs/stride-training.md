# Learning a stride

Use the [walking lab](walking.md#muscle-balance) for manual experiments. All training and tests also run headlessly with Node from the repository root.

## What changes during learning

The controller has an explicit step schedule. A seeded population search varies step period, support transfer, height, swing clearance, vertical oscillation, timing, stance width, feedback gain, foot roll and arm swing. The search starts from the checked-in profiles. Speed is the requested task. The run profile combines selected search parameters with a manually set elbow bend. There is no motion clip or neural policy in this path.

Every tick, the [planner](../src/motion/muscle-gait.mjs) compares measured center of mass position and velocity with a 2.4 s preview of planned foot support. It requests a pressure shift, foot trajectories and upper-body motion. The [inverse dynamics estimate](../src/motion/stride-forces.mjs) solves for pelvis translation and yaw accelerations and twelve leg accelerations. It estimates the joint moments needed under the planned support loads.

The 64 opposing muscle-tendon units on 32 joint axes turn those requests into tension with delayed activation and torque feedback. Contact impulses come from the articulated body's floor solver. No step pins a sole, sets the pelvis position or guarantees lift-off. A braking request can trim future foot placements within bounds. A late request can miss the target.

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

Next, vary routes, speeds and traffic, evaluate on withheld maps and introduce two-way contacts. Keep a fixed evaluation set for previously learned skills and promote a checkpoint only after checking for regressions.
