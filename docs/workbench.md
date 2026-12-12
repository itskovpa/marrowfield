# Anatomy workbench · arm study

Run `node tools/workbench.mjs` and open `out/workbench.html`. The generated file embeds its modules, styles and default recipe. It works offline and never uploads an opened file. Rebuild it after source changes.

## A first experiment

1. Select **Radius**. Turn on **Joint axes** and **Reference pose**. Mint shows the elbow hinge, blue shows the forearm rotation axis. The translucent arm shows the unloaded clip at the same time and forearm turn. It disappears when the poses coincide.
2. Scrub to 3 s. Change **Downward load** from 32 N to zero. At the default proportions the bend should change from about 68.85° to 102°. Change hand length, restore the load and compare the response. Playback samples an already computed take; changing load or proportions recomputes it, not every displayed frame.
3. Use **Forearm turn** to move the radius and hand around the ulna. **Elbow flexion** pauses in a manual pose. Play, scrub or change load to resume the take. The first play from the initial preview starts at zero. Space toggles playback outside controls.
4. Click a bone in the canvas or tree. **Isolate** frames it. Drag to orbit, Shift-drag to pan and scroll to zoom. With the canvas focused, use arrows, `+`, `-` and `F` to rotate, zoom and fit. **Full skeleton** adds a static scale reference with a mirrored resting arm.
5. In **Attachments**, choose a landmark and offset it. Switch arms; the edit mirrors. Save a JSON recipe, reset, reopen and inspect that point and pose again. The camera, tabs and overlays are temporary. Keep the saved JSON, not the HTML, as the editable asset.

## Model boundaries

- [Arm](../src/anatomy/arm.mjs) generates humerus, radius and ulna. [Hand](../src/anatomy/hand.mjs) generates eight carpals, five metacarpals and fourteen phalanges. Hand bones are individually editable but move rigidly with the radius; wrist and finger joints are not solved. Width scales the main profile, fading toward the fixed elbow surfaces. It does not scale every bony feature or mass.
- The rest frame is elbow-local, right-handed, +Y up, +Z anterior, +X toward the character's left. Dimensions use metres internally and millimetres in the editor. Positive bend turns a hanging arm toward +Z about −X. Yaw rotates the bend axis around +Y without rotating the rest pose. Forearm rotation runs from the radial head toward the ulnar head. The right side reflects X **after** local posing. The camera compass shows world axes.
- [Lift](study.md) still solves a single planar hinge. The turn and yaw controls change kinematics, not the planar inertia or torque law. The axis and landmark positions are authored approximations, not measured anatomy. An attachment offset is an editable local point, not a ligament, a change to the mesh or a new mechanical pivot.
- [Session](../examples/arm.mjs) accepts a [v1 lift recipe](../examples/lift.json) plus optional `workbench`: `side`, `selected` bone ID, `frame` (0–360 at 60 Hz), `manualDeg` (null for playback or 0–145), `turnDeg` (0–125), `yawDeg` (−8 to 8), `widths` (bone ID → factor 0.85–1.15), `offsets` (`boneID:landmarkIndex` → three mm offsets, each −8 to 8). Lengths, widths and offsets are bilateral. Only the active side performs the lift. The editor accepts files up to 256 KiB. Invalid imports leave the current recipe in place.
- `node tools/bake.mjs path/to/recipe.json` uses the v1 dimensions and field for the earlier two-mesh GLB. It does **not** export the detailed workbench bones, manual pose, side, offsets or width edits.

## Checking for intersections

Choose **Joint pose → Check for crossings** to pause and test all 30 bones on the active side, even in isolation view. The result lists intersecting bone IDs, not overlapping silhouettes. Recheck after edits. [Crossings](../src/geometry/crossings.mjs) compares distinct bones using bounding boxes followed by segment/triangle intersections in both directions. The check never runs in the playback loop.

Run `node tools/clearance.mjs` or pass a saved recipe path. The first row is the saved pose. The rest check rest, 102° flexion without turn, 125° turn without flexion and 145°/125° with the same proportions, yaw and side. Add `--sweep` to also test the **three long bones** of each arm at every 5° combination of 0–145° bend and 0–125° turn. A detected crossing sets exit code 1. The default recipe should report zero pairs for all five poses and zero failures in 780 samples per side.

At the 145°/125° stress pose, the earlier surfaces crossed at humerus/radius and humerus/ulna. The distal humeral shaft now sits behind its hinge, the radial head has a rounded rim and the proximal ulna curves around the hinge. The radius bows away from the ulna through forearm rotation. The hinge, turn axis and pose limits are unchanged. Landmark IDs and offset keys are stable, but offsets on the epicondyles, olecranon and coronoid now start at the revised landmarks. Recheck older attachment edits.

Zero detected crossings does not prove a positive gap or good contact: the probe does not cover containment, coplanar faces, self-intersections, every intermediate pose or contact forces. Inspect front, side and top as well. Gate 1 remains open pending joint-surface calibration.
