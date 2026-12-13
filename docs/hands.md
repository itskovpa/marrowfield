# Hands and upper-body motion

Run `node tools/workbench.mjs`, open `out/hands.html` and press **Play**. The six-second **Hand study** opens, curls, points and releases the selected hand. Switch sides and compare **Skeleton** with **Skin** at the same time. For a custom pose, choose **Forearm lift → Rest pose**, select a side, then pick **Wrist & palm**, **Thumb** or a finger under **Joint pose**. Save the recipe to retain the angles. Returning to Hand study previews the authored curves, not the manual pose.

## The kinematic rig

The [27 bones](../src/anatomy/hand.mjs) on each side share geometry but not pose. The [chains](../src/anatomy/digits.mjs) use proximal bone landmarks as pivots. The [recipe](../examples/pose.mjs) uses degrees; the runtime uses radians and metres, +X toward the character's left, +Y up, +Z forward. Positive flexion curls toward the palm on both sides. The 25 editable angles per side are:

| Region | Inputs | Count |
| --- | --- | ---: |
| Wrist | `wrist` flexion/extension and `deviation` side bend; forearm `turn` is separate | 2 |
| Palm | `ringCup`, `littleCup` rotate the outer metacarpals; index and middle bases stay fixed | 2 |
| Thumb | `thumbOppose`, `thumbSpread`, `thumbBase`, `thumbMcp`, `thumbIp` | 5 |
| Index, middle, ring, little | `Spread` and `Mcp` at the knuckle, `Pip` at the middle joint and `Dip` at the tip, e.g. `indexPip` | 16 |

For example, `poseRig(rig, { right: { wrist: 0.12, thumbOppose: 0.6, indexPip: 0.8 } })` produces transforms without a renderer. Each finger grows from a shared web at the knuckles. The thumb branches through an opening in the palm with a transition row weighted between hand and first metacarpal. The hand view includes forearm skin beyond the wrist.

At 2.1–2.6 s the study holds a fist. The thumb clears the closing fingers, folds across the outside of the index and middle fingers, then lifts before the index points. The end angles adapt to hand length. This is an authored sequence, not a tendon or contact solve. In deep curl the inner finger folds can intersect themselves and fingertips can penetrate the palm. The separate thumb check does not rule those out.

For carpal pitch, approximate the capitate by the hand. The scaphoid and lunate follow 73% and 46% of flexion, 99% and 68% of extension, respectively, from a [CT study of ten adults](https://doi.org/10.1053/jhsu.2000.9423). Using a common pivot, keeping deviation with the hand, grouping triquetrum and pisiform with the lunate and moving the distal row together are model choices, not measured 3D trajectories.

## What is captured

The [CMU importer](../src/motion/retarget.mjs) keeps the recorded hand frame relative to the forearm. The two grouped finger channels are constant across the 19 selected trials. Large swings in raw thumb angles need not move the thumb direction relative to the palm. A bounded projection contributes at most 0.14 rad to the opposition estimate; this is not a measured thumb joint.

The [gesture layer](../src/motion/gesture.mjs) estimates curl, spread, cupping and opposition from arm bend, lift and wrist orientation. Reach, wave and dribble open with lift. Crawl uses a flatter hand. For CMU `69_69` only, the right grip closes over zero-based source frames 312–344 and the left over 425–457. These are authored timing cues, not detected contacts. Replace individual digit or cup angles without replacing the wrist or the other hand:

```js
const map = retargetCmu(rig, clip);
const frames = map(clip.pose(frameIndex), { left: { indexPip: 0.8, indexDip: 0.35 } });
```

The [shoulder girdle](../src/anatomy/girdle.mjs) moves the socket around the sternal end of the clavicle while preserving upper-arm direction. The scapula and clavicle share a frame. [Surface offsets](../src/anatomy/regional.mjs) respond to relative head turn, nod, reaching, raising the arm and curling the fingers. These are pose cues, not force predictions. The reduced tissue experiments keep their original joint constraints and do not layer cosmetic offsets over solved displacement.

## Motion and muscle references

These are comparison sources, not imported tracks. Check the [specific data files and terms](references.md#before-a-reference-can-ship) before using any recording. Compare movement timing and direction separately from electrical activity; surface EMG does not give a unique force or visible displacement.

- **Grasp:** [KIN-MUS UJI](https://doi.org/10.1038/s41597-019-0285-1) pairs 18 glove-derived hand angles with seven forearm EMG regions in 572 recordings of 26 everyday actions. Map only matching channels, preserving the distinction between recorded and inferred angles. Compare open-to-grip timing and finger coordination, not just wrist travel.
- **Reach:** [Perturbed reach-to-grasp](https://doi.org/10.1038/s41597-021-01107-2) records kinematics and EMG while virtual target size or distance changes. It is haptic-free: useful for corrective motion, not contact forces.
- **Neck:** On a turn, emphasize the opposite sternocleidomastoid and same-side splenius capitis. See [head rotation EMG](https://doi.org/10.1016/0168-5597%2892%2990131-T) and [intramuscular splenius recordings](https://doi.org/10.1007/BF00233043), including the cross-talk caveat.
- **Chest:** [Pectoralis major EMG](https://doi.org/10.1016/1050-6411%2894%2990017-5) distinguishes superior regions in shoulder flexion from middle regions in horizontal flexion. The current forward reach cue uses a single broad patch.
- **Upper back:** [Trapezius activity across planes](https://doi.org/10.1589/jpts.27.1495) and [elevation versus push-ups](https://doi.org/10.1016/j.jbmt.2021.02.002) distinguish elevation from support and loaded motion. The shoulder and blade shapes do not estimate load or separate serratus activation.

## Checks

- `node tools/hands.mjs` checks isolated controls on both sides, mirrored regional cues, wrist ratios, pivot continuity, arm/hand bone crossings and thumb versus free finger triangles at every study key. At 2.25 s it checks thumb order in the palm frame and a gap below 3 mm to both fingers at reference scale. It samples seven poses at nine additional hand lengths from 140 to 220 mm.
- `node tools/enclosure.mjs --hands --full` checks both arms and hands at rest and all 361 keys of the default left-hand study. All 23,883,312 sampled bone points were inside the surface. This does not rule out skin self-intersection or establish anatomical accuracy.
- `node tools/animate.mjs --hands --check` decodes the baked full-body `out/animated-hands.glb` and checks every skin vertex at every key. [Export metrics](animation.md#check-the-result) measure playback fidelity, not agreement with a person.
- With the [CMU recordings](mocap.md) cached, `node tools/transition.mjs` checks a single finger override and that elbow loading carries the hand without changing its local articulation. `node tools/mocap.mjs` checks all 19 takes.
