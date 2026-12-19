# From one elbow to an interactive world

## First decision: one body, multiple ways to move it

**Current movement priority:** [retarget recorded performances](mocap.md) directly. Do not block movement on solving muscle recruitment. Anatomy and contact validation remain separate gates.

Start with a **vertical slice through one joint**, not a whole-body soft-tissue solver. Build an adjustable skeletal scaffold for scale and context. Take one elbow through the entire process, then reuse the successful parts on the knee, shoulder, spine and hands. A hinge is a deliberately incomplete model, cheap enough to derive and debug. It cannot represent the complete elbow or forearm.

The first scene is a repeatable lift. Play a recorded curve, add a downward force at the hand midway, let the arm yield, then recover to exactly the original motion. Compare the loaded and unloaded takes on the same timeline. If the wrist jumps, the hinge gains energy at rest, or recovery changes the rest of the pose, stop there. Extra anatomy will make these problems harder to diagnose.

## Architecture

```text
body recipe ──> compiled rest skeleton, local frames, attachment landmarks
                       │                          │
                  clip tracks                 physical model <── scoped fields
                       └──────── pose authority ────────┘
                                      │
                    shared pose + velocities + contacts
                          ├──> recorder / interchange
                          └──> tissue deformation ──> renderer / editor
```

Keep the dependencies one-way. The body describes structure, not the playback policy. The solver consumes parameters and forces, not world names. The editor edits recipes and displays results; it must not be required to reproduce them. Use metres, kilograms, seconds, radians and a right-handed frame (+Y up, +Z anterior). Store rotations locally; convert only at import/export boundaries. Physical and visual detail share stable anatomical IDs, not matching triangle indices.

**Provisional engineering choices:** use plain ES modules for the first offline generator and numerical experiments, with no runtime packages or engine lock-in. Export glTF binary for inspection. This does not select the final platform, renderer or simulation language. Reconsider a native or WebAssembly kernel only if a measured hot loop warrants it. Implement the mechanics, not an operating system, asset standard or graphics driver.

## Gates in build order

| Gate | Deliverable | Evidence required to advance |
| --- | --- | --- |
| 0 · Motion experiment | Procedural skeleton proxy, editable proportions, one driven hinge, reference clip, localized load, baked 3D output. | Repeatable export, bounded joint, physical response in the expected direction, continuous handoff, valid asset. |
| 1 · Bones and editor | A rotatable anatomy workbench. Select a bone, edit paired dimensions, inspect landmarks and local axes, scrub, compare and save a recipe. Detail humerus, radius, ulna and hand first; separate pronation/supination from flexion. | Reopen the recipe with the same landmarks and motion. Test mirrored builds, extreme proportions, joint alignment and surface clearance from three views. |
| 2 · Passive joint | Add articular contact, capsule and ligament bundles between measured landmarks. Model slack, tension-only elastic response and damping; keep conservative hard stops as a safety net. | Plot passive torque against angle. Check slack fibers never push, loaded fibers resist stretch, and halving the time step converges. |
| 3 · Active tissue | Add flexor/extensor paths, tendon compliance, wrapping and activation dynamics. Derive torque from signed moment arms and tension. Replace the temporary servo; do not stack both controllers. | Compare path-length derivatives with geometric moment arms, then reproduce an unloaded lift, loaded hold and controlled release without unphysical energy gain. |
| 4 · Envelope | Couple fascia and sliding connective layers to the moving anatomy; add volume-preserving muscle bulge, subcutaneous tissue and a separate skin surface. Bake lower-cost deformation approximations. | No visible penetration or abrupt volume collapse at flexion extremes. Measure surface error against the detailed solve before accepting the approximation. |
| 5 · Whole character | Generalize to joint families, root balance, foot contacts, IK, grasping and bilateral coordination. Retarget recorded actions to new proportions. Bake reusable actions with event markers. | Pick up, carry and set down a prop of varying mass. Feet stay planted, the prop receives equal and opposite reactions, and the controller can fail gracefully. |
| 6 · World slice | A small seeded terrain patch, physical materials, a slope, a movable prop and a timed field. Generate render and collision surfaces from one source. Add streaming, vegetation, lighting and material detail after contact works. | Rebuild from seed + recipe version + edits. No contact gaps at chunk boundaries. Repeat the carry action across a field boundary with no permanent parameter mutation. |
| 7 · Reuse | A second scene consuming the same packages through public APIs, with no editor or game-specific imports. | Profile representative crowds and hero interactions on target hardware. Ship versioned recipes, replay fixtures, migration notes and a reusable example. |

These are gates, not calendar estimates. Do not call proxy geometry anatomically accurate. Before detailed anatomy, record the source, units, coordinate transforms, population assumptions, uncertainty and redistribution terms of every external measurement. Prefer derived parameters or original assets; do not put unlicensed scans or identifiable data in this repository.

**Gate 1 now:** the [workbench](workbench.md) has a 206-bone proxy rig. Default rest, 72 stride samples and 82 bilateral shoulder and knee poses pass the mesh crossing check, as do the separate bilateral 5° elbow sweeps. This is skeletal coverage, not a gait solver or completion of gate 5. Combined poses and edited proportions can still cross. [Whole-arm registration](references.md#whole-arm-registration) found that fitting shaft centers alone can degrade elbow alignment even when surfaces do not cross. The candidate remains offline. Obtain independent orientation and landmark measurements before using these surfaces for contact or treating projected attachments as anatomical locations.

**Optional gate 1 profile:** [Landmark fit](references.md#humerus-landmark-profile) now calibrates two ratios and one inclination from labeled humeral features. Its combined shoulder grid clears five positions that failed on the original shape. This does not register an articulated forearm or validate the hinge. Keep both recipes and run [the offline suite](../README.md#verify-offline) when geometry changes.

**Parallel gate 2 experiment:** the optional [passive elbow](workbench.md#passive-elbow) exercises tension, slack, damping and energy checks with two authored virtual paths. It does not derive forces from uncalibrated mesh contact. Measured origins and insertions, capsule behavior, articular contact and independent validation remain prerequisites for a physical joint.

**Linked experiment through gate 4:** [Muscle lift](tissue.md) connects 52 ligament fibers and 48 muscle–tendon units to 14 reduced coordinates. Two spring sheets transfer volume-driven displacements to the surface. Keep [pose-only skin](workbench.md#skin-preview) as the cheap control. The [enclosure check](tissue.md#enclosure) covers each default lift and supported kick frame, not arbitrary motions. Prioritize measured arm attachments, wrapping against anatomical surfaces and articular contact, then compare the reduced motion and deformation against independent data before using this for automatic fidelity transitions. The requested endpoint includes its prerequisites; keep the [causal guard](../learning/decisions.md#l011) when expanding coverage.

**Experiments toward gates 5–7:** [Target kick](target.md) connects a supported leg to a ball with reaction impulses. A seeded lane shares height samples between terrain contact and drawing. The timed gust affects only the ball in the marked region. Replay with a sparse skin cache and a separate three-body export exercise the package boundary. These tests do not establish free balance, grasp, carry, general multi-region scheduling or real-time crowd throughput. Keep the earlier anatomical gates open.

**Gate 5 balance experiments.** The [balance lab](balance.md) couples forward–vertical motion, foot friction, bilateral reaching, a moving floor and recovery steps. The [walking lab](walking.md) adds spatial mass and angular dynamics, lateral weight transfer, planted feet, steering and leg IK on level ground. Both labs compare the same push with and without a recovery step. The [gait comparison](walking.md#gait-comparison) checks phase, limb paths and torso roll on separate recordings. Check for sudden changes in hip and knee travel at each footfall.

The [shared junction](shared.md#offline-3d-lab) combines peer observations and changing obstacles. Inspect recorded transforms, yields, short exits and failures in the offline 3D lab. [Traffic training](traffic-training.md) fits a common yielding rule and checks prior skills, safety and consistency at both rates. Keep the candidate separate from the shipped rule until evaluated on independent layouts.

The [hierarchical controller](movement-control.md#hierarchical-controller) couples travel intent, obstacle anticipation, support, bounded posture correction and 15 segment targets. [Stress tests](walking.md#stress-test) cover impulses and internal movement during running flight. Compare ground transition loads, foot placement, trunk roll and recovery time with independent human perturbation trials before generalizing the tuned response.

The [muscle balance experiment](walking.md#muscle-balance) solves 15 coupled inertias with 64 opposing muscle groups for stance and falls. Its [checks](../tools/muscle-balance.mjs) cover loss of drive, frictionless impulses and bracing. [Stride training](stride-training.md) adds level walking, running, braking and an offline host clearance interface. [Navigation training](stride-training.md#train-a-detour) covers fixed-priority crossings, interrupted walking detours and stepping aside from rest. [Two-way sphere contact](prop-contact.md) couples the body to a spinning prop through shared surface impulses. The [passing lab](prop-contact.md#passing-lab) aims a foot strike and measures the ball crossing and upright stop. Next validate cadence and support forces against human data, vary body proportions and test changing heading.

The [fall and recovery controller](walking.md#floor-practice) prescribes a directional brace while ground forces act on one dynamic body. Recorded and procedural get-ups do not yet solve joint torques or muscle activation. Next constrain palms, knees and feet during rising and measure slip and support loads. Couple reaching loads into spatial support before testing a freely movable object.

The [acrobatics experiment](walking.md#jumps-and-acrobatics) solves center-of-mass flight and approximate transverse momentum during flips. [Running and jumping](walking.md#running-and-jumping) share a friction budget with these moves. Check failed launches and landings by removing grip. Vertical strength limits, contact-generated spin, disturbances during hand support and continuous deceleration from running into walking remain open.

## Runtime fidelity is a budget, not a camera-distance switch

Choose simulation authority **per connected region**; choose mesh and shading detail independently. A distant hand holding a gameplay object may need a physics solve. A close-up idle face may only need a detailed visual surface.

| Authority | Trigger | Cost and state |
| --- | --- | --- |
| Recorded | No meaningful interaction | Sample clips, skipping inactive tracks. Preserve phase and contact markers. |
| Corrected | Small reach or foot-placement error | Warp or solve IK on a short chain. Respect joint limits. |
| Dynamic | Contact, impulse, load or physical ability | Seed pose and velocity, then solve the affected chain and contacts at fixed steps. Expand to the parent or full body if reaction forces require it. |
| Tissue | Hero close-up, authoring, offline bake | Solve only relevant tendon and tissue regions; cache local deformations on the moving frame. |

At promotion, evaluate the clip and its derivative at the same time and initialize all needed state. Keep sampling the target while simulating. At demotion, wait for contact release and a quiet interval, match clip phase, then decay position and velocity error. Use distinct entry/exit thresholds, cooldown and a per-frame budget. Never blend through a still-constrained hand. The original elbow scripts these events. The [target kick](target.md#regional-handoff) now selects a single region automatically when recording; extending this to simultaneous contacts and parent reactions is still open.

Run the solver on fixed ticks, render interpolated states, cap catch-up and log overruns. Keep frame allocations and solver iterations observable. Start with a **proposed** 60 Hz render target (16.67 ms/frame); do not promise a character count until the platform is known. Capture p50/p95 update time, active constraints, memory, maximum joint error, penetration, energy drift and handoff discontinuity for the same replay. Optimize measured hotspots and compare errors alongside timings. A high-resolution offline bake is allowed to be slower than real time.

## Abilities and procedural worlds

Represent an effect as an input to a law: selector, spatial weight, time envelope, physical parameter, operation, bounds and stable ID. Resolve from the immutable baseline every tick, in a documented order. Start with one actor in one region over a half-open time window. Later, sort overlaps by priority and ID, weight at boundaries, combine compatible units and clamp once. Record resolved inputs for replay.

Examples: a leap increases actuator capacity while traction still limits push-off; a slick floor changes pair friction; a low-gravity chamber changes acceleration for eligible bodies. Slow motion must preserve synchronized contacts: start with a shared simulation clock rather than letting coupled bodies integrate on unrelated timelines.

For generation, separate seed streams by subsystem and chunk so changing a tree does not move a cliff. Keep author edits as sparse overrides. Stream expensive art independently of collision. Use the same interaction scene to validate geometry, materials and animation before expanding the world.

## Decisions to make with the first study

1. Choose the initial target hardware, frame budget and eventual editor host after inspecting the portable result.
2. Choose a reference for the elbow and a tolerable landmark/angle error. Decide whether the next gate needs scientific fidelity, a stylized silhouette, or both as separate layers.
3. Choose the first gameplay interaction that can fail: resisting a load, catching an object or bracing against a wall. It determines which joints must exchange momentum next.

## Technical references

- [Seth et al., OpenSim (2018)](https://doi.org/10.1371/journal.pcbi.1006223) — reference for separating musculoskeletal models, controls and analysis; no engine dependency.
- [Holzbaur et al., upper extremity model (2005)](https://doi.org/10.1007/s10439-005-3320-7) — model lineage for [Arm26 elbow force and response parameters](references.md#opensim-muscle-parameters). Our paths and solver remain distinct.
- [Macklin, Müller and Chentanez, XPBD (2016)](https://doi.org/10.1145/2994258.2994272) — candidate for later compliant tissue constraints, to compare against simpler local models.
- [Khronos glTF 2.0](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html) — interchange for geometry and baked animation, not a substitute for the simulation recipe.
