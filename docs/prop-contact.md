# Two-way contact with a movable sphere

A [muscle-driven body](stride-training.md) can strike a [solid sphere](../src/physics/sphere.mjs) or absorb a hit. Both move under their own inertia. A single level floor supports both. Coordinates use metres with +Y up, +Z forward and +X to the character's left. Spin is in world radians per second.

## Run without a renderer

```js
import { muscleBalance } from './src/motion/muscle-balance.mjs';
import { muscleGait } from './src/motion/muscle-gait.mjs';
import { solidSphere } from './src/physics/sphere.mjs';
import { sphereContacts } from './src/physics/sphere-contact.mjs';

// body comes from buildBody(recipe.body).
const actor = muscleBalance(body, 240);
const ball = solidSphere({ kg: .7, radius: .12, position: [.098, .12, 1.5] });
const field = sphereContacts(ball, .5);
actor.contacts = field;
for (let i = 0; i < 120; i++) actor.step();
actor.travel = muscleGait(actor, 'walk');
let forwardImpulse = 0;
for (let i = 0; i < 840; i++) {
  actor.step();
  forwardImpulse += field.fromBody[2];
}
console.log(forwardImpulse, ball.position, ball.spin);
```

This example puts the sphere in the path of a normal stride. The walker has no ball target. Set initial `velocity` in m/s or `spin` in rad/s when creating the sphere. The second argument to `sphereContacts` controls friction between the body and sphere. The actor's current `friction` controls both contacts with the floor. Set it to zero while moving to remove traction while retaining the ability to collide.

To make the ball slippery while the feet still have traction, set `field.friction = 0` between ticks. Normal pressure still transfers momentum. The sphere keeps its existing spin until another torque acts on it. Change the coefficient back to restore friction on subsequent contacts. The coefficient applies to every body probe contacting this sphere. Reset restores the initial value.

One actor owns this field and advances it exactly once per tick. The field stores the most recent `fromBody` and `fromFloor` impulses **on the sphere** in N·s. The body receives the negative of `fromBody`. Its separate floor reactions are in `actor.model.probes[i].impulse`. For per-link readings use `field.contacts` and check for positive `normalImpulse` before counting a hit. Candidate contacts include inactive rows. Each row has a probe, surface point, normal, signed gap in metres, and world impulse. These arrays are reused. Copy the readings you keep. Calling `actor.reset()` restores the prop's initial conditions. Setting `actor.contacts = null` detaches the field.

For display, [walkingView](../src/render/walking.mjs) reads the sphere directly from `state.contacts.prop` on a [stance](../src/motion/stance.mjs) actor. A custom display state can supply `prop` alongside the solved segment frames. The [seams](../src/render/sphere.mjs) follow the integrated rotation. See [cut 39](../tools/shorts/impact.mjs) for an example that measures both sides of the exchange.

## Passing lab

Run `node tools/workbench.mjs` and open `out/pass.html` locally. Compare **2** (straight walk) with **1** (aimed pass) at the same target. The mint dashed line points to the target. Orange traces the ball's actual path projected onto the floor. Forward impulse accumulates only the body's contribution along +Z. The center error appears when the ball first crosses the line.

| Input | Effect |
| --- | --- |
| A / S / D, target slider | Aim left, center or right from the walker's perspective. Change the approach before the second swing, then make smaller corrections until the striking foot lifts. A change after that starts a fresh attempt. |
| F / B | Toggle an icy floor for both bodies or remove friction between the body and ball. The settings persist across attempts. |
| P / R / N | Pause or resume, restart with the current settings, or pause and step 1/30 s. |
| V / 0 | Cycle oblique, overhead and side views, or restore defaults. |
| Mass, starting side, physics rate | Start a new attempt. Changing playback speed leaves the physics rate alone. |

Use the [headless trial](../src/training/passing.mjs) with the same body recipe as above.

```js
import { passingTrial } from './src/training/passing.mjs';
const trial = passingTrial(body, { hz: 240, kg: .7, x: .14, aim: -.6 });
trial.advance(420);
trial.retarget(0);
console.log(trial.advance(1200));
```

The [motion policy](../src/motion/foot-pass.mjs) starts in quiet stance. The nearer foot strikes on the fourth of six swings. A sideways adjustment divided between the approach and swing places the toe behind the ball relative to the requested direction. The swing correction has zero position, speed and acceleration at both ends. Balance and leg tasks feed the existing muscle controller. Only contact, inertia and gravity advance the ball. A straight walk keeps the cadence, striking side and stop, with the lateral corrections disabled.

The stationary ball starts at Z = 1.30 m. The 56 cm stripe is a scoring mark 1.40 m farther ahead. Interpolate the ball center across the plane and allow 16 cm of center error for its 12 cm radius. A pass also needs first contact from the requested foot, no protective bracing and a completed stop below 0.02 m/s for 0.25 s. A fall counts as failure even when the ball crosses inside. Each trial ends within 5.75 s.

Run `node tools/passing.mjs` to check impulses, grip, mirroring, targeting and a detached contact field. The optional `--sweep` uses seed 5173 with 96 layouts at each rate, both starting sides, offsets of 7.5–18.5 cm, masses of 0.45–12 kg and target offsets within ±60 cm.

| Rate | Straight passes | Aimed passes | Straight mean absolute error | Aimed mean absolute error |
| --- | ---: | ---: | ---: | ---: |
| 240 Hz | 29/96 | 96/96 | 40.60 cm | 2.17 cm |
| 480 Hz | 30/96 | 96/96 | 39.44 cm | 1.98 cm |

These are stationary starts with the reference body, a flat dry floor and fixed targets. The approach speed and striking distance are calibrated for this setup. A late change can exceed the remaining swing range. There is no moving-ball interception or human motion validation in this trial.

Try reversing the target with **A** during the first swing. The controller preserves the moving foot's landing and revises later supports. At the second swing (about 1.86 s) the approach locks. At the fourth swing (about 2.79 s) the foot adjustment locks too. The [checks](../tools/passing.mjs) include a 1.75 s reversal with each foot and a deliberately late reversal at 1.90 s. The late case goes wide while the walker stays upright. These times belong to this six-step policy.

## How a hit transfers momentum

1. The [articulated solver](../src/physics/articulated.mjs) advances unconstrained velocities from the muscle, gravity and damping terms. The [contact field](../src/physics/sphere-contact.mjs) advances the sphere's free velocity under the same gravity.
2. Keep the normal on the current line of centers so a frictionless impact cannot spin either sphere about its center. For separated probes, recompute how fast the centers may approach using their relative transverse velocity on each solver pass. For distance `D`, combined radius `R` and transverse speed `u`, the lower bound on signed normal speed is the maximum of `(sqrt(R² − u² t²) − D) / t` up to the end of the tick. Evaluate at tangency if it occurs sooner. This allows glancing paths to clear the sphere.
3. At a shared world point, form a normal and two tangent directions. For each direction `n` the body Jacobian row includes the lever `(point - pivot) × n` projected onto every ancestor axis. Solving with the body's factored mass and damping matrix gives its velocity response. The sphere contributes inverse mass and a rotational term from its solid inertia `2 m r² / 5`.
4. Interleave the contact rows with joint stops and floor support. Clamp accumulated normal impulse to compression. Project the two tangential components onto the disk of radius `friction × normal impulse`. Apply each change to both participants with opposite signs. The sphere also receives the torque impulse `lever × impulse`. The body accounts for its reaction in both joint velocity and total linear momentum.
5. Advance positions from the solved velocities. The contact law prescribes no bounce at first touch. For an existing overlap under compression, recovery speed is bounded by half the depth per tick, 0.1 m/s and 65% of the estimated closing speed. There is no pose overwrite. Start with separated or just touching shapes.

## Evidence and limits

- `node tools/sphere-contact.mjs` uses a single spherical link with no motors or gravity. A 2 kg sphere closing at 3 m/s on a stationary 4 kg link transfers 4 N·s and dissipates 6 J. The checks independently reconstruct angular momentum, linear momentum and kinetic energy. They also cover glancing slip and sticking, incoming spin, release, a 0.1 mm miss between samples, and the 5/7 rolling speed of a sliding solid sphere.
- The same test independently measures closest approach on 5,000 seeded paths at each rate, with both bodies translating and spinning. It checks for missed and phantom impulses, overlap and frictionless changes in spin. All 1,380 hits at 240 Hz and 826 at 480 Hz agreed with the path test, as did all misses. A shorter tick covers less distance.
- `node tools/prop-contact.mjs` checks the 15-link muscle body at 240 and 480 Hz. Every tick it sums measured link momentum and accounts for both floor impulses, gravity and the sphere's rotation. A miss must reproduce the isolated actor exactly. The reference walk transferred 1.400 and 1.368 N·s forward. The corresponding running strike transferred 2.671 and 2.629 N·s. Removing floor traction after first contact triggered protective bracing.
- `node tools/prop-contact.mjs --sweep` runs another 240 pairs across four masses from 0.2 to 12 kg, six offsets, five approaches and two floor settings. It checks per-tick impulse balance, friction bounds and overlap below 1 mm. The largest overlap was 0.958 mm. The rates agreed on contact and bracing in all pairs. The report compares impulse differences over the first 50 ms from contact and over the entire trial. In one 12 kg running case on ice (0.15 m lateral offset), both strikes initially transferred about 11 N·s forward. The torso landed on the ball at 480 Hz and missed it at 240 Hz, changing the accumulated vertical impulse by about 150 N·s. Treat individual fall trajectories as rate-sensitive.

The hand test switches off surface friction 125 ms after launch while the ball presses into either hand. With friction throughout, the ball left at 11.71 and 10.67 rad/s at 240 and 480 Hz. When friction dropped, spin stayed at 5.11 and 4.46 rad/s respectively despite continuing normal pressure. Restoring grip after 25 ms raised the final spin to 8.16 and 7.31 rad/s. The floor stayed dry and the ball was airborne.

The [shared junction](shared.md#two-walkers-and-one-ball) also supports one sphere interacting with multiple articulated bodies. The isolated test includes two 4 kg links squeezing one stationary sphere at 1 m/s each. Each receives 4 N·s and the sphere stays at rest. The body uses discrete contact probes, including hands and sole corners. It cannot certify clearance of the complete skin or model finger pressure. The sweep assumes linear relative motion over a tick. The floor is flat and has Coulomb friction with no rolling resistance. Navigation clearance queries remain independent and transfer no impulse to external games.
