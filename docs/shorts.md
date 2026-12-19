# Progress clips

Capture a visible change while the earlier state is still reproducible. Make the point understandable on mute. Render the actual project assets, not a reconstruction of what a future system might do. Keep previews, video and baseline geometry in ignored `out/`. No command here posts anything.

## Cuts

Cut 47 uses the [ProtoMotions motor lab](soma.md) export. Run `node tools/shorts.mjs soma --preview` and omit the flag for `out/clips/47-soma.mp4`. The two walks at the end start identically. One receives a 15 N·s push and the other loses motor power. Keep the clip local pending review of the upstream motion terms.

| File in `out/clips/` | What it shows | What it does not claim |
| --- | --- | --- |
| `01-arm.mp4` | Three long bones, eight carpals, five metacarpals and fourteen phalanges assemble. Bend and turn use separate axes. | The assembly is an exploded view. Fingers are not independently actuated. |
| `02-elbow.mp4` | A matched-pose wipe between `a869c19` and `e3c38f0` at 145° bend and 125° turn. Red highlights whole humeral triangles pierced by the forearm surfaces, including hidden faces. | The count is for the [5° grid](workbench.md#checking-for-intersections) of the three long bones with default dimensions and yaw. It is not a continuous clearance guarantee. |
| `03-body.mp4` | The 30-bone arm expands to the `e95fb46` rig. Twelve rib meshes mirror into 24 ribs. A knee close-up shows the patella following half the bend angle. The final stride uses the workbench's motion function. | The assembly is exploded for illustration. The 206 bones share 120 meshes. The stride has no ground contact or balance simulation. |
| `04-passive.mp4` | The [passive elbow](workbench.md#passive-elbow) from `3162791` releases at 140°. The first 1.5 s replay at quarter speed with live tension in N. A second release at 72° stays still. | Lines show virtual straight paths, not measured ligament insertions. This is a gravity-free hinge with damping, not a medical model. |
| `05-skin.mp4` | Wipe from the 206 bones to the [assembled surface](workbench.md#skin-preview) at the same pose and camera angle. Turn the head and replay the authored stride from two distances. | Visual joint blending, not active muscle, cloth or tissue physics. |
| `06-tissue.mp4` | [Muscle lift](tissue.md) at half speed: elbow ligaments, tendon force under a 32 N palm load, fascia displacement, then the coupled character lowering both arms. | Reduced muscle groups and authored paths, not measured anatomy or balance. The readout is simulated tension, not a motion-capture measurement. |
| `07-anchors.mp4` | The two modeled flexor insertions, a replay of the bend showing triceps leverage before and after wrapping, then fascia and coupled skin. | The triceps follows a geometric guide, not measured cartilage. Labels mark the procedural insertions. The angles and leverage come from this take. |
| `08-calibration.mp4` | The biceps' simulated tension against its projected isometric reference as a 32 N palm load comes on and off, then the coupled character. | The two Arm26 biceps heads drive one reduced unit. The reference is not a measured force ceiling. Include the [Arm26 attribution and changes](references.md#opensim-muscle-parameters) with any public cut. |
| `09-kick.mp4` | Supported kick at `7f8a12e`, from ligament tension to the rectus femoris acting on hip and knee, fascia, then a replay with skin. Later hamstring guide changes affect readouts. | Simulated tension, not measured human strength or free balance. Include both [model credits and adaptations](references.md#opensim-muscle-parameters) when posting. |
| `10-target.mp4` | [Target kick](target.md) at `3be0956`, 960 Hz, seed 8, 0.43 kg. Compare the ball's forward coordinate without wind and with a timed 0.20 N gust. | Planar simulated contact. Millimetres describe this run, not predictive accuracy. Include both [model credits and adaptations](references.md#opensim-muscle-parameters) when posting. |
| `11-handoff.mp4` | Half-speed [regional handoff](target.md#regional-handoff). A leg cutaway and the orange timeline interval show when the kick is simulated. | The percentage counts leg evaluations per target edit once the reference exists. It is not a frame-rate gain. Include both [model credits and adaptations](references.md#opensim-muscle-parameters) when posting. |
| `12-export.mp4` | The default target simulation and its [decoded GLB](animation.md) at matching keyframes, then the player, lane and ball drawn from the GLB alone. | The error compares simulated and exported vertices, not anatomical accuracy. Include the model credits embedded in the GLB when posting. |
| `13-gap.mp4` | A 3D [gap measurement](workbench.md#checking-for-intersections) between the humerus and radius. A test tilt from 0° to 13° causes a crossing. Restore the original alignment. | Deliberate offline stress test on the default straight arm, not a measured carrying angle or a new simulated joint. The ulna is hidden. |
| `14-landmarks.mp4` | Compare the original and [fitted humerus](references.md#humerus-landmark-profile) at one scale, then watch the refitted attachments, palm load, release and assembled character. | The lengths are model pivot distances. Include the Henninger, BodyParts3D and OpenSim credits and modifications when posting. No source scans appear. |

Each cut is 12 seconds, portrait 1080 × 1920, 30 fps. The MP4s use H.264 with 4:2:0 color and AAC audio. Captions are part of the picture. The quiet tone cues are synthesized locally without music or recorded samples.

## Reproduce locally

Run from the root. Snapshots need only Node. Rendering uses an **optional** local `playwright-core` installation (tested with 1.66.0) and Chromium or Chrome. Set `CHROME` to the browser executable, and `FFMPEG` to an FFmpeg executable with libx264 and AAC if not on `PATH`. To keep production dependencies separate, install Playwright Core under `out/qa/` and set `NODE_PATH` to its absolute `node_modules` directory. The offline render page uses the same [module packer](../tools/modules.mjs) and [rasterizer](../src/render/raster.mjs) as the workbench. It captures no desktop, chat or account information.

```sh
node tools/shorts.mjs arm --preview
node tools/shorts.mjs arm
node tools/body.mjs --sweep
node tools/shorts.mjs body --preview
node tools/shorts.mjs body
node tools/passive.mjs --sweep
node tools/shorts.mjs passive --preview
node tools/shorts.mjs passive
node tools/character.mjs --sweep
node tools/shorts.mjs skin --still
node tools/shorts.mjs skin --preview
node tools/shorts.mjs skin
node tools/tissue.mjs --sweep
node tools/shorts.mjs tissue --still
node tools/shorts.mjs tissue --preview
node tools/shorts.mjs tissue
node tools/enclosure.mjs --full
node tools/shorts.mjs anchors --preview
node tools/shorts.mjs anchors
node tools/shorts.mjs calibration --preview
node tools/shorts.mjs calibration
node tools/legs.mjs --full
node tools/enclosure.mjs --kick --full
node tools/shorts.mjs kick --preview
node tools/shorts.mjs kick
node tools/target.mjs --full
node tools/legs.mjs --target --full
node tools/enclosure.mjs --target --full
node tools/shorts.mjs target --preview
node tools/shorts.mjs target
node tools/authority.mjs --profile
node tools/shorts.mjs handoff --preview
node tools/shorts.mjs handoff
node tools/shorts.mjs export --preview
node tools/shorts.mjs export
node tools/shorts.mjs gap --preview
node tools/shorts.mjs gap
node tools/shorts.mjs landmarks --still
node tools/shorts.mjs landmarks --preview
node tools/shorts.mjs landmarks
```

`landmarks --still` writes `out/landmarks.png`. For the numeric comparison with the source tables, use [the offline landmark check](references.md#humerus-landmark-profile). Rendering needs only the two project recipes.

## Motion capture

After [building the collection](mocap.md), use `node tools/shorts.mjs mocap --preview` for source versus rig and `node tools/shorts.mjs collection --preview` for six decoded GLBs. Omit `--preview` to encode `15-mocap.mp4` and `16-collection.mp4`. Include the CMU acknowledgment from the motion guide with published results.

`node tools/shorts.mjs transition --preview` shows the walk-to-run blend with and without a local elbow response. For the upper-body comparison, use a separate checkout of `7ef061a` with the same cached CMU files, run `node tools/transition.mjs` there and preserve its **transition.glb**, not the torque variant. Pass that trusted baseline to the current checkout:

```sh
node tools/shorts.mjs posture out/qa/transition-7ef061a.glb --preview
node tools/shorts.mjs posture out/qa/transition-7ef061a.glb
```

The runner rebuilds the current transition. Cut 18 pairs matching keys at the same scale and viewing angle in profile, front and three-quarter views, then replays the revised character at normal speed. The adjustment concerns head orientation, not measured gaze. Include the CMU acknowledgment and model credits in any published cut.

For `19-hands.mp4`, preserve `out/mocap/reach.glb` from `dbb4f6c` as `out/qa/reach-dbb4f6c.glb` before rebuilding the same CMU `15_06` recording with `node tools/mocap.mjs reach`. Run `node tools/shorts.mjs hands --preview` and omit `--preview` to encode. The first nine seconds show the authored [hand study](hands.md) with bones and skin. The final three compare the earlier and revised reach at matching keys. The new finger and shoulder motion is estimated. Keep the CMU acknowledgment with the cut.

## Hand and skin comparisons

Preserve `out/animated-hands.glb` from `799614b` as `out/qa/hand-799614b.glb` before rebuilding. Each baseline uses its own triangle indices. Run `node tools/shorts.mjs fist --preview` for cut 20 (thumb order at 2.25 s, then the closing sequence) and `node tools/shorts.mjs wrap --preview` for cut 21 (matching open hand, head turn and toes). Omit `--preview` to encode. The original cut 20 predates the continuous skin; rendering again uses the current mesh for the revised fist. Neither clip uses a motion recording. Include the model credits with public cuts.

`tissue --still` writes five matched-pose layers to `out/layers.png`. `skin --still` writes the pose-only study to `out/character.png`. `--preview` writes a twelve-frame PNG contact sheet, replacing only the sheet. Review it before encoding. The MP4 command refuses to overwrite a previous cut. Archive that file first. The exact font rendering depends on the local browser and fonts.

Cut 04 uses the default arm, 18° turn, zero axis yaw, 2 mm extra slack and 9 N/mm stiffness. The renderer interpolates the 60 Hz angle and velocity tracks before evaluating the force law, not the force labels. It checks which fiber pulls first, the reversal and the slack hold before drawing. The camera moves during the final hold; the joint does not.

Before changing the arm, run `node tools/shorts.mjs snapshot out/before.json`. This stores the three long bones and their axes, without a renderer or a network. To recover the original baseline for cut 02 instead, use a fresh directory and a trusted copy of the old source:

```sh
mkdir out/old-arm
git archive --format=tar --output=out/old-arm/source.tar a869c19 -- examples src
tar -xf out/old-arm/source.tar -C out/old-arm
node tools/shorts.mjs snapshot out/before.json out/old-arm
node tools/shorts.mjs elbow out/before.json --preview
node tools/shorts.mjs elbow out/before.json
```

The optional directory argument **executes the chosen checkout's local recipe loader**. Use trusted project sources only. Keep the original snapshot; the current elbow is not a substitute. The second cut reruns the bilateral sweep and rejects different axes, a baseline without the two original crossings, or a failed sweep.

## Muscle paths

`node tools/shorts.mjs muscles --still` draws `out/muscles.png`. The left panel disables the added paths on the same reduced lift at 3 s. The next two panels show the [expanded layer](musculature.md) from the front and back. Use `--preview` instead for the storyboard, then omit the flag to encode `out/clips/22-muscles.mp4`. The four cuts compare the reduced chest with the new pectorals, follow the back during the lift and show the hand study closing. The fingers are posed, not force-driven. Each command runs the sampled path checks first.

## Active balance

Run `node tools/shorts.mjs balance --preview` and omit the flag for `out/clips/23-balance.mp4`. Cut 23 runs the [balance checks](balance.md#checks-and-boundaries) before recording. It disables drive, reaches low, then applies the same 32 N·s chest impulse with recovery steps off and on. These are simulated planar trials, not full 3D balance or a recorded fall. The optional [CMU timing](balance.md#recorded-timing) only shapes the reach. Include the CMU credit when using that version.

## Walking and turning

Run `node tools/shorts.mjs walking --preview` and omit the flag for `out/clips/24-walking.mp4`. Cut 24 runs the [walking checks](walking.md#checks-and-boundaries) before recording first steps, left and right foot loads, a turn and a 32 N·s lateral recovery. The load bars show simulated ground forces. Include the [CMU credit](mocap.md#source) if the build uses the cached walk cycle.

## Gait comparison

Cut 25 compares a94f5b7 with the updated [walking controller](walking.md#gait-comparison). Both use the same body, 1 m/s command, CMU 02_01 source and cameras. Each shot starts at the fourth landing and plays three seconds at real speed. The poses diverge as cadence changes.

Use the earlier revision with the benchmark script from beb02fd as described in the gait comparison. From the project root pass `--snapshot out/qa/gait-a94f5b7.json` to that copy of the script with the walk cached. Run `node tools/shorts.mjs gait --preview` in beb02fd, then omit the flag to render `out/clips/25-gait.mp4`. Keep the snapshot and reel local. Include the [CMU credit](mocap.md#source) when sharing.

## Foot contact and floor recovery

Cut 26 compares heel strike, toe-off and upper body motion at 1 m/s. Cache the CMU walk and use the [beb02fd benchmark](walking.md#gait-comparison) with `--snapshot out/qa/gait-beb02fd.json` from the project root. Preview with `node tools/shorts.mjs contact --preview`. Omit the flag for `out/clips/26-contact.mp4`.

Cut 27 applies a forward 70 N·s push, shows the brace and recorded face-down get-up, then demonstrates a procedural half kneel and rise. Cache the [floor tracks](walking.md#floor-practice) with `node tools/recovery.mjs --download`. Preview with `node tools/shorts.mjs recovery --preview`. Omit the flag for `out/clips/27-recovery.mp4`. Keep both cuts local for review and include the [CMU credit](mocap.md#source) when sharing.

## Jumps and somersaults

Cut 28 shows two-foot takeoff and both single-leg hops in slow motion. Cut 29 opens with a real-time handstand and shows the two somersaults in slow motion. Both exercise the [walking lab controller](walking.md#jumps-and-acrobatics) and run the headless acrobatics checks before rendering. Run `node tools/shorts.mjs jumps --preview` and `node tools/shorts.mjs flips --preview`. Omit the preview flag to encode `out/clips/28-jumps.mp4` and `out/clips/29-flips.mp4`. Include the [CMU credit](mocap.md#source) for the reference movements. The clips show procedural animation with simulated flight and prescribed landings.

## Running and grip

Cut 30 shows a running start and a jump, then replays takeoff, flight and landing with the simulated horizontal speed. Cut 31 repeats a front flip with normal grip, zero grip and grip removed in flight. Both run the [contact checks](../tools/running.mjs) first. Use `node tools/shorts.mjs running --preview` and `node tools/shorts.mjs traction --preview`. Omit the preview flag to encode `out/clips/30-running.mp4` and `out/clips/31-traction.mp4`. Include the [CMU credit](mocap.md#source) for the running reference. The grip comparison tests horizontal impulse on a level floor.

Cut 32 keeps Run active and requests a jump after one second. The three trials keep grip, remove it before the jump request or remove it in flight. The readouts show friction and horizontal speed at 75% playback speed. Run `node tools/shorts.mjs ice --preview` and omit the flag for `out/clips/32-ice.mp4`.

Cut 33 tracks hand and foot speeds, then replays a 20 N·s push at 2.325 s into the same 2.7 m/s run with adaptive feedback off and on. The last two shots play at half speed. Run `node tools/shorts.mjs feedback --preview` and omit the flag for `out/clips/33-feedback.mp4`. The [momentum checks](../tools/momentum.mjs) run before rendering. Include the [CMU credit](mocap.md#source) for the running reference.

Cut 34 moves an upper arm during a run, clears a low hurdle and repeats a sliding block approach with look-ahead enabled and disabled. Use `node tools/shorts.mjs hierarchy --preview` and omit the flag for `out/clips/34-hierarchy.mp4`. The [hierarchy checks](../tools/hierarchy.mjs) exercise the same scenes. Include the [CMU credit](mocap.md#source) for the running reference.

Cut 35 compares quadriceps tension during a knee bend, a 15 N·s forward chest push, bracing after 45 N·s and loss of drive. The pressure shift is the forward displacement of the measured center of sole pressure from rest. Use `node tools/shorts.mjs stance --preview` and omit the flag for `out/clips/35-muscle-balance.mp4`. The [stance checks](../tools/muscle-balance.mjs) run before rendering. All four scenes use the procedural body and simulated motion.

Cut 36 shows measured foot loads while walking, flight in slow motion, braking and removing friction mid-run. Run `node tools/shorts.mjs stride --preview` and omit the flag for `out/clips/36-muscle-gait.mp4`. The [gait checks](../tools/muscle-gait.mjs) test the default profiles at two rates. The speed shown in the last two shots is the magnitude of the forward component of center-of-mass velocity.

Cut 37 compares the initial and selected detour dimensions on the same level corridor, seed 748. The display measures absolute lateral displacement and horizontal speed. The final shot plays at 1.65×. Run `node tools/shorts.mjs navigation --preview` and omit the flag for `out/clips/37-navigation.mp4`. The [navigation checks](../tools/navigation.mjs) exercise this course. The barrier is a clearance test with no prop impulse.

Cut 38 compares the original walker from `dd00602` with the revised one when the opening switches sides at 5.25 s. Both use the same dimensions, recipe and first camera. The original trial ends at the clearance failure. The later shots follow braking, signed lateral displacement and passage through the new opening. Playback rates appear on screen. Run `node tools/gate-baseline.mjs` in a checkout with the pinned commit available, then `node tools/shorts.mjs replanning --preview`. Omit the preview flag to encode `out/clips/38-replanning.mp4`. The [interruption checks](../tools/replanning.mjs) run before rendering.

Cut 39 shows [two-way sphere contact](prop-contact.md). Two identical walking commands encounter a 0.7 kg and a 12 kg sphere at the same spot. The close-ups play at one eighth speed. The final quarter-speed shot compares cumulative forward impulse on the heavy sphere with the change in summed segment momentum after subtracting the body's floor reaction. The sphere's ground friction also affects its speed. Run `node tools/shorts.mjs impact --preview` and omit the flag for `out/clips/39-impact.mp4`. The two contact test suites run before rendering.

Cut 40 compares the same target with an ordinary straight approach and an [aimed pass](prop-contact.md#passing-lab). The close-up runs at 0.2×. The other shots run at 0.8×. The dashed line shows the intended direction, orange follows the measured ball center on the ground, and the number after crossing is the absolute offset from the middle of the stripe. The final shot uses a 12 kg ball. Run `node tools/shorts.mjs pass --preview` and omit the flag for `out/clips/40-pass.mp4`.

Cut 41 follows [two walkers and one ball](shared.md#two-walkers-and-one-ball) at 240 Hz. Both close-ups replay the same exchange at 0.15×. The mint and orange lines trace the measured ball center projected onto the floor before and after the second strike. The final wide shot runs at 0.85×. The targets are ordinary walking destinations. The selected starting layout causes the two contacts. Run `node tools/shorts.mjs exchange --preview` and omit the flag for `out/clips/41-exchange.mp4`.

Cut 42 compares [the same crossing](shared.md#offline-3d-lab) with peer observation disabled and enabled. The first run ends on the overlap check. The second shows braking, waiting and resuming, then cuts forward to arrival. The clock reports simulation time. The distance is the smallest horizontal center separation so far. Run `node tools/shorts.mjs junction --preview` and omit the flag for `out/clips/42-junction.mp4`.

Cut 43 replays [Detour C](shared.md#reserve-a-detour) twice. Default braking begins at 7.1 s and Reserve detours requests a stop at 5.5 s. The simulation timestamps show the cuts between approach, return and arrival. The overlap limit uses center distance and body probes. The gate is a clearance query. Run `node tools/shorts.mjs detour --preview` and omit the flag for `out/clips/43-detour.mp4`.

Cut 44 compares the original and revised muscle walk at the same target speed. The next shots show the revised gait, a half-speed run and a fall after drive release. Foot load sums the simulated sole forces. Run `node tools/shorts.mjs reference --preview` and omit the flag for `out/clips/44-reference.mp4`.

Cut 45 compares the running profile in `0fd90d3` with the revised heel lift. Both use a 1.65 m/s command and 240 Hz physics. The knee labels show peaks over the last completed step. Quarter-speed playback shows simulated left hamstring group tension. The last shots show airborne time and braking. Run `node tools/shorts.mjs heel --preview` and omit the flag for `out/clips/45-heel.mp4`.

Cut 46 compares the compact matched run in `abb574f` with the longer stride at 1.65 m/s. Watch the loaded ankle spacing, heel roll at one-eighth speed, peak vertical force since 3 s and full-speed flight. Both bodies advance at 240 Hz. Run `node tools/shorts.mjs landing --preview` and omit the flag for `out/clips/46-landing.mp4`.

## Next milestone

1. Save a reproducible baseline and note the revision, recipe, units and camera. Decide on a single change that can be seen in a short comparison.
2. Use the [studio](../tools/shorts/studio.mjs) for views, labels and captions. Keep episode-specific timing and checks in [stories](../tools/shorts/stories.mjs), and encoding in the [runner](../tools/shorts.mjs). Give new cuts new filenames. Match before and after poses. Check numerical captions against the same scene before rendering.
3. Inspect the first and last frame, transitions and labels at phone size. Decode the finished MP4, verify duration, frame count and audio peaks, and review it muted. Keep references and unapproved assets out of the picture. Share local file paths for review, not a public upload.
