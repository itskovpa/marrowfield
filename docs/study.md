# Elbow study · version 1

The recipe produces a geometric proxy, not a clinical reconstruction. The skull, vertebrae, rib pairs, pelvis, long bones and digits are procedural sweeps and ellipsoids. They are batched into two rigid meshes: a fixed scaffold and a forearm/hand in elbow-local coordinates. This lift study does not use the [workbench's full rig and skin](workbench.md#skin-preview). The forearm rotates around local −X, from vertical downward toward +Z. Positive angles mean flexion.

## Inputs

The example in [lift.json](../examples/lift.json) uses metres and seconds. `scale = heightM / 1.76`. The supported envelope is a modeling constraint, not a statement about normal human proportions.

| Parameter | Supported values |
| --- | --- |
| `body.heightM` | 1.4–2.2 |
| `body.shoulderWidthM` | 0.32–0.50 times `scale` |
| `body.forearmM` | 0.21–0.33 times `scale` |
| `body.upperArmM` | Optional shoulder-to-elbow distance. 0.26–0.39 times `scale`; defaults to `hypot(0.074, 0.312) × scale`. |
| `body.handM` | Optional hand length. 0.14–0.22 times `scale`; defaults to `0.176 × scale`. Changes the palm lever and estimated mass. |
| `actor.id`, `field.actorId` | Nonempty strings; only an exact match is affected. |
| `actor.positionM`, `field.centerM`, `field.radiusM` | Two 3D positions and a positive radius. The stationary actor root is eligible on or inside the sphere. The exported skeleton stays in character-local coordinates. |
| `field.startS`, `field.endS` | From 0 through 5.4, at least one solver tick apart. Force applies on ticks in `[startS, endS)`. Leave 0.6 s for recovery. |
| `field.downN` | 0–100 newtons vertically downward at the palm. Zero disables dynamics. This is a force, not an attached mass. |

## The mechanism

The reference is an authored key curve, not motion capture. Quintic easing between stationary keys gives position, velocity and acceleration. Ordinary playback uses the sampled curve alone. The six-second example bakes both the original and the response at 60 samples/s. The offline player reads these samples from the same GLB, using a small software renderer with a cached static depth and color buffer. It neither runs the solver nor loads external resources.

The dynamic approximation is a uniform rod of length `L` and mass `m` with the hand treated as a point mass `h` at distance `r` from the joint. Sum each mass contribution about the elbow:

```text
inertia I       = m L² / 3 + h r²
mass moment M   = m L / 2 + h r
motor torque    = clamp(I θ̈ref + g M sin(θref) + K(θref − θ) + D(ωref − ω), ±24 N·m)
angular accel.  = (motor torque − (g M + force r) sin(θ)) / I
```

The controller compensates the reference gravity and acceleration, but not the unexpected force. `K = 17 N·m/rad`, `D = 1.45 √(K I)` and `g = 9.81 m/s²`. These are illustrative values. At the first active tick, copy both position and velocity. Update angular speed first and then angle using semi-implicit Euler at 240 Hz. Hard stops at 0° and 145° cancel outward velocity. They are not ligaments. The upper arm is fixed and receives no simulated recoil.

After release, keep integrating while fading the displacement from the clip with a quintic weight. The exported angular velocity includes the derivative of that weight. Once the weight reaches zero, stop integrating and resume exact playback. The export stores quaternion values and derivatives as glTF cubic-spline keys. This approach assumes no ongoing contact during recovery.

## Reuse and reproduce

- [Body](../src/anatomy/body.mjs) derives geometry landmarks and mass properties. [Skeleton](../src/anatomy/skeleton.mjs) generates meshes independently of motion.
- [Hinge](../src/physics/hinge.mjs) advances caller-owned state from torque. [Field](../src/physics/field.mjs) selects eligibility and timed force. Neither knows about rendering.
- [Clip](../src/motion/clip.mjs) samples sorted `[time, angle]` keys and blends recovery. [Lift](../examples/lift.mjs) composes the modules into the six-second scenario.
- [GLB](../src/io/glb.mjs) writes rigid parts and rotation takes in Node. [Bake](../tools/bake.mjs) uses the simpler study meshes, not the [workbench](workbench.md) display settings.

Run `node tools/lift-check.mjs` to check the 240 and 480 Hz lift, field scope, joint bounds, angle and speed at both handoffs, [oscillator convergence and cubic rotation export](references.md#solver-and-interchange-borrow-questions-not-implementations). This measures numerical sensitivity, not anatomical accuracy.

To print the lift measurements, run `node --input-type=module` from the project root with the following code on standard input. Expect 564 dynamic steps, about 68.85° at three seconds and less than 0.5° maximum difference between time steps.

```js
import { readFileSync } from 'node:fs';
import { recordLift } from './examples/lift.mjs';
const recipe = JSON.parse(readFileSync('examples/lift.json', 'utf8'));
const base = recordLift(recipe);
const fine = recordLift(recipe, 480);
const degrees = 180 / Math.PI;
const delta = base.reaction.angle.map((angle, frame) =>
  degrees * Math.abs(angle - fine.reaction.angle[frame]));
console.log(base.steps, degrees * base.reaction.angle[180], Math.max(...delta));
```

For a scope check, change just the actor ID or put its position outside the sphere. Expect zero dynamic steps and identical tracks. For a seam check, compare both angle and speed at frames 90 and 231 with the original clip under the default recipe. For an interchange check, run the [Khronos validator](https://github.com/KhronosGroup/glTF-Validator) on the generated GLB.
