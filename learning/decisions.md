# Evidence and decisions

## L001

**Owner direction · 2026-12-12 · toolkit.** Reuse the same building blocks across games. Isolate mechanical laws and data from applications. Explicit procedural recipes make the result inspectable; a renderer may be replaced without changing what the body does. Guard: generate motion with no display. Revisit the implementation language, not the boundary, if profiling identifies a bottleneck.

## L002

**Gait comparison · 2026-12-18.** Separate arm timing from swing size. In a slow walk, adjusting amplitude alone left the wrists passing late. Compare signed wrist and ankle separation at the same normalized step phases and check cadence separately. Record the speed cap. Keep a separate performer out of tuning and report residuals even when the average improves. Guard with [the gait comparison](../docs/walking.md#gait-comparison) and the planted-foot and steering checks.

**Walking and balance · 2026-12-18.** Sweep input changes across the stride. Reversing into a diagonal turn late in swing caused falls at two of 25 release times until a braking step was allowed. Preserve steering input through a catch step. Check that the swing foot carries zero load, the planted anchor stays fixed through heel lift and the posed skin clears the floor even during a fall. Run `node tools/walking.mjs`. Stability alone leaves human timing and style [unverified](../docs/walking.md#checks-and-boundaries).

**Owner feedback and experiment · 2026-12-18 · coordinated movement.** Isolated limb actions looked unnatural. When a hand target or impulse changes balance, include the free pelvis, trunk, opposite arm, legs and ground reactions. A matching wrist or an upright drawing does not prove support. Verify free fall with no contacts, collapse with drive off and the same push with stepping enabled and disabled. A probe-only test missed fingers and torso below the floor; measure the posed skin too. Run `node tools/balance.mjs` and keep [the planar limits](../docs/balance.md#checks-and-boundaries) explicit. Captured timing can guide the action without overriding contact.

**Experiment · 2026-12-13 · missing motion.** Matching the wrist did not animate the fingers. Both grouped finger channels were constant across 19 CMU takes; large thumb Euler changes could coexist with a stationary direction relative to the palm. Check parent-relative motion before trusting channel names or ranges. Preserve useful capture, allow per-joint overrides and label gesture and muscle-shape estimates separately. Keep them out of the reduced tissue solve. Guard both sides with `node tools/hands.mjs`, `node tools/enclosure.mjs --hands --full` and the [loaded transition](../docs/hands.md#checks).

**Experiment · 2026-12-12 · stride handoff.** Match support phases before mixing clips. Different capture origins must not contribute to character velocity. Measure forward travel at the transformed hip center rather than the translation column of a rotating pelvis frame. `node tools/transition.mjs` checks both seams, regional isolation, time-step sensitivity and release against a no-torque take. This does not establish planted-foot accuracy.

**Owner direction · 2026-12-12 · recorded movement.** For natural playback, drive the assembled character directly from recordings. This narrows L011 for animation only. Do not infer muscle activity from a successful replay. Check directions and hip-relative endpoint paths separately with `node tools/mocap.mjs` because matching orientations on different bodies can still miss a grip or the ground.

**Owner direction · 2026-12-12 · animation.** Most frames need convincing playback, not a full solve. Share a pose representation and initialize the active joint from clip position and velocity. Guard: compare the entry and exit seams; the untouched skeleton must not move because a forearm became dynamic. Revisit the simulated region when a contact transfers momentum beyond it.

**Experiment · 2026-12-12 · replay quality.** A 0.33 mm RMS pose-only result hid a 21.30 mm local error on the target kick. A sparse displacement cache brought the worst sampled error below 0.4 mm for the matching rest mesh. Check maxima as well as mean errors across all frames with `node tools/target.mjs --full --profile`. Reject shape mismatches; retargeting a joint track does not transfer tissue offsets or guarantee contact.

**Experiment · 2026-12-12 · switching authority.** During recovery from a ball strike, a small joint angle difference masked nearly 5 mm of fiber-length error; the angles diverged again as the leg returned. Require separation and sustained agreement of internal states, not just pose and speed. Compare `node tools/authority.mjs --profile` with continuous simulation. Count the initial reference solve separately from the cost of each subsequent edit.

**Experiment · 2026-12-12 · portable playback.** A blended skin band can be baked as a single virtual joint; the remaining tissue and fold offsets are sparse in its rest frame. Separate these terms before compression. `node tools/animate.mjs --target --check` decodes the final file and compares every key, including prop translation. A format validator checks structure, not whether the movement survived. Do not treat these joints as retargetable anatomical bones.

## L003

**Owner direction · 2026-12-12 · gameplay.** Abilities should have mechanical consequences. A change to gravity, traction or muscle capacity must specify the affected actor, place and time, and stop applying outside them. Guard: check all three boundaries and verify the original parameters survive. Revisit composition rules when overlapping effects become necessary.

## L004

**Owner direction · 2026-12-12 · collaboration.** Different tasks need different levels of review. A mode determines when to show work and wait, not whether feedback matters. Guard: an interactive step has a stated approval boundary; steering steps have a visible choice and result. The initial default is provisional, not an owner preference.

## L005

**Experiment · 2026-12-12 · gate 0 only.** Halving the time step changed the default loaded lift by at most 0.409° at the exported sample times. Keep 240 Hz as a provisional rate for this hinge, with a 0.5° refinement guard. In 324 runs (three heights, widths and forearm factors, four forces and three rates), sampled angles remained bounded and playback matched at both seams. This does not validate the anatomy or establish an engine-wide tick rate. Repeat the [study](../docs/study.md#reuse-and-reproduce) when inertia, stiffness, integration or contact changes; set a new tolerance for each new physical model.

**Experiment · 2026-12-12 · passive release.** The default 480/960 Hz difference was 0.1006°, but a short, light arm at 18 N/mm, 8° yaw and zero extra slack reached 0.5169°. At 960/1920 Hz the peak across 810 releases fell to 0.2583°. Use 960 Hz only for this offline bake; leave lift cadence alone. Guard with `node tools/passive.mjs --sweep` and include the stiffness/inertia extremes in future calibration. More slack can legitimately remove all tension at a stop; test restoring signs on known loaded cases and zero drift separately.

## L006

**Owner direction · 2026-12-12 · toolkit.** Public datasets and repositories should shorten the path to a measurable result without replacing first-principles code. Prefer optional offline measurements and independent benchmarks. A code license is not an asset license. Guard: review the [exact release and intended use](../docs/references.md), reproduce the result with a small check, and regenerate both demos without the external files or a network. Reconsider a dependency only for a demonstrated bottleneck, with costs and provenance accounted for.

**Owner direction and experiment · 2026-12-12 · parameter transfer.** Use compatible external parameters directly when useful. Preserve the native mechanics and test the mapping. Arm26 force and timing transfer to reduced elbow groups; its tendon lengths describe different paths. Fitting a lever alone put a flexor through bone. Guard: reproduce the [head aggregation and timing](../docs/references.md#opensim-muscle-parameters) offline and sweep both free spans and fixed leads against bone triangles with `node tools/tissue.mjs --sweep`. Revisit the reduction when paths span several simulated joints.

## L007

**Experiment · 2026-12-12 · arm proxies.** Mirroring and axis alignment passed even when 34 distinct bone pairs crossed in the opening pose. Tapered digit ends and wrist spacing fixed the opening pose but left two pairs crossing at 145° bend and 125° turn. Shaping the elbow around the existing pivot cleared that pose; stressing yaw and width then exposed additional clashes. After revising the joint ends and radial bow, the default 5° elbow grid passed 780 poses on each side. Guard: run `node tools/clearance.mjs --sweep`, repeat on edited widths and yaw, and inspect three projections. Preserve the stress case; do not narrow the motion range to hide it. The [atlas](../docs/references.md) still shows shape differences. Check distances and held-out landmarks before using the meshes for physical constraints.

**Experiment · 2026-12-12 · geometric fit.** [Registering the arm as one unit](../docs/references.md#whole-arm-registration) reduced right shaft-center RMS from 22.46 to 6.92 mm, but the direction between the humeral end features diverged by 32.21° instead of 5.08°. Both variants passed the crossing grid. Keep the fit objective separate from independent end-feature and contact checks. Do not select a new rest pose on shaft error alone.

**Experiment · 2026-12-12 · clearance.** A fixed lateral convention and an extra 13° forearm tilt reduced all four end errors while introducing a humerus–radius crossing. The closest humerus–ulna pair in each atlas arm was edge–edge, missed by the vertex-only estimate. Use `node tools/proximity.mjs` and the [atlas-backed registration check](../docs/references.md#whole-arm-registration). Check direction, end positions and triangle clearance together. Never use an unsigned gap as a penetration depth.

**Experiment · 2026-12-12 · regional reattachment.** The [humeral fit](../docs/references.md#humerus-landmark-profile) moved a nearest-triangle origin onto the trochlea. The anchor was numerically attached but on the wrong structure. Old slack lengths also disabled one fiber. Preserve the allowed triangle region through shape changes, recompute rest lengths from a stated reference posture and test opposing torques and the quiet window. `node tools/humerus.mjs` also checks combined shoulder motions: separate pitch and abduction sweeps missed five crossings. Recheck active motion with `node tools/tissue.mjs --landmarks --sweep`.

## L008

**Owner direction · 2026-12-12 · project.** Preserve development progress in short annotated videos for later social editing. Before changing an observable behavior, keep its reproducible input or local snapshot. At a visible milestone, render one clear comparison or demonstration using the actual project. Guard: verify any claims, inspect the [vertical cut](../docs/shorts.md) at phone size without sound, then decode the final video and audio. Keep generated footage outside Git. Preparing a clip is not permission to post it. Revisit the format when editorial feedback changes it.

## L009

**Experiment · 2026-12-12 · skeletal rig.** A passing arm sweep did not prevent 47 crossing pairs in the first whole-body rest pose. Reworking the joint ends and rib roots cleared the default rest and 72 stride samples, not all manual poses. Keep canonical dimensions and attachments on 120 templates, independent transforms and picking IDs on 206 instances. Guard: check all instances together with `node tools/body.mjs --sweep`, then edit one tibia, mirror the selection and reopen the saved pose. The width and attachment must match while a one-sided knee bend stays one-sided. Revisit shared shapes when intentional asymmetry is required.

**Experiment · 2026-12-12 · range coverage.** Despite that passing stride, the first 5° sweep detected scapula/humerus crossings from 45° abduction and femur/tibia crossings from 105° knee bend. A slide alone needed 29 mm at 135°, past the original plateau edge. Shaping both ends plus a smaller slide and raising the shoulder arch cleared the default samples. Keep the 82 independent bilateral poses in the [whole-body guard](../docs/workbench.md#checking-for-intersections); do not infer joint clearance from an animation that never reaches the limits.

## L010

**Experiment · 2026-12-12 · visual deformation.** The first surface had paired edges yet showed shoulder peaks, an underarm fold and a front-only shading feature on the back. A jaw rotation moved the chin without opening the lips. Keep the visual layer downstream of the pose. Cancel the rest reflection before blending paired joints; check rest recovery, mirrored centers and rotated poses with `node tools/character.mjs --sweep`. Inspect the front, back, profile and isolated joint motion as well as a stride. Revisit when tissue forces or sliding layers are introduced: neither edge pairing nor a clean silhouette establishes physical contact or volume preservation.

**Experiment · 2026-12-12 · enclosure.** The previous pose had closed skin edges but 174 exposed bone vertices across 28 parts at rest. Testing every intersection with every overlapping shell overcounted problems; a vertices-only check missed a long tendon crossing the inner elbow crease. Use signed crossings on the combined closed envelope, include edge and face samples, and check open panels separately with actual triangle intersections. Reconstruct each attachment from the posed bone's triangle, not the solver's copy of its coordinates. Keep the [full lift check](../docs/tissue.md#enclosure) and do not infer correct human insertion sites from zero detachment.

**Experiment · 2026-12-13 · posture.** Passing limb direction and export checks left a raised chin and a blocky shoulder line. Compare the same recorded keys in profile and front view to separate a capture-frame offset from a rest-shape problem. Keep neutral corrections scoped to the source, not a global head clamp. Check adjacent spine pivots and chest/head orientations with `node tools/mocap.mjs walk run`; perturb intermediate spine frames separately in `node tools/character.mjs --sweep` to catch skin that bypasses them. Recheck fascia panels after smoothing: enclosed bone vertices alone missed a scapula crossing.

**Owner direction · 2026-12-13 · invisible joins.** Build the anatomical layers first. A closed mesh per part left 32 separate primary shells and visible attachment lines even though every edge was paired and bone samples were enclosed. Require a single edge-connected skin excluding cosmetics. Join open contours with shared vertices and continuous shading rather than hiding caps. Test a local change to internal tissue at fixed pose and inspect the same pose from several angles, especially the neck, thumb base and toe webs. Keep the [rest fit](../docs/tissue.md#rest-fit) and [topology checks](../docs/workbench.md#skin-preview) independent.

**Owner direction · 2026-12-13 · grip order.** A fist closes with the thumb outside the folded fingers. Bone clearance alone missed thumb skin passing through fingers. Test the free digit surfaces throughout closure and reopening, and check the thumb's side and distance relative to the index and middle fingers in the moving palm frame. Repeat at several hand lengths. Do not equate this [gesture guard](../docs/hands.md#checks) with a general self-contact solve.

## L011

**Owner feedback and experiment · 2026-12-14 · missing muscle coverage.** A working lift left much of the rib cage and back bare. Inspect the front, back and closing hand at matched poses. Count regional paths, distinct labels and force-producing units separately: adding strips to a broad muscle must not multiply its torque. Check bilateral attachment, signed shortening, fixed-skeleton skin response and enclosure across moving poses with `node tools/musculature.mjs --full`. [Coverage and limits](../docs/musculature.md) distinguish pose-driven shape from actuation.

**Owner direction · 2026-12-12 · milestone semantics.** A named end layer is a stopping condition, not permission to skip earlier ones. For a character, trace bones → passive constraints → active muscle and tendon → connective tissue → skin. The pose-only surface from `7984866` is a comparison or playback approximation, not completion of that chain. Check that removing an intermediate response changes the result even at a matched pose. Report which regions are actually solved and which are prescribed. Only take an appearance-only shortcut when explicitly requested.

**Experiment · 2026-12-12 · causal guard.** The [fixed-pose test](../docs/tissue.md#check-the-links) separates contraction from changes in joint angles. A visually convincing lift also hid a wrist path that reversed its moment arm and muscle bellies crossing fascia between key poses. Keep the signed derivative sweep and intermediate triangle probes in `node tools/tissue.mjs --sweep`. Neither passing those checks nor showing all layers proves containment of every bone.

**Experiment · 2026-12-12 · multi-joint paths.** A muscle crossing several joints has one tension, not a fresh force budget at each joint. On the supported kick, verify every axis against the derivative of the independently posed span sum. The patella turns at half knee speed: both tendon spans need that chain-rule factor. The first routing passed neutral leverage but crossed the thigh panels in flexion. Run `node tools/legs.mjs --full` and `node tools/enclosure.mjs --kick --full` together. Recheck if the knee slide enters the solved range.

**Experiment · 2026-12-12 · motion coverage.** The kick alone never reached the extension angles at which two hamstring guides reversed leverage. Test each modeled axis through its declared range independently of the visible takes. Keep both that sweep and the combined moving poses in `tools/legs.mjs`.
