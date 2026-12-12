# External reference decisions · arm and motion

Reviewed 2026-12-12. **Use measurements to challenge our model, not to replace it.** The renderer, procedural geometry, animation and solver still run with no third-party packages, network or external data files. Elbow and leg units adapt numeric parameters from Arm26 and Gait2392. The original OpenSim files, identifier tables and six atlas meshes stay offline.

## Use now

### BodyParts3D: identify bones before fitting them

Use the [BodyParts3D 4.0 IS-A release](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html) to match the character's bone IDs to the atlas. **BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International** ([database notice](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html), [license](https://creativecommons.org/licenses/by/4.0/)). The lookup selects upper-limb identifiers and joins them to Marrowfield IDs and sides. Keep the attribution, source, license and description of changes with any shared output.

1. Put the original [English concept list](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_parts_list_e.txt) and [element list](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_element_parts.txt) in `out/atlas/`. Save the original bytes, not a browser-rendered copy. No OBJ archive is required.
2. Run `node tools/atlas.mjs out/atlas`. It prints JSON, never fetches anything, and rejects unreviewed content because `LATEST` can move. The [tool](../tools/atlas.mjs) pins SHA-256 for both tables. If the hashes change, compare the release notes, attribution, names and columns before accepting new bytes.
3. Expect 30 local IDs × two sides, 60 distinct concepts and, for this revision, 60 distinct element IDs. The atlas calls the triquetrum *triquetral*. A concept, a representation and an element are different identifiers. This check establishes correspondence only, not mesh availability, scale or anatomical accuracy.

**Optional profile check.** From `isa_BP3D_4.0_obj_99.zip`, put the unmodified `FJ3262.obj`, `FJ3368.obj`, `FJ3277.obj`, `FJ3349.obj`, `FJ3286.obj` and `FJ3391.obj` beside the indexes. Run `node tools/atlas.mjs out/atlas --profiles`. It verifies each SHA-256, concept, representation and side. The [coordinate diagram](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/coordinate_system.png) and file headers give mm. Convert atlas `(X,Y,Z)` to `(X,Z,−Y)` for +X left, +Y up, +Z anterior. The tool measures vertical extent and lateral and anterior spans of vertices within the elbow-end 10% of that extent. It compares with the default proxy in mm. Reflection does not change spans.

These are projected bounds in two different rest poses, **not** registered lengths, joint gaps or an accuracy score. The proxy has greater vertical spans than this atlas. Its distal humeral width is similar, but the proximal ulna is particularly shallow in this window. A shift in which vertices fall inside the band can change that result. Treat this heavily reduced single adult male atlas as a coarse comparison, not cartilage geometry or population variation. Do not commit the files or report as a fixture.

**Shaft comparison.** The same command now also runs [transverse sections](../tools/sections.mjs). On each bone separately, intersect triangles at 20% and 80% of world vertical extent and use the line between the two bounding-box centers as a shaft direction. Align to +Y. Cut at 20–80% of the aligned extent, every 5% from inferior to superior. Average the projected diameter over 32 in-plane directions, without normalizing the diameters by length. This reduces sensitivity to roll. It cannot measure shape asymmetry, curvature, registration between bones or articular congruence.

Changes to the BodyParts3D comparison: the six verified meshes supply the offline measurements only. The original procedural lofts were adjusted by hand using the seven left-arm stations at 10% spacing. Mean absolute diameter error at the six intervening stations, in mm, using the same evaluator on `48468f9` and the revised shapes:

| Shaft | Left before → after | Right before → after |
| --- | ---: | ---: |
| Humerus | 1.280 → 0.225 | 1.297 → 0.245 |
| Radius | 0.832 → 0.277 | 0.885 → 0.285 |
| Ulna | 2.258 → 0.428 | 2.194 → 0.410 |

These are interpolation checks in **one** reduced atlas. Right and left are not independent subjects. A static atlas cannot determine a moving joint path.

### Whole-arm registration

Run `node tools/registration-check.mjs` without assets for a rigid-frame test, degenerate-axis rejection, known surface gaps and crossings, and recovery of a synthetic 285 mm upper arm and 240 mm forearm. With the verified files listed above, `node tools/atlas.mjs out/atlas --fit` adds `registration` to the JSON. `node tools/registration-check.mjs out/atlas` also tests the candidate pose and both 5° elbow grids. These offline checks do not change the default body.

**Method and changes to BodyParts3D data.** Mirror the right atlas arm to positive X. From each of the three bones, take the bounding-box centers of five horizontal sections spaced evenly between 25% and 75% of its vertical extent. Construct one [rigid frame](../tools/registration.mjs) per arm: up from the paired forearm mean to the humeral mean, lateral from ulna to radius perpendicular to up, forward by their cross product. Center halfway between the upper and lower means. Do not separately rotate, translate or rescale the bones. The frame is rigid once the centers are chosen, but the section selection depends on the source pose.

Use only the left atlas shaft centers for the search. Minimize 3D RMS over 15 correspondences, first varying the two procedural lengths in successively halved steps from 32 to 1 mm. Then fix lengths and vary flexion (0–30°) and forearm turn (0–125°) on a 5° grid with a local 1° refinement. This sequential search is not a global optimum. Compare against mirrored right geometry without refitting dimensions or angles. Rebuild the coordinate frame using 30–70% sections for a sensitivity check.

For **evaluation only**, take vertices in the distal 15% of each registered bone. Average those within 1 mm of the humeral medial or lateral extreme, or within 1 mm of each forearm bone's lowest point. Compare corresponding positions and the direction between the two humeral features. These are geometric candidates for epicondyles and styloids, **not labeled landmarks or a measured hinge axis**. They do not enter the objective directly, but bone extents still determine the section levels.

| Geometry / side | Shaft RMS, mm | Medial / lateral, mm | Radius / ulna tips, mm | Humeral line error |
| --- | ---: | ---: | ---: | ---: |
| Original, left | 22.48 | 23.01 / 24.54 | 41.09 / 43.45 | 5.62° |
| Lengths only, left | 11.26 | 23.82 / 25.23 | 28.09 / 33.47 | 5.38° |
| Lengths and pose, left | 6.90 | 21.30 / 27.77 | 20.41 / 11.63 | 32.80° |
| Original, right | 22.46 | 23.13 / 24.48 | 41.26 / 43.73 | 5.08° |
| Lengths only, right | 11.25 | 23.95 / 25.20 | 28.34 / 33.77 | 4.82° |
| Lengths and pose, right | 6.92 | 21.43 / 27.31 | 20.04 / 11.89 | 32.21° |

**Decision: reject the fitted pose as a default.** The 278 / 235 mm candidate at 3° flexion and 88° turn cleared all 780 sampled poses per side but worsened the humeral line discrepancy. The alternate frame still gave 33.35° left and 31.92° right. Turning the forearm can move the transverse reference and improve the shaft score while misaligning the elbow. The length-only result also worsened both medial errors. Use independently identified joint landmarks and an upper-arm orientation reference before changing the rest frame.

At that fitted pose, the closest sampled humerus–radius / humerus–ulna separations were 2.664 / 5.333 mm for the generated arm versus 4.362 / 0.213 mm left and 4.378 / 0.262 mm right in the atlas. First reject triangle crossings. Otherwise project vertices from the elbow-side 20% of each bone onto the opposite mesh in both directions. The minimum sampled distance is an upper bound on the actual minimum; edge–edge minima can be missed. Do not turn these numbers into cartilage thickness or force parameters.

**Surface clearance.** `registration.elbow` retains that upper bound as `gapMm` for comparison. `surfaceMm` checks all triangle pairs whose bounding boxes could improve the best distance. Test piercing, both sets of vertex projections onto face interiors and all nine segment pairs, including degenerate edges. Return unsigned distance and witness points in the input frame. The closest atlas humerus–ulna points are on edges, 0.207 mm left and 0.246 mm right. This answers a geometric question about reduced meshes, not a physiological one. No signed penetration depth, containment test or continuous collision detection. Run `node tools/proximity.mjs` for disjoint edges with interior minima, point and parallel segments, tangency, intersection and rigid-transform checks.

**Orientation sensitivity.** `registration.fixedAxis` holds the fitted lengths and replaces the radius–ulna direction with the shared +X convention projected perpendicular to the same up direction. This removes one source of frame rotation, not all pose dependence. It assumes comparable shoulder orientation, not a measured axis. Repeat the left-only pose search, then allow an additional offline rotation of the entire forearm about local +Z through the elbow before flexion (0–24°, 4° steps, then 1° refinement). Keep the right side and the distal features out of the objective.

| Fixed-axis comparison, mirrored right | Shaft RMS, mm | Medial / lateral, mm | Radius / ulna tips, mm | Humeral line error | Crossings at fit |
| --- | ---: | ---: | ---: | ---: | --- |
| Original | 22.28 | 22.67 / 22.58 | 41.34 / 41.93 | 3.27° | None |
| 14° bend, 0° turn | 9.14 | 24.39 / 25.17 | 19.15 / 24.06 | 2.73° | None |
| Same plus 13° tilt | 7.26 | 14.02 / 13.54 | 9.85 / 10.00 | 6.19° | Humerus–radius |

**Decision: neither variant replaces the rest arm.** The first improves line direction but worsens both humeral endpoints. The second improves all four endpoint distances but interpenetrates on both sides. The offline tilt is not a new game joint. The atlas-backed `registration-check` requires this failure to remain visible until the surfaces or fit method change. Revisit with separately labeled landmarks and multi-subject evidence.

### Humerus landmark profile

**Credit and changes.** [Heath B. Henninger, *3D models of the human scapula and humerus with defined anatomic landmarks*, v1.11](https://doi.org/10.5281/zenodo.19077748), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The optional [recipe](../examples/landmarks.json) adapts three median proportions into procedural shape parameters. Include this notice and the changes when sharing the recipe, still or clip, alongside applicable [atlas](#bodyparts3d-identify-bones-before-fitting-them) and [muscle](#opensim-muscle-parameters) credits. No source mesh, participant record or clinical information is shipped.

**Reproduce.** `node tools/humerus.mjs` checks the generated meshes, labeled sites, shoulder pivot, reflection, region-restricted ligament origins, end torques, slack, recipe round trip and a combined shoulder sweep without external data. To recalculate the proportions, put these two unmodified tables from the [release](https://zenodo.org/records/19077748) `database_v1.11.zip` in ignored `out/humerus/`. Run `node tools/humerus.mjs out/humerus`. [The tool](../tools/humerus.mjs) pins SHA-256, uses the whole-bone flag and required geometry fields, and emits aggregate comparisons. Do not commit the originals. The ZIP uses a different revision suffix from the README for the paired table.

| Input | SHA-256 |
| --- | --- |
| `README_v1.11.pdf` (landmark definitions, not needed by the tool) | `f85973671406bec6428d1dfbab7a2d050794f064b7eb1c6946eaa9e637ef8748` |
| `paired_humeri_model_data_v1.11.csv` | `a0d5e1da1f59abf4bba3a1deb27829ff7b337a90833d86b02c6ef22657736dcd` |
| `single_humeri_model_data_v1.1.csv` | `dc93d393862b318761475edece5ff9776115a53a7898cbe458f69123fe072921` |

**Frame and scale.** Use the native CT coordinates. Let `up` point from the midpoint of the two epicondyles to the fitted head center HHC. Let `across` point from medial ME to lateral LE. Use their lengths `L` and `W`, and the head sphere radius `R` (HHR). Inclination is `asin(dot(up, across) / (L W))`, positive when LE is closer to the head along `up`. This is not a carrying angle, a global axis or a flexion limit. Dot products and lengths are invariant under a common rotation or reflection; no scanner-to-game rotation is needed. The ratios require the same length units within each row, not an absolute CT or STL scale. Neither stature nor a landmark-to-height regression enters the fit.

Use all 60 pairs for the three coordinate-wise medians. Keep the five single humeri out of the fit. Compare mean absolute error (MAE) on those five only. Their descriptive statistics were visible during development; this is a small non-blinded check, not an independent population study. The release is a mixed convenience sample, and two sides of one specimen are not independent subjects.

| Quantity | Paired median | Original | Profile | Unpaired MAE, original → profile |
| --- | ---: | ---: | ---: | ---: |
| L / R | 11.4437 | 13.3834 | 11.4471 | 2.0722 → 0.9551 |
| W / L | 0.2316 | 0.2096 | 0.2315 | 0.0208 → 0.0125 |
| Inclination | 3.60° | −13.22° | 3.62° | 15.78° → 3.22° |

**Rebuild the shape.** Retain the authored 23 mm superior head radius at 1.76 m stature (original head radii 22/23/23 mm). Center a sphere on the shoulder pivot. Set `L` to 23 mm times the first median. In local mm the head is `[-74, rise, 0]` and the epicondylar midpoint is `[-3, 13.5, -7]`. Thus `rise = 13.5 + sqrt(L² − 71² − 7²)`. The shoulder-to-elbow distance `hypot(rise, 74)` rounds to **277 mm**, not `L`. Scale the distal span `[64, 1, -8]` by the second median times `L` divided by its original length. Rotate about local +Z around the midpoint until inclination matches the third median. The rounded recipe uses scale 0.945 and 18.6° of local roll. Taper both changes between 28 and 80 mm above the elbow. This modifies the loft, both epicondyles and the ligament guides together.

**Reject a whole-end transform.** Rolling the joint surfaces too made the radius cross the humerus in deep flexion. Keep the procedural capitulum and trochlea on the existing hinge. Recess two proximal crest controls by 2 mm in both lateral and anterior coordinates. Sweeping −40° to 120° shoulder flexion with 0° to 100° abduction in 5° steps reduced poses with humerus/clavicle/scapula crossings from 5 to 0 out of 693 bilateral poses. The fitted arm also cleared the separate 780-pose elbow grid on each side. This tests discrete geometry, not articular motion or cartilage contact. The correction does not change the default rig or the earlier atlas study.

**Rebind and retest.** Unrestricted nearest-triangle projection moved one virtual origin to the trochlea. Restrict both to the generated medial epicondyle triangles. Reusing the old slack lengths left the extension-side fiber inactive. Set each nominal rest length from its own projected span at 68° or 75° at zero yaw, minus 2 mm times body scale, then add the user slack in metres. The angles preserve a slack window around 72° at the reference size and default settings. These are engineering choices, not measured ligament insertions or material properties. The fitted 32 N hold is 93.99° vs 105.28° unloaded. Disabling ligament torque changes the motion by up to 0.587°. The maximum 960/1920 Hz release difference across 810 tests is 0.238°. The fitted lift passed 104,752,608 enclosure samples at rest and all 361 frames. See [offline checks](../README.md#verify-offline).

### Elbow leverage

[Murray, Buchanan & Delp (2000), methods and table 2](https://nmbl.stanford.edu/publications/pdf/Murray2000.pdf) estimated moment arms from tendon excursion in ten cadaveric arms (nine for brachialis), at neutral forearm rotation. The modeled lift uses zero twist; the two neutral poses have not been registered. `node tools/tissue.mjs` measures the signed mean by dividing negative excursion by angular travel in radians, and estimates peak magnitude on a 1° grid. The comparison below uses absolute values in mm, converting the paper's cm. It compares our analytic curves to group summaries of filtered measurements.

| Proxy / study comparator | Elbow interval | Model mean / peak | Study mean / peak |
| --- | --- | ---: | ---: |
| Biceps | 20–120° | 38.93 / 44.66 | 37 / 47 |
| Brachialis | 20–120° | 22.20 / 25.37 | 21 / 26 |
| Triceps | 30–120° | 19.87 / 23.59 | 20 / 23 |

The comparison informed guide and insertion choices. It is not independent validation. Moving the brachialis seed from 28 to 24 mm below the joint, with a short ulnar lead to the surface, changed mean / peak leverage from 24.45 / 27.92 mm at `1470c26` to 22.20 / 25.37 mm. A closer fit to the mean alone pierced the ulna. `node tools/tissue.mjs --sweep` checks both flexor centerlines, including leads, against the three long bones at 0–145° in 1° steps. It does not check tendon thickness. Compare a separate measured curve before claiming predictive motion.

### OpenSim muscle parameters

**Gait2392 changes in [leg-muscles.mjs](../src/anatomy/leg-muscles.mjs).** Fifteen left-side entries are mirrored and checked against both sides of the credited release below. The table stores projected force `Fmax × cos(pennation)` rounded to 0.01 N, optimal fiber length and tendon slack in mm. Force scales with squared height ratio. Split each new neutral route by the source fiber-to-slack ratio rather than copying absolute lengths onto different bone geometry. Use the common 10/40 ms response constants. We authored the route guides, mesh projections, hinge axes, patellar transfer, radii, controller and supported action. Our knee flexion is positive, unlike the source. We do not run the source moving or conditional points. See [supported kick](tissue.md#supported-kick) for the numerical checks and scope.

**Model data, not participant measurements.** Both pinned OpenSim 4 XML files explicitly grant [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) in their credits. Preserve the relevant author, title, source, license and description of changes with adaptations. This review does not cover referenced meshes or software. Download only the two linked files as original bytes into `out/qa/opensim/`:

- [Arm26 · arm26.osim](https://raw.githubusercontent.com/opensim-org/opensim-models/d9b05d470b1a481c222372c85b75772faf8f7792/Models/Arm26/arm26.osim) — OpenSim Development Team (J. Reinbolt, A. Seth, A. Habib, S. Hamner), adapted from Kate Holzbaur's [upper extremity model](https://doi.org/10.1007/s10439-005-3320-7). Six right-arm muscle entries, 32 fixed path points and four wrap surfaces. The forearm and hand are one rigid body; this cannot establish forearm twist.
- [Gait2392 · gait2392_thelen2003muscle.osim](https://raw.githubusercontent.com/opensim-org/opensim-models/d9b05d470b1a481c222372c85b75772faf8f7792/Models/Gait2392_Simbody/gait2392_thelen2003muscle.osim) — D.G. Thelen, A. Seth, F.C. Anderson, S.L. Delp, J.P. Loan, M.G. Hoy, F.E. Zajac, E.L. Topp and J.M. Rosen. The 92 bilateral leg and trunk entries include 288 fixed, 26 conditional and eight moving points. The source replaces explicit patella motion with moving quadriceps points in the tibial frame. Do not copy those positions onto our patella or sum multi-joint muscles into independent hinges.

```sh
python tools/opensim.py out/qa/opensim
node tools/calibration.mjs out/qa/opensim/anatomy.json
```

The optional [Python 3 extractor](../tools/opensim.py) uses only the standard library. It checks SHA-256 before parsing and writes a numeric selection to `anatomy.json` beside the inputs with credits and revision. It retains joint offsets, axes, function types and knots, point order and conditions, wrap routing, masses, centers, inertias, fiber and tendon lengths, pennation, force and response times. It does not evaluate OpenSim's splines or wrapping solver. Do not add segment masses across models or count the entries as distinct muscles in one person.

Values remain in the named **source-local** frames (m, kg, s, N, rad; pelvis translations in m). For direction comparisons OpenSim forward/up/right maps to Marrowfield left/up/anterior as `(−Z,Y,X)` before any optional side reflection. Do not treat this basis change as anatomical registration. With shoulder fixed, only the last segment of the unwrapped Arm26 `BICshort` path changes length across the elbow. [The check](../tools/calibration.mjs) subtracts each joint-frame offset and rotates the distal endpoint about the source's oblique axis. Positive flexion starts at the model zero in both rigs. Compare scalar `−dL/dq` at 10–120° every degree using centered differences at 0.0001 and 0.00001 rad. The default game biceps differs by 4.47 mm mean absolute and 12.60 mm maximum. This is a model comparison, not observed human error.

**Adaptation shipped in [elbow.mjs](../src/anatomy/elbow.mjs).** For each group, sum `max_isometric_force × cos(pennation_angle_at_optimal)` across its heads, round to 0.01 N and scale by squared character height relative to 1.76 m. This assumes simultaneous optimal activation, not a measured strength limit. Biceps (`BIClong`, `BICshort`): 1059.86 N; brachialis (`BRA`): 987.26 N; triceps (`TRIlong`, `TRIlat`, `TRImed`): 2014.30 N. Each elbow uses the source's common 10/40 ms time constants in our own first-order filter. The calibration check verifies forces on both sides, step response, and retention of moving and conditional knee points. Fiber lengths and tendon slack stay procedural: our free spans start at guides, not the source origins.

### Solver and interchange: borrow questions, not implementations

Use the setup of [Jolt v5.3.0's hinge spring](https://github.com/jrouwe/JoltPhysics/blob/v5.3.0/UnitTests/Physics/HingeConstraintTests.cpp) ([MIT](https://github.com/jrouwe/JoltPhysics/blob/v5.3.0/LICENSE)) to challenge our [semi-implicit hinge](../src/physics/hinge.mjs). No Jolt code, binary or harness is needed. Compare against the continuous solution, **not** Jolt's integrator tolerance. With no gravity, torque is `−I(ω²θ + 2a θ̇)`, where `ω = 2πf`, `a = ζω` and damped frequency `b = √(ω² − a²)`. For zero initial speed the solution is `θ₀ exp(−at) [cos(bt) + a sin(bt)/b]`.

Run `node tools/lift-check.mjs`. The [test](../tools/lift-check.mjs) starts at 100° with a 2 Hz natural frequency and damping ratio 0.1. At the same 120 observation times for each rate, both peak errors must fall below 55% of the preceding rate's errors. Inertia cancels from this torque law; this checks integration, not the estimated arm mass.

| Hz | Peak angle error (°) | Peak speed error (rad/s) |
| ---: | ---: | ---: |
| 120 | 5.221 | 0.460 |
| 240 | 2.589 | 0.220 |
| 480 | 1.290 | 0.107 |
| 960 | 0.644 | 0.053 |

Error roughly halves with each halving of the step. The [lift's 0.5° refinement guard](study.md#reuse-and-reproduce) is scene-specific, not a universal accuracy claim. Keep the [Khronos validator](https://github.com/KhronosGroup/glTF-Validator) as optional external QA for baked GLB, never a player dependency.

## Selected for offline comparisons, not yet imported

| Priority and source | What it saves | Boundary and acceptance check |
| --- | --- | --- |
| 1 · More humerus variation — [Henninger v1.11](https://zenodo.org/records/19077748), CC BY 4.0 | The [landmark fit](#humerus-landmark-profile) uses CSVs only. Compare the next profile against actual surfaces. | Check mesh units and head-sphere fitting against the original data. Keep paired specimens together and use a separate sample to test generalization. |
| 2 · Playback — [HLM-MOCAP v1](https://doi.org/10.17632/6nwppg5syn.1), CC BY 4.0, [methods](https://doi.org/10.1016/j.dib.2026.112849) | Start with one near-planar reach from the trial CSVs, not time-normalized group averages. The release covers 40 participants sampled at 200 Hz. | Check file terms and marker units, convert mm to m and frames to seconds. Compute bend from shoulder→elbow and elbow→wrist directions. Compare peak-speed timing, wrist-path error and out-of-plane residual to a duration-matched clip. Measure position and velocity at both handoffs. Markers do not establish force or full forearm twist. |
| 3 · Carpal motion — [Mayo wrist Data v2](https://doi.org/10.5281/zenodo.18353473), CC BY 4.0 | Once the wrist articulates, compare native carpal motion with bone-to-radius transforms, not a new scan pipeline. | Small, task-specific right-hand sample. Verify axis order, translation units, STL scale and time base. Do not use the [separate Models release](https://doi.org/10.5281/zenodo.18354296), CC BY-NC 4.0. |

## Keep as engineering references

- **Contact:** [FCL 0.7.0 capsule cases](https://github.com/flexible-collision-library/fcl/blob/0.7.0/test/test_fcl_capsule_capsule.cpp) (BSD notice in file). Independently derive signed capsule gaps. Include parallel, zero-length and swapped endpoints. A 50 mm normal separation minus radii of 20 and 10 mm leaves 20 mm. Capsules cannot certify triangle clearance.
- **Ligaments:** [PositionBasedDynamics distance projection](https://github.com/InteractiveComputerGraphics/PositionBasedDynamics/blob/10a70bc146a97873dc3c8fef372f5217e010542e/PositionBasedDynamics/XPBD.cpp) ([MIT](https://github.com/InteractiveComputerGraphics/PositionBasedDynamics/blob/10a70bc146a97873dc3c8fef372f5217e010542e/LICENSE)). Check compliance divided by squared time step and accumulated multiplier against the [XPBD paper](https://doi.org/10.1145/2994258.2994272). A bilateral distance constraint alone is not a tension-only ligament. No vendor library or bundled dependencies.
- **Animation:** [Khronos cubic rotation fixture](https://github.com/KhronosGroup/glTF-Asset-Generator/blob/3d99767e9a67fbfe109f0d298c1e8d909bcac9db/Output/Positive/Animation_Node/Animation_Node_05.gltf) ([MIT](https://github.com/KhronosGroup/glTF-Asset-Generator/blob/3d99767e9a67fbfe109f0d298c1e8d909bcac9db/LICENSE)) is a channel layout reference. `node tools/lift-check.mjs` exports an original constant-speed turn at unevenly spaced keys, decodes both quaternion tangents per key and evaluates each interval at one quarter using its own duration. This checks derivative units in our writer, not a particular viewer. No bundled assets.

## Hold or exclude

| Decision | Reason to keep out of the project |
| --- | --- |
| Defer [Rajagopal 2016](https://github.com/opensim-org/opensim-models/blob/d9b05d470b1a481c222372c85b75772faf8f7792/Models/Rajagopal/Rajagopal2016.osim) | Useful two-axis convention check, not an upper-limb muscle dataset. Confirm the [release](https://simtk.org/projects/full_body) grant against the exact Git revision and assets before extracting values. |
| Use [CMU](https://mocap.cs.cmu.edu/) for [captured motion](mocap.md); defer the [functional hand collection](https://doi.org/10.6084/m9.figshare.c.7720187.v1) | CMU provides whole-body timing, not detailed finger contacts. Keep motion data out of Git. The hand collection includes clinical and participant attributes. Revisit only the minimum nonclinical kinematics after file-level review. |
| Hold [DAS3](https://simtk.org/frs/?group_id=322), [subject-specific elbow models](https://github.com/VaibhavThkr/Elbow-Ligaments-model/tree/42aa6e62834a77f70e5b51a5b3dfd3f0acb54f7a) and [OpenSkeleton](https://zenodo.org/records/22833546) | Mixed release/upstream terms, subject-level data or uncertain coverage of derived geometry. Do not infer clearance from software notices. Check [NMDID restrictions](https://nmdid.unm.edu/resources/data-use) before considering any derived scans. |
| Exclude [MoBL-ARMS](https://simtk.org/frs/?group_id=657) and hold [MyoArm](https://github.com/MyoHub/myo_sim/blob/5cd36ee4d823bced6cbd7c02424458ed0fefb2b2/myo_sim/models/arm/README.md) | MoBL requires separate commercial permission. MyoArm identifies MoBL as a source; do not rely on the downstream repository license alone. |
| Exclude [LaFAN1](https://github.com/ubisoft/ubisoft-laforge-animation-dataset), [InterHand2.6M](https://github.com/facebookresearch/InterHand2.6M) and [GRAB](https://grab.is.tue.mpg.de/license.html) | Noncommercial or redistribution restrictions conflict with a reusable commercial-capable toolkit. |
| Skip [raw upper-limb CT](https://doi.org/10.7910/DVN/TJTSCM) | Segmentation, coverage checks and privacy review cost more than starting from released landmarks for this gate. |

## Before a reference can ship

1. Pin the exact file, upstream lineage, version, checksum, authors, data and code terms separately. Record intended use, attribution, changes and redistribution conditions. Public access alone is insufficient. Stop if uncertain, including for derived fits.
2. Keep inputs local and out of Git. Avoid participant metadata. Document units, axis mapping, handedness, scaling, sampling, joint zero, population, uncertainty and exclusions. Never build a runtime downloader.
3. Choose a measurable baseline, hold out independent observations and report errors and costs on equivalent workloads. Reject new complexity without demonstrated benefit. A second simulator is not experimental evidence.
4. Require a separate review before publishing even a derived fixture. Ship only justified, traceable parameters or original algorithms. Rebuild the editor and bake without the reference folder, external packages or network access.
