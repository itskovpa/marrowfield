# 3D walking and balance

Build with `node tools/workbench.mjs` and open `out/walk.html` offline. The lab starts at rest on a level floor.

1. Click **Forward** and then **Turn left**. Watch the pressure marker move between the feet before each swing. Click **Stop** and watch the character finish the current step and brake.
2. Hold **W/S** to travel, **A/D** to turn or **Q/E** to sidestep. Combine directions to walk a curve or move diagonally. Clicking a direction toggles it. Drag to orbit and scroll to zoom.
3. **Reset** and try **Push chest** toward the left at 32 N·s with floor friction 0.85. Reset, disable recovery steps and repeat. Try a smaller push during a stride to see the landing change. Reset to stand after falling.
4. Switch between skin, muscles and skeleton. White tracks the simulated mass and its floor projection. Gold marks the center of pressure. Mint and orange show the left and right ground forces. The bar compares vertical loads in newtons. Distance integrates horizontal speed until a fall.

## How a step works

- [Foot planning](../src/motion/locomotion.mjs) keeps the current step and looks ahead up to four more. It integrates the divergent component of motion backward from a future support target using the nominal pendulum frequency `sqrt(g / height)`. This lets the body shift weight before lifting a foot. Turning changes successive landings. A late stop or reversal can add a braking step.
- [Support](../src/physics/support.mjs) takes the convex hull of rotated sole corners in the XZ plane. A forward step lands on the heel edge and rolls flat over 90 ms. Heel lift leaves the front edge at the toe pivot. The requested pressure point is projected into the hull and expressed as nonnegative weights. An airborne foot contributes no load.
- [Dynamics](../src/physics/centroid.mjs) integrate three linear and three angular velocities at 240 Hz. Gravity, a chest impulse and the forces at loaded corners change momentum. Each corner limits tangential force to friction times its normal load, including the traction used to turn. The nominal mass is 72.2 kg. The upright controller uses fixed approximate inertias and small-angle tilt dynamics.
- [Pose](../src/anatomy/walking.mjs) solves both hip–knee–ankle chains in world space with fixed segment lengths. Pelvis height is limited by leg reach. Trunk, head, arm swing, wrists and hand shape follow gait phase, speed or turning. Displayed muscle geometry follows the rig.
- A push can trigger a catch step from rest or redirect a moving foot. The lab [tumbles](../src/physics/tumble.mjs) after excessive tilt or separation from support. It freezes the joint pose and uses the lowest skin vertices in eight regions for rigid ground contact. Omitting the optional surface callback uses cheaper approximate probes.

## Recorded motion

Optionally run `node tools/mocap.mjs --download walk` before rebuilding. The [cycle extractor](../tools/walk-cycle.mjs) retargets the verified CMU 02_01 cache, samples frames 196–326 every five frames and removes end-to-start drift. The 26 looping samples drive pelvis, chest, head and bilateral arm channels. Feet and travel come from the controller. Reverse and sideways styles reuse the forward cycle with reduced influence. Without the cache, procedural oscillations supply those channels.

The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. See [source terms](mocap.md#source) before sharing.

The controller narrows straight steps and increases the spacing for a turn. In response to a sideways push it can redirect the first landing, revisit remaining momentum at toe-off and adjust the following step. A recovery foot can cross the midline after clearing the stance foot. The lab can still fall under the same impulse at different points in a stride.

The cycle includes chest and head roll. The lumbar and cervical chains distribute relative lateral bending so the pelvis, rib cage and skull can tilt independently. Each shoulder uses the captured shoulder-to-wrist angle corrected for the simulated elbow bend. A filtered speed estimate controls arm amplitude and advances the arms slightly at slower paces. The timing rule is empirical.

## Gait comparison

Run `node tools/gait.mjs --download` once. The existing [CMU loader](../tools/captures.mjs) checks each file's SHA-256 digest. Run `node tools/gait.mjs` to compare cached trials offline. Add `--detail` for signed wrist separation samples. Missing trials are reported and skipped offline. The calibration assertions run with the full calibration group and the 02_01 cycle. The additional takes never enter the workbench.

The comparison uses retargeted 120 Hz poses. It projects motion along each take's direction of travel and pairs successive maxima of absolute front-to-back ankle separation. These are repeatable gait events, not measured force contacts. Each step is sampled at 32 normalized phases. Left and right steps are sign-aligned after removing channel means. The report averages each trial equally.

- Calibration used 14 steps from 02_02, 07_01, 07_04 and the straight portion of 81_04 (frames 420–740). These informed tuning. The file for 07_12 ended mid-frame and was excluded.
- The separate test used nine steps from 08_01 and 08_04 after tuning. Both builds used the same target speed per trial, capped at 1.1 m/s. The retargeted test speeds were 1.68 and 1.11 m/s. The test measures resemblance at the available speeds, not exact replay or a population estimate.

| Error on the separate performer | a94f5b7 | Updated |
|---|---:|---:|
| Mean absolute step duration | 128 ms | 78 ms |
| Mean absolute ankle spacing across travel at peak separation | 77 mm | 23 mm |
| Fore-aft ankle separation RMS | 190 mm | 88 mm |
| Fore-aft wrist separation RMS | 331 mm | 183 mm |
| Left minus right knee bend RMS | 21.0° | 17.8° |
| Left minus right foot pitch RMS | 41.2° | 30.8° |
| Chest roll RMS | 3.75° | 2.22° |
| Head roll RMS | 2.56° | 0.84° |

For comparison with the earlier revision, extract its `src` and `tools/walk-cycle.mjs` into an ignored directory. Copy the current `tools/gait.mjs` and `tools/captures.mjs` into its `tools` directory. From the project root run that copy of the gait script with `--report-only` to report the old measurements without applying the new thresholds.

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

Run `node tools/walking.mjs`. Seven travel commands run for five seconds plus three seconds to settle at both 240 and 480 Hz. The checks cover momentum, friction, heel and toe support, alternating contacts, joint continuity, planted anchors, sampled skin depth, 26 diagonal stop times, recovery, failed balance and input during recovery. An additional 540 trials exercise stopping, entering turns and reversing at six speeds and 30 points in the stride. The timing sample excludes pose and drawing.

This is a reduced model on a level plane. The simulated mass is a proxy, independent of the detailed limb inertias. Planted feet have fixed anchors even at low friction, where the controller can lose traction and fall. There is no sliding-foot solver, uneven terrain, limb self-collision, articulated fall, automatic stand-up or muscle-driven locomotion. A stable trial alone cannot establish natural human timing. The [planar reach lab](balance.md) still handles joint torques and loaded reaches separately.
