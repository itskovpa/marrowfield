# 3D walking and balance

Build with `node tools/workbench.mjs` and open `out/walk.html` offline. The lab starts at rest on a level floor.

## Muscle balance

The lab starts in **Muscle drive** with [Match locomotion](stride-training.md#matching-the-earlier-movement). Select **Original muscle gait** to compare at the same target speed. The change takes effect after braking. Press **K** to switch to the earlier Locomotion controller or back. Switching controllers resets the trial. The floating pelvis has no support anchor. Eight sole points and additional body probes can contact the plane. The center of mass comes from 15 moving segments.

- Tap **W** to walk, **R** to run or **Space** to brake. Allow time for the weight transfer before the first step. Switching gaits or changing the active speed queues a stop and restart. The character keeps its position and momentum throughout. **Reset** starts over.
- Start at 0.8 m/s walking or 1.65 m/s running, full strength and 0.85 friction. The wider speed sliders are for experiments. The footer shows instantaneous speed and loaded feet. The Motion panel measures each complete step between load transfers. It reports mean speed, cadence, horizontal distance travelled by the center of mass, maximum bend of either knee and total time with zero contact impulse at every body probe.
- **Peak sole load** shows the greatest combined vertical force on both soles in the previous step, divided by body weight. At the default speeds, expect about 51 cm per walking step and 54 cm per running step after acceleration. [Compare the measured landings](stride-training.md#longer-steps-and-cushioned-landings).
- At the default run speed, watch the [trailing heel lift](stride-training.md#heel-lift-and-braking) build over several steps. The arriving foot tips toes-up, then rolls flat while the knee bends. Braking takes an extra step near this speed. A fresh request just after braking still allows 0.85 s for the body to settle.
- Set friction to zero while running. The legs can keep moving as the runner falls and slides. Restore friction and reset before repeating. The **Stress test** panel can replay the same random inputs in standing, walking or running trials.

- **L** bends both knees or returns to standing. Compare left knee torque before and during the hold. **U** cuts excitation to every group. Tension decays and passive stretch can still produce force.
- **Joint drive** selects one of 32 axes. In standing the slider requests a relative angle in degrees. During strides a leg request biases the foot controller relative to the resting angle. In Match locomotion a manual upper-body angle replaces that axis of the reference. The other axes keep following the stride. **Disable pair** interrupts both opposing drives on that axis. Selecting another axis clears the request and restores the previous pair.
- **Push 15 N·s** and **Push 45 N·s** apply forward force to the chest for 100 ms. At full drive and 0.85 friction the example body recovers from the first and braces with its arms in the second. Try **Inspect** for foot forces or segment momentum. The white dot tracks mass and gold tracks loaded sole pressure.
- **Stress test** applies moves, pushes and repeatable random sequences to all 15 segments. **M** requests temporary joint motion, **F** applies force, **N** toggles random input and **[ / ]** cycle targets. **P** pauses. **0** resets posture and clears Relax and the angle override. Friction, strength and pair selection persist to allow paired trials.

The [force controller](movement-control.md#muscle-driven-stance) handles stance, knee bends, disturbances and bracing. [Stride recruitment](stride-training.md) adds straight-line travel on level ground. Switch back to Locomotion for turning, obstacle courses, recovery steps and practice. These modes start separate trials. The anatomical surface follows the solved major segments. Small bones and relaxed fingers inherit their poses.

## Locomotion

Switch to **Locomotion** with **K** first.

1. Click **Walk** and then **Turn left**. Watch the pressure marker move between the feet before each swing. Click **Stop** and watch the character finish the current step and brake.
2. Hold **W/S** to travel, **A/D** to turn or **Q/E** to sidestep. Combine directions to walk a curve or move diagonally. Clicking a direction toggles it. Drag to orbit and scroll to zoom.
3. **Reset** and try **Push chest** toward the left at 32 N·s with floor friction 0.85. Reset, disable recovery steps and repeat. Try a smaller push during a stride to see the landing change. Choose **Get up** after falling.
4. Switch between skin, muscles and skeleton. White tracks the simulated mass and its floor projection. Gold marks the center of pressure. Mint and orange show the left and right ground forces. The bar compares vertical loads in newtons. Distance integrates horizontal speed until a fall.

5. Toggle **Adaptive running** and choose **Replay side push** to repeat the same late push. Under **Momentum** select a region to see its mass and momentum. The mint arrow shows velocity. The running readout shows the requested swing target adjustment and the fraction of available traction used in stance.

See [movement control](movement-control.md) for the human and robot research, the paired trials and the limits of the model.

## Stress test

The stage stays visible as the side panel scrolls. Narrow screens put the controls below the stage. **Motion** sets speed, grip and playback rate. **Stress test** adds disturbances and obstacles. **Practice** contains acrobatics and floor exercises. **Inspect** includes momentum, pressure and the original chest push.

| Keys | Action |
|---|---|
| W / S, A / D, Q / E | Walk forward or back, turn, sidestep |
| R, J | Run, request a running jump |
| Space or Escape, P, 0 | Stop travel, pause or resume, reset the scene |
| [ and ], M, F | Cycle targets, move the selected part, push at its center |
| N | Toggle random movements and pushes during the current run or walk |
| H, B, X | Place a hurdle, place a block, clear the course |
| 1 through 6 | Two-foot jump, handstand, left hop, right hop, front flip, backflip |
| L, G | Lower into the selected floor pose, get up |

Try these experiments on the default body.

1. Click **Run**, select **Trunk** and move left. Watch the white center marker and the lean readout. Repeat with **Balance strength** at zero. The strength slider controls the upright torque available during support. The gait and leg targets remain active. A large enough push to the head can cause a fall even at full strength.
2. Select **Left hand** and apply a forward push during a running jump. The arrow shows the input direction. A push delivers an external impulse in N·s. A move changes joint targets for 240 ms with a damped return. Excursion is a fraction of a region-specific range. A leg movement waits briefly for swing and respects a planted foot.
3. Use **New trial** to start a randomized walk or run from rest on a clear course. **Replay trial** restores the seed, gait, speed and excursion. Keep grip and balance strength unchanged to reproduce it, or vary one to test recovery. Random pushes use the trial intensity with a maximum of 21 N·s. The push impulse slider sets manual pushes. The sequence pauses during falls and practice. Reset clears obstacles and the running sequence.
4. Reset, place a hurdle 3.55 m ahead and run at 2.7 m/s. Repeat with a block, then switch off **Look ahead and react** and repeat. The panel counts individual contact impulses, including sustained contact. A clear path lets the runner resume after braking. Space or Escape cancels the travel request.

## How a step works

- [Foot planning](../src/motion/locomotion.mjs) keeps the current step and looks ahead up to four more. It integrates the divergent component of motion backward from a future support target using the nominal pendulum frequency `sqrt(g / height)`. This lets the body shift weight before lifting a foot. Turning changes successive landings. A late stop or reversal can add a braking step.
- [Support](../src/physics/support.mjs) takes the convex hull of rotated sole corners in the XZ plane. A forward step lands on the heel edge and rolls flat over 90 ms. Heel lift leaves the front edge at the toe pivot. The requested pressure point is projected into the hull and expressed as nonnegative weights. An airborne foot contributes no load.
- [Dynamics](../src/physics/centroid.mjs) integrate three linear and three angular velocities at 240 Hz. Gravity, a chest impulse and the forces at loaded corners change momentum. Each corner limits tangential force to friction times its normal load, including the traction used to turn. The nominal mass is 72.2 kg. The upright controller uses fixed approximate inertias and small-angle tilt dynamics.
- [Pose](../src/anatomy/walking.mjs) solves both hip–knee–ankle chains in world space with fixed segment lengths. Pelvis height is limited by leg reach. Trunk, head, arm swing, wrists and hand shape follow gait phase, speed or turning. Displayed muscle geometry follows the rig.
- A push can trigger a catch step from rest or redirect a moving foot. The lab [tumbles](../src/physics/tumble.mjs) after excessive tilt or separation from support. [Bracing](../src/motion/brace.mjs) changes the joint pose during the fall. The solver refreshes the lowest skin vertices in eight regions, limits friction and damps rolling after contact. Shape corrections move the body clear of the floor without injecting bounce velocity. Omitting the surface callback retains the cheaper rigid fallback.

## Running and jumping

Click **Run** to toggle it or hold **R**. Steer with **A/D**. Press **J** or choose **Running jump** to take the next suitable push-off and return to running. From rest this adds a run-up. **Stop** brakes over successive ground contacts. The **Two-foot jump** button in the next section still requests a standing jump.

Change **Walk speed** (0.1–2.2 m/s) and **Run speed** (1.5–8 m/s) while moving. For a direct comparison set both to 1.8 m/s. The sliders request nominal forward speeds. The footer shows instantaneous horizontal speed. Step average measures horizontal path length per completed step, including side-to-side motion. Cadence counts steps per minute and foot contact measures the last uninterrupted stance. Playback speed changes only the display clock.

The [runner](../src/motion/running.mjs) enters at double support. Use `state.steer(speed, turnRate, lateral, 'walk')` or `'run'` for an explicit gait. Omitting the last argument selects running above 1.4 nominal m/s. Sprinting shortens stance and widens turns. Walking limits stride length and brakes before turns. Backward and lateral motion use separate lower limits. At the default 2.7 m/s a step lasts 0.35 s, including about 0.117 s of flight. A running jump at that speed extends the stance to 0.275 s and targets a 0.45 s flight. At 9.81 m/s² and default size this gives 1.215 m of horizontal travel and about 0.248 m of rise from toe-off. Returning to a walk currently brakes through a stop.

During stance a cubic height target determines a linear normal load. Horizontal braking, acceleration and changes of direction share the available friction. Unmet velocity accumulates as stance-foot slip. Beyond 7 cm at default scale the controller hands off to the fall solver. In flight, only gravity and explicit external impulses change linear momentum. Steering commands take effect on a subsequent contact. Tilt stabilization and yaw use a reduced controller. Knee lift, heel recovery, arm swing and trunk rotation are procedural. The stride period, flexed elbows and forward lean use [CMU](mocap.md#source) run 02_03 as a reference.

Keep **Run** active and drag **Floor friction** to zero. A planted foot must brake before it propels the next stride, even at constant average speed. At each stance tick, compare the remaining velocity changes through midstance and toe-off with the available friction times the remaining normal impulse per kg. If that lower bound exceeds the budget, a stationary runner stays put and a moving runner loses support. A jump already in flight continues to touchdown. A queued jump is cancelled on loss of grip. While sliding, a queued or automatic get-up waits for ground forces to slow the body.

In game code call `state.steer(2.7, turnRate)`, then `state.jump()` to queue a leap. The latter returns false for a duplicate, zero friction or when no run is requested. The recovery controller also routes `state.practice('jump')` into that queue while running. Inspect `state.running?.airborne`, `state.running?.jumping`, `state.running?.slip` (m), `state.runBlocked` and `state.lostGrip`. The latter persists through the fall until reset or recovery.

## Jumps and acrobatics

Choose a move under **Jumps & acrobatics**. Travel stops before takeoff. With sufficient grip the character finishes facing the same way at the new location. **Playback speed** changes the clock for the entire lab, preserving the fixed physics step. Pause to orbit an inverted pose or inspect the skeleton. Reset cancels the move.

| Button | `state.practice` argument | Motion at default height and gravity |
|---|---|---|
| Two-foot jump | `'jump'` | Countermovement and arm swing, 0.56 s of flight, 0.14 m forward |
| Hop on left / right | `'hopLeft'`, `'hopRight'` | Weight shift, opposite knee lift and 0.27 s of flight, landing on the takeoff leg |
| Handstand | `'handstand'` | Split kick, about 2.8 s on the palms, controlled descent |
| Front flip | `'frontFlip'` | Forward tuck and extension, 0.62 s of flight, 0.94 m forward |
| Backflip | `'backFlip'` | Arm swing, backward tuck and opening, 0.60 s of flight, 0.86 m backward |

Use the [recovery controller](../src/motion/recovery.mjs) described below. During a move, `state.aerial` supplies the name, normalized progress and current support. For direct sampling, pass a rig and its local forward-facing standing frames to [aerialMotion](../src/motion/aerial.mjs). Its `sample(seconds)` returns joint frames, phase and support. The controller places those frames at the player's heading and caches each routine until gravity changes.

The [motion profiles](../src/motion/acrobatics.mjs) use continuous pitch angles so a full turn survives interpolation. The toe stays planted through heel lift. At takeoff and landing a small linear solve adjusts thigh, shin and foot angular rates to match sagittal center velocity. During handstands the lead toe and palms exchange support where their heights meet. The wrists rotate around the shoulder centers to keep the hands at a fixed width. Fingers spread and the thumbs open before contact.

The [flight model](../src/physics/flight.mjs) estimates the whole-body center from 15 weighted regions. It solves launch velocity from the chosen travel, duration and grounded endpoint poses. Under constant gravity the center follows a parabola while the pelvis moves relative to it. The direct flip sampler estimates transverse angular momentum over 72 intervals. The live controller also solves [three-axis rotation](../src/physics/air-turn.mjs) including segment spin over fully airborne intervals. A tight tuck rotates faster than an open pose. Durations scale with the square root of relative body height divided by relative gravity.

**Reference motion.** The curves are hand-tuned. CMU 02_04 (frames 15–265) and 49_02 (1008–1076) at 120 Hz informed the jump and left hop. The right hop mirrors that pattern. At 60 Hz, 87_04 (94–181) informed the backflip and 88_02 (680–820) the split entry to a handstand on a raised platform. The front flip is authored. The model uses a level floor and replaces noisy foot rotations, platform height and hand placement. Inspect zero-based source windows with `node tools/acrobatics-reference.mjs --download` once and omit the flag for cached runs. The tool prints source heights and projected retargeted angles at 20 Hz. See [CMU credit and terms](mocap.md#source).

**Traction experiment.** Repeat a front flip at floor friction 0.85, 0.10 and 0, resetting between trials. Then start at 0.85 and set friction to zero while airborne at quarter speed. The travelling flips require horizontal impulse at launch and braking on landing. Removing friction in flight preserves the current velocity until touchdown. A frictionless plane can still supply vertical impulse and an off-center normal force can produce torque.

The [contact solver](../src/physics/traction.mjs) plans a horizontal proxy path between pose samples at phase boundaries. It estimates the normal impulse per kg for a stance phase as gravity times duration plus the change in vertical velocity. It distributes that budget uniformly over the phase. Each tick limits the magnitude of the horizontal velocity change to friction times the normal impulse per kg. Ticks crossing a contact boundary split there. Flight gets zero budget. The difference from the requested path translates the pose, preserving any slide. Excessive slip, missed launch velocity or residual speed after settling trigger a fall with the current momentum. Inspect `state.aerial.contact` for slip components (m), velocity errors (m/s), horizontal acceleration and normal load per kg (m/s²).

Run `node tools/acrobatics.mjs` to check flight acceleration, continuity at toe contact, turn direction, estimated momentum, palm and toe drift, skin clearance, mirrored hops and the return to walking at 240 and 480 Hz. At 60 Hz on the default rig the sampled skin reached less than 0.02 mm below the plane. The direct pose sampler gives an ideal trajectory. Use the controller to test grip. Grounded joint poses, vertical and angular targets and handstand balance remain prescribed. The reduced contact model tests horizontal feasibility. It does not derive takeoff spin from individual ground forces or solve muscle torques. The routine suspends the walking force display and rejects pushes during execution.

## Floor practice

Select **Squat**, **Half kneel**, **Lie down**, **Face down**, **On side** or **On back**. **Go down** stops walking and lowers the character. The pose holds until **Get up**. Use **Reset** to interrupt. After losing balance you can queue **Get up** during the fall or enable **Get up after a fall**. After at least 1.6 seconds of falling the controller chooses a route from the current pelvis orientation. The landing side can differ from the original push direction.

For optional recordings run `node tools/recovery.mjs --download`, then `node tools/workbench.mjs`. The [extractor](../tools/floor-clips.mjs) verifies CMU files, trims long holds and keeps every fifth frame at 24 Hz. Ranges are inclusive zero-based samples in the original 120 Hz takes.

| Route | CMU trial | Samples |
|---|---|---|
| Face down | 140_01 | 120–575 |
| Side | 140_03 | 75–750 |
| Back | 140_08 | 65–675 |
| Lie down and rise | 113_08 | 75–530 down, 1210–1665 up |

The three isolated get-ups play in reverse for a deliberate descent. A real fall uses the bracing controller, then the forward get-up. Squats and half kneels are procedural. Each missing recording has a procedural fallback. The [pose adapter](../src/anatomy/posture.mjs) removes the right-side reflection for quaternion interpolation and rebuilds the joint anchors at the rig's segment lengths. Get-ups align the starting pose with the fallen character and return control at the new location. The low pose uses a skin-based floor adjustment. Hand and foot contacts can slide during playback.

Use `recoveryController(rig, cycle, clips)` from [recovery.mjs](../src/motion/recovery.mjs) for the combined interface. Its fixed-step and display API matches locomotion. Use `state.practice('kneel')`, wait for `state.getUpReady()`, then call `state.practice('rise')`. Other routes are `squat`, `front`, `back`, `side` and `lie`. Set `state.autoRise = true` for automatic recovery after a fall. While `state.busy()` is true the practice controller owns movement. Use `state.reset()` to return immediately to the start.

In Locomotion the character uses a single dynamic body with an articulated surface in a fall. Bracing and rising specify joint motion. They do not solve individual joint torques or muscle contractions. The muscle layer displays posed anatomy. The walking lab suspends foot loads during practice and get-ups.

## Recorded motion

Optionally run `node tools/mocap.mjs --download walk` before rebuilding. The [cycle extractor](../tools/walk-cycle.mjs) retargets the verified CMU 02_01 cache, samples frames 196–326 every five frames and removes end-to-start drift. The 26 looping samples drive pelvis, chest, head and bilateral arm channels. Feet and travel come from the controller. Reverse and sideways styles reuse the forward cycle with reduced influence. Without the cache, procedural oscillations supply those channels.

The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. See [source terms](mocap.md#source) before sharing.

The controller narrows straight steps and increases the spacing for a turn. In response to a sideways push it can redirect the first landing, revisit remaining momentum at toe-off and adjust the following step. A recovery foot can cross the midline after clearing the stance foot. The lab can still fall under the same impulse at different points in a stride.

The cycle includes chest and head roll. The lumbar and cervical chains distribute relative lateral bending so the pelvis, rib cage and skull can tilt independently. Each shoulder uses the captured shoulder-to-wrist angle corrected for the simulated elbow bend. A filtered speed estimate controls arm amplitude and advances the arms slightly at slower paces. The timing rule is empirical.

## Gait comparison

Run `node tools/gait.mjs --download` once. The existing [CMU loader](../tools/captures.mjs) checks each file's SHA-256 digest. Run `node tools/gait.mjs` to compare cached trials offline. Add `--detail` for signed ankle, wrist, knee and foot samples. Missing trials are reported and skipped offline. The calibration assertions run with the full calibration group and the 02_01 cycle. The six comparison takes never enter the workbench.

The comparison uses retargeted 120 Hz poses. It projects motion along each take's direction of travel and pairs successive maxima of absolute front-to-back ankle separation. These are repeatable gait events, not measured force contacts. Each step is sampled at 32 normalized phases. Left and right steps are sign-aligned after removing channel means. The report averages each trial equally.

- Calibration used 14 steps from 02_02, 07_01, 07_04 and the straight portion of 81_04 (frames 420–740). These informed tuning. The file for 07_12 ended mid-frame and was excluded.
- The separate test used nine steps from 08_01 and 08_04 after initial tuning. The retargeted test speeds were 1.68 and 1.11 m/s. The previous builds capped target speed at 1.1 m/s. The current controller allows 1.4 m/s straight ahead and slows for turns. These results include the change of speed. They measure resemblance at the available speeds, not exact replay or a population estimate.

| Error on the separate performer | a94f5b7 | beb02fd | Current |
|---|---:|---:|---:|
| Mean absolute step duration | 128 ms | 78 ms | 53 ms |
| Mean absolute ankle spacing across travel at peak separation | 77 mm | 23 mm | 23 mm |
| Fore-aft ankle separation RMS | 190 mm | 88 mm | 69 mm |
| Fore-aft wrist separation RMS | 331 mm | 183 mm | 180 mm |
| Left minus right knee bend RMS | 21.0° | 17.8° | 16.3° |
| Left minus right foot pitch RMS | 41.2° | 30.8° | 18.4° |
| Chest roll RMS | 3.75° | 2.22° | 2.20° |
| Head roll RMS | 2.56° | 0.84° | 0.85° |

To reproduce beb02fd, extract its `src` and `tools` directories into an ignored directory. For a94f5b7, use its `src` and `tools/walk-cycle.mjs` with the benchmark and capture loader from beb02fd. Keep the 1.1 m/s limit in that historical benchmark. From the project root run the extracted `tools/gait.mjs` with `--report-only` so it uses the shared cache and skips calibration assertions.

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

Run `node tools/walking.mjs`. Eight travel commands run for five seconds plus three seconds to settle at both 240 and 480 Hz. The checks cover momentum, friction, heel and toe support, alternating contacts, joint continuity, planted anchors, sampled skin depth, 26 diagonal stop times, recovery, failed balance and input during recovery. An additional 810 trials exercise stopping, entering turns and reversing at nine speeds and 30 points in the stride. The timing sample excludes pose and drawing.

At 60 Hz the guard measures the peak absolute second difference of hip height and fore-aft knee position after two seconds of walking. At 0.9 m/s with the CMU cycle the hip result was 12.03 mm in beb02fd and 1.67 mm after smoothing. The controller starts to flex before landing, blends leg reach limits and keeps ankle rotation continuous through toe-off. A separate check verifies that planted pivots stay fixed.

Run `node tools/recovery.mjs` for floor contact, four push directions, pose changes during falls, six low poses and their return to walking. Cached and fallback routes run separately when recordings are present.

Run `node tools/running.mjs` to check alternating stance, per-contact friction, ballistic flight, pose continuity, floor clearance, walking transitions and 240/480 Hz agreement. Both flips repeat on the same controller with dry, low and zero grip and with grip removed in flight. Remove grip at every tick across a stride, jump and landing. Repeat with Run held, Stop requested, a queued or new jump and automatic recovery.

Run `node tools/momentum.mjs` to check the [rig-aware controller](movement-control.md#reuse-and-checks) at 240 and 480 Hz. This is the path used by the lab. It uses limb motion to estimate inertia for chest pushes, adjust trunk and foot placement during running and correct airborne rotation. The lighter `locomotion` example above retains a single mass with fixed inertias.

Locomotion uses a level plane, estimated mass distributions and prescribed joint motion. Walking retains fixed planted anchors even at low friction. Running and acrobatics allow sliding. Uneven terrain and self-collision remain open. The [planar reach lab](balance.md) still handles joint torques and loaded reaches separately.
