# Marrowfield

A physics-first toolkit for procedural characters and interactive 3D worlds. The first experiment is a human skeleton lifting its forearm. Change the build, apply a load partway through a recorded action, and watch the same joint return to the clip.

**Design rule:** record motion when the outcome is known; spend simulation time where the player can change it. A character has one body definition, not separate animation and physics versions.

## Try 3D walking and balance

Open the [live grasp lab](docs/soma.md#tabletop-grasp-lab) with `node tools/soma-live.mjs --grasp` after setup. Try a cube, cylinder or ball with **1–3**, open the hand mid-lift with **G**, or press **V** for the full-body view. Compare the same physical trial with GraspXL finger corrections enabled and disabled.

The [ProtoMotions motor lab](docs/soma.md) connects a pretrained 52-axis human controller and 46 physical hand axes to Marrowfield's rig. After the optional setup, run `node tools/soma-live.mjs`. Hold **WASD** to walk, **Q/E** to turn and press **F** to compare joint positions. Use **V** for a hand close-up, **H** to switch sides, **1–5** for individual fingers, **G** for a fist and **O** to open. Apply a chest push with **T** or release all motors with **U**. The separate `out/soma.html` replay includes ten motions and two matched disturbance trials.

Run `node tools/workbench.mjs` and open `out/junction.html` for the [shared motion lab](docs/shared.md#offline-3d-lab). Press **F** to finish the crossing and **C** to inspect the closest approach. Press **B** to repeat without peer observation. Try **7** for a pair walking around a barrier, **8** for a route with too little room and **9** for a ball exchange.

Run `node tools/workbench.mjs` and open `out/navigation.html` for [navigation trials](docs/stride-training.md#train-a-detour). Switch between the starting and trained controllers on the same barrier. Try a temporary closure, then a permanent one. Run `node tools/train-navigation.mjs 2 311` to train locally and load the saved checkpoint in the replay.

Run `node tools/workbench.mjs` and open `out/walk.html` for [Muscle drive](docs/walking.md#muscle-balance). It starts with [Match locomotion](docs/stride-training.md#matching-the-earlier-movement). Press **K** to switch controllers. Tap **W** to walk, **R** to run, **Space** to brake, **U** to relax or **0** to reset. Select any of 32 axes to inspect angles, tension and torque. The same 15 dynamic segments support standing, travel and bracing. [Train stride parameters](docs/stride-training.md) in parallel with `node tools/train-stride.mjs run 3`.

Run `node tools/prop-contact.mjs` to check [two-way contact with a movable sphere](docs/prop-contact.md). Try `--sweep` to compare glancing hits, hand and foot contact, grip loss and falls at two simulation rates.

Run `node tools/workbench.mjs` and open `out/pass.html` for the [passing lab](docs/prop-contact.md#passing-lab). Compare a straight walk (**2**) with an aimed pass (**1**), change the target with **A / S / D**, or remove traction with **F**. Run `node tools/passing.mjs --sweep` for 96 paired setups at each rate.

Run `node tools/train-crossing.mjs` to [train three runners to share a crossing](docs/stride-training.md#learn-when-to-yield) and compare their stops and closest approach.

Run `node tools/shared.mjs` to [test moving agents on one clock](docs/shared.md). They observe one another, brake, wait for a route to clear and resume. Add `--sweep` for 128 walking and running crossings.

Run `node tools/train-traffic.mjs 4 7321` to [learn a shared yielding rule](docs/traffic-training.md). Resume from the saved generation or compare a frozen checkpoint with the original controller on independent layouts.

In the default **Locomotion** controller, hold W to walk, A or D to turn and Q or E to sidestep. Try a sideways push from rest with recovery steps on and off. This path combines 3D mass dynamics, foot placement and leg IK with optional captured upper-body motion.

Hold **R** to run, steer with **A/D** and press **J** to jump in stride. Adjust walking (0.1–2.2 m/s) and running (1.5–8 m/s) independently. Compare step speed, cadence and contact time at the same target. **Running jump** also takes a run-up from rest. [Running and jumping](docs/walking.md#running-and-jumping) share a horizontal traction limit with the acrobatics controller.

Try **Replay side push** twice, toggling **Adaptive running** between runs. Under **Momentum**, track a hand, foot or the whole body. The [movement control notes](docs/movement-control.md) connect human balance studies and robot controllers to the 15-segment model and its limits.

Open **Stress test** while moving. Choose a body part, press **M** to move it or **F** to shove it. **N** mixes unexpected movements and pushes, **H** places a low hurdle and **B** places a sliding block. Change balance strength or disable look-ahead to test failure. See the [keyboard map and repeatable trials](docs/walking.md#stress-test).

Under **Jumps & acrobatics**, jump from both feet, hop on either foot, kick up into a handstand or try a front or back somersault. Select quarter speed to inspect the tuck and landing. Try a flip with floor friction at 0.85, reset, then repeat at zero. Watch for a slip before takeoff. [All six moves](docs/walking.md#jumps-and-acrobatics) work offline without motion files.

Run `node tools/gait.mjs --download` once for the [recorded gait comparison](docs/walking.md#gait-comparison). Rebuild the workbench to include the CMU walk cycle. The six comparison takes stay offline and out of the game.

Try **Floor practice** in the same lab. Choose a squat, half kneel or floor position, press **Go down**, then **Get up**. Enable **Get up after a fall** and try a 70 N·s push. For recorded get-ups run `node tools/recovery.mjs --download` before rebuilding. See [fall responses and recovery](docs/walking.md#floor-practice).

## Try reaching under load

Run `node tools/workbench.mjs`, then open `out/balance.html`. Push the chest forward, reset, disable recovery steps and repeat. Drag the target to see the legs, trunk and arms work together. The [balance lab](docs/balance.md) solves forward and backward dynamics on a free pelvis, not full 3D balance. Cache the [reach recording](docs/balance.md#recorded-timing) before building to add captured timing.

## Play captured motion

Run `node tools/mocap.mjs --download walk run cartwheel` for three animated GLBs in `out/mocap/`. Omit the names for all 19 takes. [Search the CMU catalog, rebuild offline and compare the character with the recordings](docs/mocap.md).

With `walk` and `run` cached, run `node tools/transition.mjs` to compare [a continuous walk-to-run transition with and without a physical elbow response](docs/mocap.md#walk-to-run-with-local-physics).

## Open the anatomy workbench

Run `node tools/workbench.mjs` and open `out/hands.html` for the [articulated hand study](docs/hands.md). Compare skin and bones through a grip, point and release. Switch to **Forearm lift → Rest pose** for 25 editable angles per side. Export the study with `node tools/animate.mjs --hands --check`.

Run with Node.js 22 or later. No package install, build system, server or network connection is required.

```sh
node tools/workbench.mjs
```

Open `out/workbench.html` in a recent browser. **Muscle lift** opens on the assembled character under load. Use the layer menu to inspect **Skeleton → Ligaments → Muscles & tendons → Fascia → Coupled skin**. **Pose only** removes tissue displacement without changing the joint angles. Try reducing **Muscle drive** to zero, or switching the load to the other palm. [How the experiment works](docs/tissue.md).

Open `out/muscles.html` to inspect [muscle paths from jaw to toes](docs/musculature.md). The paths move with the rig and shape the skin. The 48 reduced units remain responsible for muscle forces.

Open `out/landmarks.html` for the same lift with an [upper arm fit](docs/references.md#humerus-landmark-profile) based on two ratios and one angle from 120 paired humeri. Compare **Elbow detail → Ligaments**, then return to **Full body → Coupled skin**. This optional recipe changes the bone shape, ligament attachment sites and resting lengths, not just the visible surface. To export it, run `node tools/animate.mjs examples/landmarks.json --check` and open `out/animated-muscle-landmarks.glb`.

Select **Supported kick** for a muscle-driven leg on the loaded side, **Forearm lift** for the original motor comparison and manual joint controls, or **Stride** for authored playback. **Save recipe** downloads JSON that **Open** can restore. See [controls, coordinate frames and limitations](docs/workbench.md).

Open `out/target.html` for a [target kick](docs/target.md). Try **Kick again**, then set **Gust force** to **0.2 N** and repeat. The same muscle commands now land the ball inside the green strip. Compare **Coupled skin**, **Cached skin** and **Pose only** on the same timeline. Run `node tools/target.mjs --full --profile` and then `node examples/replay.mjs` to reuse the recorded kick on three body sizes without the editor.

Run `node tools/tissue.mjs --sweep` to check the active chain, including disconnection tests. Run `node tools/enclosure.mjs --full` to check surface attachments and containment throughout the default lift. Run `node tools/character.mjs --sweep` to check the [procedural skin](docs/workbench.md#skin-preview) and write a static colored model to `out/character.glb`. Pass a saved JSON path to export another pose. No external models or runtime libraries are required.

Choose **Passive elbow** and press Play to release the joint without a motor or gravity. Change the release angle, stiffness and slack, then watch the two virtual fibers take turns pulling. See the [experiment and controls](docs/workbench.md#passive-elbow) or run `node tools/passive.mjs --sweep` without the viewer.

Run `node tools/body.mjs examples/muscle.json` to check the opening pose and write `out/body.glb`, a static full-body scene with 206 named nodes sharing 120 meshes. Pass a saved JSON path to export that pose instead. Add `--sweep` to check rest, a complete stride cycle and bilateral shoulder and knee ranges. This is separate from the animated elbow experiment.

Select a bone, then **Joint pose → Check bone gaps** to pause, locate its nearest neighbor and measure 3D clearance. Pick a different bone in the menu to inspect a specific pair. See [the elbow example](docs/workbench.md#checking-for-intersections).

## Export the moving character

Run `node tools/animate.mjs --target --check` for `out/animated-target.glb`, a six-second animation with the character, ball and lane in one file. Omit `--target` for the muscle lift or use `--kick`, `--stride` or a saved workbench recipe. See [baking and checking a performance](docs/animation.md) for measured errors, playback requirements and the difference between a portable animation and a retargetable action.

## Bake the elbow study

```sh
node tools/bake.mjs
```

Open `out/lift.html` in a browser. The opening pose shows the greatest difference between the two takes. Press **Play** to start from rest, drag horizontally to turn, or scrub the timeline. Orange is the simulated response; the translucent arm is the original motion. **Full body** shows the entire generated scaffold.

Import `out/lift.glb` into a glTF 2.0 animation viewer to inspect either take separately. Both are baked, not live physics. Only the left forearm and hand move. Re-running the generator replaces both output files.

To make a variation, copy [the recipe](examples/lift.json) to `out/variant.json`, change `field.downN` to `0` or `50`, then run `node tools/bake.mjs out/variant.json`. You can also change the height, shoulder width, forearm length, actor, region and timing. [Model and units](docs/study.md) explains the valid ranges and how to use the modules without the viewer.

## Verify offline

Run `node tools/verify.mjs` from a source checkout. It checks the hinge, bone geometry, passive and active tissue, skin, contact, handoffs and recorded motion, decodes the animated exports and rebuilds the viewers. It stops at the first failing command and replaces generated files in `out/`. No package install, browser or external datasets are needed.

Use `node tools/verify.mjs --full` to check enclosure at rest and all 361 frames of both muscle lifts, the supported kick and the target kick, and run both full leg checks. These are regression tests for specific builds and actions, not validation of arbitrary proportions or anatomical accuracy. [External calibration](docs/references.md) and [visual review](docs/shorts.md) are separate.

## Project map

- [Development plan](docs/plan.md) — the first experiment, anatomy layers, runtime, worlds, and acceptance gates.
- [Reference decisions](docs/references.md) — vetted offline inputs, atlas mapping, solver comparisons and exclusions.
- [Anatomical data and credits](docs/references.md#opensim-muscle-parameters) — extract 98 OpenSim muscle records offline and verify adaptations from Arm26 by the OpenSim Development Team after Kate Holzbaur and Gait2392 by Thelen, Seth, Anderson, Delp et al. ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)).
- [Progress clips](docs/shorts.md) — optional offline production of annotated vertical videos. Not required by the workbench or game.
- [Working modes](AGENTS.md) — how to request autonomous, interactive, or steering work.
- [Project memory](learning/README.md) — the current principles, why they exist, and what would change them.

**Current scope:** gate 1 in progress, with a working reduced experiment through skin. Fourteen pitch coordinates use 52 ligament fibers and 48 contractile units. Their endpoints are attached to generated bone triangles, not measured insertion footprints. See the [shaft and leverage comparisons](docs/references.md) and [limits of the containment check](docs/tissue.md#enclosure). The [target kick](docs/target.md#regional-handoff) switches one leg automatically between recording and simulation. Fingers are articulated kinematically. Segment dynamics for reaching and 3D walking use separate controllers. Fully coupled 3D joint dynamics, articular contact, muscle-driven fingers and face, and general multi-region scheduling remain open.

This is a game-development project, not a medical model. Body proportions and mechanical properties start as explicit, editable approximations. The plan distinguishes those approximations from anatomy still to be researched and validated.
