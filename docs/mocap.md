# Recorded movement library

Use Node 22+ at the project root. Only `--download` requests network access. The search index and recordings are independent, cached in ignored `out/mocap/`. The runtime needs neither the network nor a muscle solver.

```sh
node tools/motion-search.mjs --download
node tools/motion-search.mjs cartwheel
node tools/mocap.mjs --download
node tools/mocap.mjs walk run reach
```

If Node cannot verify the server certificate but the OS trusts it, use a recent Node with `node --use-system-ca tools/mocap.mjs --download` and the same flag for search. Keep TLS verification enabled.

Search matches a phrase or ID in the [CMU catalog](https://mocap.cs.cmu.edu/search.php?subjectnumber=%25&motion=%25). No query lists the curated entries. Of 2,435 distinct AMC IDs indexed during intake, only these 19 have pinned SHA-256 checks and tested exports. Pass any subset by name to build just those files, e.g. `out/mocap/crawl.glb`.

| Movement | Export names |
| --- | --- |
| Travel | walk, run, right-turn, stairs, crouch, crouch-backward, crawl |
| Daily activity | reach, sit-stand, pickup-carry, wave |
| Athletics | jump, hop, balance, exercise, dribble, soccer |
| Dance and acrobatics | pirouette, cartwheel |

Outside the export catalog, the [walking benchmark](walking.md#gait-comparison) pins six comparison trials and [floor practice](walking.md#floor-practice) pins four more takes for five movement tracks. These files are optional and share the same source terms.

The [acrobatics reference tool](../tools/acrobatics-reference.mjs) reuses the jump and hop and pins two extra 60 Hz reference takes. The [playable moves](walking.md#jumps-and-acrobatics) use procedural joint targets and contact constraints. The recordings stay in the local cache.

## What survives transfer

`src/io/acclaim.mjs` accepts the selected CMU full-frame, degree-based ASF/AMC convention, not every Acclaim variant. Apply each bone's ordered rotations in its ASF basis and compose through the hierarchy. Convert [CMU units](https://mocap.cs.cmu.edu/faqs.php) to metres (0.056444 per unit). `src/motion/retarget.mjs` maps world rotations onto the body's own segment lengths, recenters horizontal travel and scales the hip trajectory by leg length. The target uses +Y up, +Z forward. Keep both sides distinct. The GLBs retain travel and original duration; they are not seamless loops. The original 120 Hz samples are baked at 60 Hz plus the final key if necessary. Check rates before adding clips: some catalog entries use 60 Hz.

Run `node tools/acclaim-check.mjs` offline for an analytic two-link test. The export command checks spine pivot continuity, chest and calibrated head orientations, and both upper arms, forearms, thighs and shins against source directions at **every source frame** (peak limb error below 0.01°). It separately decodes every exported key and checks the skin against the retargeted mesh (worst below 1 mm). Both comparisons use the same source parser. Neither measures agreement with independent marker observations.

Across the 19 takes, hip-relative wrist RMS differences range from 35.0 to 95.5 mm and ankle RMS differences from 8.7 to 83.0 mm, without normalizing body size. Different proportions, estimated shoulder motion and simplified spine motion affect endpoint paths. Feet and hands are not locked to surfaces. Props, stairs, self-collision and tissue forces are not reconstructed. Use [the comparison shorts](shorts.md#motion-capture) to inspect motion, not to infer contact.

The wrist follows the captured hand frame. [Digit angles, girdle motion and changes in skin relief](hands.md#what-is-captured) are estimates. The grouped CMU finger channels in these takes do not describe individual joints. A partial set of finger angles can override the estimates per frame without changing the recorded wrist or the other hand.

## Upper-body posture

Interpolate the three captured rotation intervals from root to thorax over five lumbar joints, and the three from thorax to head over seven cervical joints. Blend world orientations on the short quaternion arc within each frame, then anchor each joint at its parent's transformed [pivot](../src/anatomy/spine.mjs). This distributes the bend spatially without time filtering. The rib cage still moves as one unit.

`retargetCmu` accepts an optional `headPitchRad` on the clip (default zero). The [collection](../tools/captures.mjs) adds 11° of local forward pitch to the neck and head channels of subject 02 only (walk, run and jump). This is an artistic neutral-pose adjustment, not eye tracking. Median head pitch changes from 5.6° up to 5.3° down in the walk and from 12.8° up to 1.8° up in the run. `node tools/mocap.mjs walk run` checks both medians stay within 8° of level for these two takes. Do not impose that range on other actions. Use `retargetCmu(rig, { ...clip, headPitchRad: 0 })` for the unadjusted rotations. Blended clips must agree on calibration.

## Walk to run with local physics

After fetching `walk` and `run`, run `node tools/transition.mjs`. Compare `out/mocap/transition.glb` (playback) and `out/mocap/reaction.glb` (same playback with a local elbow torque). Both last 2.9 seconds. Run `node tools/shorts.mjs transition --preview` or omit `--preview` for the local `17-transition.mp4` comparison.

`strideTransition` expects two captures on the same ASF skeleton, sample rate and travel heading. The demo manually pairs right support to right support: zero-based walk frames 174–304 with run frames 20–106. The 108-tick overlap starts at 1.45 s. Invert the integral of a smoothstep blend of stride periods for phase. Blend world rotations along the short quaternion arc, rebuild endpoints from rest offsets and accumulate horizontal travel increments instead of mixing unrelated starting positions. This is a chosen transition, not automatic phase detection or foot locking.

`elbowResponse` advances a flexion offset using the existing hinge inertia, relative angular stops, a 32 N·m/rad spring and 3.2 N·m·s/rad damping. Apply a scripted +16 N·m pulse for 150 ms at the blend start. No collision detection or upstream momentum transfer is implied. With no torque, release the offset once below 0.00001 rad and 0.0001 rad/s. Skip integration at rest. The elbow, forearm and hand response is a playback approximation, not reconstructed muscle activity.

The demo advances 4.72 m. Across the two boundaries the largest adjacent change in forward hip speed is 0.113 m/s. Wrist deviation peaks at 106 mm; doubling the solver rate from 240 to 480 Hz changes wrist position by at most 1.89 mm. The check requires exact baseline frames by 2.5 s, unchanged unrelated transforms throughout, and less than 1 mm skin error after decoding each export. `node tools/acclaim-check.mjs` also checks an artificial origin jump, opposite sides of the angle wrap, segment length and bilateral release without downloads.

## Source

[CMU Graphics Lab](https://mocap.cs.cmu.edu/) permits inclusion in commercial products but prohibits direct resale of motion data, including converted data. Do not commit raw recordings or generated exports. The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.
