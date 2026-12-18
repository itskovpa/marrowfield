# Balance lab

Run `node tools/workbench.mjs` and open `out/balance.html`. This is a separate live controller for the existing proxy character. It does not replace the authored stride, force-driven lift or captured clips.

## Try it

1. At the defaults, press **Push forward** once. The chest receives 32 N·s. The character should step and settle. Reset, switch off **Allow recovery steps**, then use the same push. The character should fall.
2. Reset, enable steps and drag the amber target down and forward. Watch the knees, hips, free arm and head. Arrow keys move the focused target by 25 mm. **Release** brings the arm back. Switch hands or change the attached load. Far targets remain out of reach.
3. Disable **Active balance**. There is no fixed pelvis or prescribed standing trajectory to keep the body up. Reset restores the upright state and enables control, retaining environmental settings, load, selected joint exclusion and stepping choice.
4. Reduce friction, change gravity, disable one drive or move the floor. The belt runs backward at 0.36 m/s for 0.55 s. Gravity is in m/s². The impulse acts at the selected segment center or selected palm, in the forward/backward direction.

The mint point is the segment mass average. Its vertical line is not a force. Arrows show the normal impulses at the four primary support sites divided by the tick duration, capped visually. Ground force includes all contacts, including those from a fall. The amber point is the palm proxy. IK error measures its distance to the target in the forward–vertical plane, not fingertip error or grip strength. The camera offsets the two sides slightly for visibility.

## Controller and integration

- [Body](../src/anatomy/standing.mjs): 13 rigid links, with absolute pitch angles and free hip translation in +Z forward and +Y up. The nominal 1.76 m body weighs 72.2 kg. Masses, inertias, angle limits, torque caps and collision probes are engineering estimates. The selected forearm includes the attached point mass by recomputing its centroid and inertia. Changing the slider is a parameter edit, not a momentum-conserving pickup.
- [Mechanics](../src/physics/planar.mjs): assemble a coupled mass matrix from link center Jacobians and rotational inertia. Include gravity and centripetal acceleration. Factor once per fixed tick, then reuse the factor for applied forces, impulses, joint stops and contacts. Fourteen sequential impulse passes enforce one-sided normal reactions and friction limited by the normal impulse. Integrate velocity before position. Floor contacts, not the controller, apply the external support forces.
- [Coordination](../src/motion/balance.mjs): solve two-link leg and active arm targets, shift the pelvis toward a supported center of mass, repeat up to six times and coordinate trunk, head and free arm. Estimate the recovery point from angular momentum about the ground beneath the center of mass. When it leaves support, plan a bounded swing for the trailing foot. This is a heuristic, not a guarantee of balance. Count a footfall only after contact.
- [Joint control](../src/physics/posture.mjs): request damped tracking accelerations, estimate the resulting pressure point, and correct the acceleration for rotation about a support edge when necessary. Subtract the estimated ground wrench to obtain joint demands. Only equal and opposite, limited motor torques enter the forward solve. Ground impulses are solved independently. No muscle forces are added to these torques.
- [Display](../src/render/balance.mjs): the same pose drives the existing 3D skeleton, muscle paths and continuous skin. The lab uses hinge knees rather than adding the editor's visual knee glide on top of the simulated joint. A bounded arm correction accounts for the detailed shoulder and forearm offsets when mapping to the rendered palm. It does not pull the simulated body toward the target.

For another scene, create `balanceController(body)` once. Set `state.target = { z, y }` in metres and `state.reaching = true`. Advance with `state.step()` at `state.dt` (default 1/240 s). Use `state.push(impulseNs)` for a chest impulse. Read `state.model.com`, `state.model.contacts` and `state.drive.torques` without a renderer; use `standingFrames(rig, state)` at display frequency. The lab caps render catch-up at 80 ms. The displayed cost excludes drawing.

## Recorded timing

Optionally run `node tools/mocap.mjs --download reach` before rebuilding. The [fitter](../tools/reach-timing.mjs) uses the hash-checked CMU 15_06 take. It samples two forward reaches at zero-based keys 88–200 and 925–1037, normalizes each angular excursion and averages nine samples per channel for chest, head, upper arm and forearm. The same timing curves shape both sides over a chosen 0.82 s interval; the controller still solves for the actual target and can fail. The built lab needs no capture files. Without the cache it uses smooth procedural timing and says so.

This is a small fitted timing prior, not a learned locomotion or general reaching policy. [CMU data and credits](mocap.md#source): the data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. Keep raw captures and generated outputs out of Git.

## Checks and boundaries

Run `node tools/balance.mjs`. Checks include airborne acceleration, standing weight, no root motor force or net motor moment, bounded friction impulses, loaded and unloaded reaches, unachievable targets, belt motion, overpowered balance and paired trials with and without a step. The optional profile must change intermediate forearm motion. This does not demonstrate a perceptual improvement over the source recording.

At 240 and 480 Hz, +32 and −30 N·s chest impulses recover in one step on the default surface. Settled center positions agree within 2 mm. At 240 Hz the +32 trial lifts the stepping sole about 48 mm and the other sole drifts up to 5.6 mm. Sampled worst skin penetration at 60 Hz is 8.9 mm with control off, 7.1 mm with stepping off and 2.8 mm in the recovery. The explicit floor check is separate from checking the contact probes. It is not continuous collision detection.

The default target is 0.65 m forward and 1.18 m high. On each side the settled rendered palm misses it by about 1.5 mm unloaded and 10.5 mm with 4 kg attached. These are endpoint tests, not anatomical accuracy. On an i7-14700KF with Node 26.13.1 a local run over 600 frames gave 0.207 ms median and 0.230 ms p95 for four physics steps without rendering. Re-measure on the target hardware.

This reach controller is planar. The separate [3D walking lab](walking.md) handles sideways motion, yaw, support polygons, lateral weight transfer and [getting up after a fall](walking.md#floor-practice). Uneven ground, self-collision, free objects and finger contacts remain open. Floor probes can miss local geometry. The older tissue experiments still use separate inertias.
