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

This interface covers one sphere and one articulated body. The body uses discrete contact probes, including hands and sole corners. It cannot certify clearance of the complete skin or model finger pressure. The sweep assumes linear relative motion over a tick. The floor is flat and has Coulomb friction with no rolling resistance. Navigation clearance queries remain independent and transfer no impulse to external games.
