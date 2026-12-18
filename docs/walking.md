# 3D walking and balance

Build with `node tools/workbench.mjs` and open `out/walk.html` offline. The lab starts at rest on a level floor.

1. Click **Forward** and then **Turn left**. Watch the pressure marker move between the feet before each swing. Click **Stop** and watch the character finish the current step and brake.
2. Hold **W/S** to travel, **A/D** to turn or **Q/E** to sidestep. Combine directions to walk a curve or move diagonally. Clicking a direction toggles it. Drag to orbit and scroll to zoom.
3. **Reset** and try **Push chest** toward the left at 32 N·s with floor friction 0.85. Reset, disable recovery steps and repeat. Try a smaller push during a stride to see the landing change. Reset to stand after falling.
4. Switch between skin, muscles and skeleton. White tracks the simulated mass and its floor projection. Gold marks the center of pressure. Mint and orange show the left and right ground forces. The bar compares vertical loads in newtons. Distance integrates horizontal speed until a fall.

## How a step works

- [Foot planning](../src/motion/locomotion.mjs) keeps the current step and looks ahead up to four more. It integrates the divergent component of motion backward from a future support target using the nominal pendulum frequency `sqrt(g / height)`. This lets the body shift weight before lifting a foot. Turning changes successive landings. A late stop or reversal can add a braking step.
- [Support](../src/physics/support.mjs) takes the convex hull of rotated sole corners in the XZ plane. Heel lift leaves the front edge at the toe pivot. The requested pressure point is projected into the hull and expressed as nonnegative weights. An airborne foot contributes no load.
- [Dynamics](../src/physics/centroid.mjs) integrate three linear and three angular velocities at 240 Hz. Gravity, a chest impulse and the forces at loaded corners change momentum. Each corner limits tangential force to friction times its normal load, including the traction used to turn. The nominal mass is 72.2 kg. The upright controller uses fixed approximate inertias and small-angle tilt dynamics.
- [Pose](../src/anatomy/walking.mjs) solves both hip–knee–ankle chains in world space with fixed segment lengths. Pelvis height is limited by leg reach. Trunk, head, arm swing, wrists and hand shape follow gait phase, speed or turning. Displayed muscle geometry follows the rig.
- A push can trigger a catch step from rest or redirect a moving foot. The lab [tumbles](../src/physics/tumble.mjs) after excessive tilt or separation from support. It freezes the joint pose and uses the lowest skin vertices in eight regions for rigid ground contact. Omitting the optional surface callback uses cheaper approximate probes.

## Recorded motion

Optionally run `node tools/mocap.mjs --download walk` before rebuilding. The [cycle extractor](../tools/walk-cycle.mjs) retargets the verified CMU 02_01 cache, samples frames 196–326 every five frames and removes end-to-start drift. The 26 looping samples drive pelvis, chest, head and bilateral arm channels. Feet and travel come from the controller. Reverse and sideways styles reuse the forward cycle with reduced influence. Without the cache, procedural oscillations supply those channels.

The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. See [source terms](mocap.md#source) before sharing.

## Game integration

With an existing rig, use the same fixed-step simulation without the workbench. Pass a cycle from the build or use `null`.

```js
import { locomotion } from './src/motion/locomotion.mjs';
import { fallSurface, walkingFrames } from './src/anatomy/walking.mjs';

const cycle = null;
const state = locomotion(rig.body, 240, fallSurface(rig, cycle));
state.steer(0.9, 0.4, 0);
for (let tick = 0; tick < 240; tick++) state.step();
const frames = walkingFrames(rig, state, cycle);
```

Advance once per `state.dt` seconds and pose at display frequency. At the initial heading +X is left, +Y up and +Z forward. `steer(forward, turnRate, lateral)` requests local travel in nominal m/s and positive left turn in rad/s. Step distances scale with body size. Rates are bounded and actual speed varies. Call `steer(0)` to stop. `push(x, z)` takes world-space impulses in N·s. The UI rotates its directional pushes by the current heading. Read `state.mass`, `state.support.points`, `state.feet` and `state.fallen` each tick.

## Checks and boundaries

Run `node tools/walking.mjs`. Seven travel commands run for five seconds plus three seconds to settle at both 240 and 480 Hz. The checks cover momentum, friction, toe support, alternating contacts, joint continuity, planted anchors, sampled skin depth, 26 stop times, 25 reversal times, recovery, failed balance and input during recovery. The timing sample excludes pose and drawing.

This is a reduced model on a level plane. The simulated mass is a proxy, independent of the detailed limb inertias. Planted feet have fixed anchors even at low friction, where the controller can lose traction and fall. There is no sliding-foot solver, uneven terrain, limb self-collision, articulated fall, automatic stand-up or muscle-driven locomotion. A stable trial alone cannot establish natural human timing. The [planar reach lab](balance.md) still handles joint torques and loaded reaches separately.
