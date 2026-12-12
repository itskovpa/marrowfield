# Anatomy workbench · character and skeletal rig

Run `node tools/workbench.mjs` and open `out/workbench.html`. The generated file embeds its modules, styles and default recipe. It works offline and never uploads an opened file. Rebuild it after source changes.

## Explore the body

The build also creates `out/target.html`, which opens directly on the [target kick](target.md) just after contact. Choose **Full body** to see the lane. The **Load at** side chooses the kicking leg in both kick takes. The palm load remains a separate experiment. Switch between **Coupled skin**, **Cached skin** (bakes on first use) and **Pose only** to compare surfaces at identical joint angles.

The opening view shows the whole body at three seconds into [Muscle lift](tissue.md). The layer menu compares the solved layers and the same pose with no tissue offsets. Drag to orbit or choose **Arm only** and **Side** to see the elbow. The inspector reports the elbow on the **Load at** side, independent of bone selection. Muscle drive and extra ligament slack affect all modeled joints. Slack and stiffness are shared with **Passive elbow**. The muscle take uses its own pitch coordinates, not the manual pose, forearm turn or yaw controls.

Pick a bone directly or expand a region in the tree. The tree lists one template per bone type, including midline bones and one side of each pair. The side switch chooses the paired instance and, for **Forearm lift**, which arm performs the lift. Widths and landmark edits mirror; hip, knee, ankle, shoulder and wrist angles are side-specific. **Isolate** fits a single bone, including small or occluded ones. The framing menu also fits the head, trunk, arm, hand, leg or foot. Choosing a bone outside the current view changes region.

Select **Stride** in the timeline and press Play. The six seconds cover five 1.2 s cycles of in-place, authored joint rotations. Reference pose shows rest. No balance, propulsion, ground contact or foot locking is solved. Switch back to **Forearm lift** to edit joints. **Rest pose** clears joint angles, including both sides, without resetting proportions, widths or attachments. Play or scrub resumes the lift.

Height scales all lengths. The trunk controls shoulder span. Selecting a leg or foot exposes knee height (changes the thigh/shin split at fixed hip and ankle) and foot length. The corresponding arm controls are upper arm, forearm and hand length. The editor uses mm; the recipe uses metres. At 1.76 m the supported knee height is 420–530 mm and foot length is 210–300 mm. Both ranges scale with height. These are authoring limits, not anatomical measurements.

## Skin preview

Outside **Muscle lift**, switch between **Skin** and **Skeleton** in **Full body** without changing the camera or pose. Clicking skin selects a representative nearby bone, not an exact anatomical insertion. Use Skeleton or the tree for precise selection and width edits. Regional framing on the older takes and **Isolate** show bones. Saved recipes remember `workbench.skin` for those takes; older saved workbenches without this flag reopen as bones. Muscle lift uses `workbench.layer` even in regional views. The regional cut edges are open by design.

The [surface generator](../src/anatomy/skin.mjs) uses the body proportions and hand and foot landmarks. The shoulder and hip loops connect directly to the torso. The [face](../src/anatomy/portrait.mjs), hair, eyes and digits use additional overlapping shells. Shorts are colored into the surface, not simulated cloth. Fingers follow the hand and toes follow the foot. The jaw moves a shaded mouth region rather than a modeled oral cavity. Bone widths and landmark offsets do not drive a soft tissue solve. At extreme poses, folds, stretching and intersections are possible. **Check for crossings** tests bones only.

For headless use, call `const skin = buildSkin(rig)` once per body build, then `skin.deform(poseRig(rig, pose))`. Positions are in world metres. The [binding](../src/geometry/binding.mjs) cancels each rest frame (including right-side reflection), blends up to two relative rigid transforms per band with dual quaternions, and rotates rest normals. A bend-dependent curve redistributes the inner elbow fold, then normals are recomputed. Positions and normals are overwritten on the next call; copy them if retaining a frame. Indices, sRGB color bytes and one-based selection IDs into `rig.parts` stay fixed.

`node tools/character.mjs [recipe.json] --sweep` checks paired oriented edges, rest recovery, finite positions and unit normals through 72 stride samples, mirrored region centers, whole-pose half-turns and two sizing limits. It writes the selected pose as a **static** `out/character.glb` with linear vertex colors, without skeleton nodes or animation tracks. Closed edges do not establish a single watertight volume, bone containment or clearance. For a visual check, reopen a saved stride, compare the two layers, then try head turn, jaw opening and high arm raises in the lift editor.

## The elbow experiment

1. Choose **Arm only** and **Radius**. Turn on **Joint axes** and **Reference pose**. Mint shows hinge axes, blue shows the forearm rotation axis. The translucent arm shows the unloaded clip at the same time and forearm turn. It disappears when the poses coincide.
2. Scrub to 3 s. Change **Downward load** from 32 N to zero. At the default proportions the bend should change from about 68.85° to 102°. Change hand length, restore the load and compare the response. Playback samples an already computed take; changing load or proportions recomputes it, not every displayed frame.
3. Use **Forearm turn** to move the radius and hand around the ulna. **Elbow flexion** pauses in a manual pose. Play, scrub or change load to resume the take. The first play from the initial preview starts at zero. Space toggles playback outside controls.
4. Drag to orbit, Shift-drag to pan and scroll to zoom. With the canvas focused, use arrows, `+`, `-` and `F` to rotate, zoom and fit.
5. In **Attachments**, choose a landmark and offset it. Switch arms; the edit mirrors. Save a JSON recipe, reset, reopen and inspect that point and pose again. The camera, tabs and overlays are temporary. Keep the saved JSON, not the HTML, as the editable asset.

## Reuse and export

`buildRig(buildBody(recipe.body), widths)` compiles [templates and instances](../src/anatomy/rig.mjs) once. The inventory is 29 head/neck bones (including six ossicles and the hyoid), 57 trunk bones (including the spine, ribs and girdles), 60 arm/hand bones and 60 leg/foot bones. The sacrum, coccyx, sternum and each hip bone are counted as fused units. Dental shapes are part of the jaw surfaces, not counted as bones. The [skull](../src/anatomy/skull.mjs), [trunk](../src/anatomy/trunk.mjs) and [legs](../src/anatomy/leg.mjs) use original, approximate profiles. No scan or motion dataset is embedded.

Pass the rig and angles in **radians** to [poseRig](../src/anatomy/pose.mjs), then use `frames[part.frame]` to transform each instance. For example, `poseRig(rig, { lean: 0.1, left: { hip: 0.4, knee: 0.7 } })`. Frames are row-major 3×4 transforms to world metres. Paired instances share mesh buffers; their IDs are `left:femur` and `right:femur` while `part.bone` is `femur`. The right instance includes a reflection. Use a renderer that respects winding. Treat returned frames as read-only; some rigid groups share a transform.

`node tools/body.mjs [recipe.json]` replaces `out/body.glb` with the full selected pose, even for an isolated or regional view. The GLB is a static scene, not a skin, joint hierarchy or motion clip. Keep the JSON for editable landmarks and animation. The [session loader](../examples/arm.mjs) accepts earlier arm recipes. Optional `workbench.scope`, `take` and `pose` preserve framing, take and joint settings. Pose angles are stored in degrees; see the [controls and limits](../examples/pose.mjs). `body.kneeHeightM` and `body.footM` default to scaled 0.477 and 0.25 m.

## Passive elbow

Select **Passive elbow** in the timeline and press Play. It opens **Elbow detail** on the active side. Drag to orbit, scrub slowly through the first second, or switch to **Arm only** to see how far the hand swings. **Reference pose** shows the release angle. Use **Full body** for the rest of the body. The detail view checks only humerus, radius and ulna; **Isolate** hides the fiber overlay.

Mint and violet mark the front and back virtual fibers. A dashed line indicates zero tension. The two force readouts include damping; the graph shows **static** fiber torque at zero speed, with a dot at the current angle. Positive torque increases flexion. An arm already moving can coast through the flat region. These are schematic straight lines, not routed tissue or measured attachment locations. Moving a bone landmark does not move these anchors.

Start at 140°, then try 5° and 72°. With default settings the first two move in opposite directions and the last stays still. Add slack to widen the free region. Changing a release control or axis yaw returns to frame zero. The v1 recipe stores `workbench.take: "passive"` and `workbench.release` with `startDeg` (0–145), `slackMm` (0–6 extra mm on both fibers) and `stiffnessNPerMm` (2–18). The defaults are 140°, 2 mm and 9 N/mm. The lift field and manual flexion do not drive this take. `body.glb` contains the resulting bone pose, not the overlays or a simulated track.

### Mechanics and checks

[Anchor seeds](../src/anatomy/elbow.mjs) scale with stature and project onto the closest triangles in the compiled elbow frame. The humerus holds one endpoint; the ulna rotates the other about the same yawed −X axis as the rig. The [fiber kernel](../src/physics/fiber.mjs) precomputes coefficients of `L² = a + b cos(q) + c sin(q)` from the axial and transverse parts of the two offsets from the pivot. It reuses the fiber records and a single sine/cosine pair for each evaluation. The signed moment arm is `r = −dL/dq = (b sin(q) − c cos(q)) / (2 L)` in metres, zero for coincident anchors.

For `L ≤ L₀` tension is zero. Otherwise `T = max(0, k (L − L₀) − d r ω)` N because length rate is `−r ω`. The [release](../examples/passive.mjs) applies `Σ r T − 0.14 ω` N·m to the existing planar hinge. The extra drag is in N·m·s/rad. Fiber damping is 85 N·s/m. The slack lengths before extra slack are 24 and 26 scaled mm. These constants are illustrative. No target angle, gravity, load field, muscle, collision response or inverse kinematics is active. The 0–145° safety stops remain. This take bakes at 960 Hz, sampled at 60 Hz for six seconds.

`node tools/passive.mjs [recipe.json]` compares lengths against transformed 3D anchors on both sides and signed moment arms against centered differences at 1° intervals. It checks damping power, slack, opposing releases, drift at rest, bounds and sampled kinetic plus elastic energy. The default 140° release ends near 69.11°. Peak angle differences at common samples are 0.0921° (480/960 Hz) and 0.0460° (960/1920 Hz).

Add `--sweep` for 810 releases: three heights, short and long forearm/hand pairs, three yaws, five starts, three slack settings and three stiffnesses. Guard each release at 0.3° for 960/1920 Hz and no frame-to-frame energy gain above 10⁻¹⁰ J. The observed peak was 0.2205°. These checks assess numerical behavior, not a population or a continuous-time error bound.

## Model boundaries

- [Arm](../src/anatomy/arm.mjs) generates humerus, radius and ulna. [Hand](../src/anatomy/hand.mjs) generates eight carpals, five metacarpals and fourteen phalanges. The hand pivots as one piece at the wrist. The foot also moves as a unit. Individual digits, shoulder girdle motion and rib movement are not solved. The patella follows half the knee bend. Lean and twist are distributed across the lumbar spine, nod and head turn across the cervical spine. Width edits change profiles, not mass or joint centers.
- The rest frame is elbow-local, right-handed, +Y up, +Z anterior, +X toward the character's left. Dimensions use metres internally and millimetres in the editor. Positive bend turns a hanging arm toward +Z about −X. Yaw rotates the bend axis around +Y without rotating the rest pose. Forearm rotation runs from the radial head toward the ulnar head. The right side reflects X **after** local posing. The camera compass shows world axes.
- [Lift](study.md) still solves a single planar hinge. The turn and yaw controls change kinematics, not the planar inertia or torque law. The axis and landmark positions are authored approximations, not measured anatomy. An attachment offset is an editable local point, not a ligament, a change to the mesh or a new mechanical pivot.
- [Session](../examples/arm.mjs) accepts a [v1 lift recipe](../examples/lift.json) plus optional `workbench`: `side`, `selected` bone ID, `frame` (0–360 at 60 Hz), `manualDeg` (null for playback or 0–145), `turnDeg` (0–125), `yawDeg` (−8 to 8), `widths` (bone ID → factor 0.85–1.15), `offsets` (`boneID:landmarkIndex` → three mm offsets, each −8 to 8). Lengths, widths and offsets are bilateral. Only the active side performs the lift. The editor accepts files up to 256 KiB. Invalid imports leave the current recipe in place.
- `node tools/bake.mjs path/to/recipe.json` uses the v1 dimensions and field for the earlier two-mesh GLB. It does **not** export the detailed workbench bones, manual pose, side, offsets or width edits.

## Checking for intersections

Choose **Joint pose → Check for crossings** to pause and test all bones in the framing menu's region, even in isolation view. Select **Full body** to include all 206. The result lists intersecting bone IDs, not overlapping silhouettes. Recheck after edits. [Crossings](../src/geometry/crossings.mjs) compares distinct bones using bounding boxes followed by segment/triangle intersections in both directions. The check never runs in the playback loop.

`node tools/body.mjs --sweep [recipe.json]` checks inventory, finite geometry, the saved pose, neutral rest, 72 frames of the stride at 60 Hz and 82 bilateral poses. The latter sweep shoulder flexion (−40° to 120°), arm abduction (0° to 100°) and knee flexion (0° to 135°) independently in 5° steps. A crossing sets exit code 1 but the selected pose is still exported for inspection. Edited proportions or combined rotations can cross even when the default samples pass.

The shoulder arch and outer collarbone are raised by 9 scaled mm relative to the first full-body rig. Recheck offsets on the acromion and outer clavicle. The knee has posterior relief on the femur and tibia. Above 55° the shin and foot slide along the shin's local +Z by `16 × scale × ((bendDeg − 55) / 80)²` mm. This authored path preserves the stride and is not a contact solution or measured joint trajectory.

Run `node tools/clearance.mjs` or pass a saved recipe path for the original elbow-only probes (neutral wrist, independent of stride and body posing). The first row uses the lift's elbow settings. The rest check rest, 102° flexion without turn, 125° turn without flexion and 145°/125° with the same proportions, yaw and side. Add `--sweep` to also test the **three long bones** of each arm at every 5° combination of 0–145° bend and 0–125° turn. A detected crossing sets exit code 1. The default recipe should report zero pairs for all five poses and zero failures in 780 samples per side.

At the 145°/125° stress pose, the earlier surfaces crossed at humerus/radius and humerus/ulna. The distal humeral shaft now sits behind its hinge, the radial head has a rounded rim and the proximal ulna curves around the hinge. The radius bows away from the ulna through forearm rotation. The hinge, turn axis and pose limits are unchanged. Landmark IDs and offset keys are stable, but offsets on the epicondyles, olecranon and coronoid now start at the revised landmarks. Recheck older attachment edits.

Zero detected crossings does not prove a positive gap or good contact: the probe does not cover containment, coplanar faces, self-intersections, every intermediate pose or contact forces. Inspect front, side and top as well. Gate 1 remains open pending joint-surface calibration.
