# Target kick

Run `node tools/workbench.mjs` and open `out/target.html`. The player must stop the ball's center between 1.50 and 2.00 m forward of the hip. **Kick again** replays the current result. Set **Gust force** to **0.2 N** to reach the green on the default terrain. Try a heavier ball or change the terrain seed. With **Muscle drive** at zero there is no hit. **Save recipe** preserves the inputs, not recorded physics buffers.

## From muscle command to contact

The [supported kick](tissue.md#supported-kick) follows the same sequence of target angles and rates with or without the ball. At 960 Hz, muscle and passive torques advance the three angular speeds. The [foot](../src/physics/foot.mjs) predicts heel and toe contact against a flat support plane before advancing the angles. The toe also hits a sliding ball. The [recorder](../examples/target.mjs) saves states at 60 Hz and the first impact time in seconds. Changing a ball, gust or terrain setting re-records the active leg and ball, not the arms or opposite leg. The timeline shows which frames used recorded motion and which required simulation. This selection runs during recording, not on the render thread.

For closing normal speed `v`, restitution `e`, signed toe levers `r` and diagonal hinge inertias `I`, the impulse is `(1 + e) v / (1/m + Σ r²/I)`. The ball receives that impulse along the normal. Each joint receives the opposite angular impulse weighted by its lever. The floor has zero inverse mass. The [ball](../src/physics/ball.mjs) accelerates under gravity and the scoped force, projects out of its deepest overlapping terrain segment and loses tangential speed up to the friction limit. Toe restitution is 0.52, ground restitution 0.42 above 0.18 m/s closing speed, and sliding friction 0.15. These are authored game parameters.

The pelvis is fixed and leg gravity is supported. The palm load does not transmit to the foot. Contacts use circles, not skin triangles, with no ball spin, lateral motion, torso balance or free planting. The [lane](../src/world/lane.mjs) is a height profile extruded for display. It shares 0.25 m samples with collision and is flat through 0.75 m. Chunk endpoints are addressed by global integer sample, independent of generation order.

## Regional handoff

The [shot recorder](../examples/interaction.mjs) first computes a floor-supported, ball-free reference for the current body, active leg, muscle drive, ligament settings and tick rate. Keep a checkpoint at every 60 Hz frame after evaluating torque but before integrating velocity. Each includes joint angles and speeds, active and passive torques, muscle activation, fiber length and tendon force. This extra data stays local to the recorder; a pitch-only file cannot seed the solver alone. Rebuild the reference when the body or controls change. Edits to the ball, gust and terrain reuse it because they cannot change the launch pad.

1. **Recorded leg.** Bound the swept toe circle over the next 60 Hz interval using all reference physics ticks. Reduce the distance from that box to the ball by a travel allowance based on its speed, gravity and maximum gust. Advance the ball even when the leg is not being solved.
2. **Leg simulation.** At 60 mm or less of predicted clearance, restore the checkpoint and integrate its existing torques once. Subsequent ticks re-evaluate the muscles before contact. Do not restart muscle activation or integrate the first frame twice.
3. **Return.** The [region selector](../src/motion/authority.mjs) requires at least 120 mm of clearance and six consecutive matched checkpoints. Maximum differences allowed: 0.00001 rad, 0.0001 rad/s, 1 µm of fiber length, 0.00001 activation and 0.01 N of tension. Resume the matching reference frame, without blending through contact. If the criteria fail, keep simulating.

For the default kick, simulation starts at frame 138 (2.300 s) and playback returns at 272 (4.533 s). Re-recording performs 2,144 rather than 5,761 leg evaluations. The first run also pays for a full reference solve. Zero drive never promotes. The exported action marks the two changes and the actual contact separately.

`node tools/authority.mjs --profile` compares 25 combinations of body, side, drive, ball, gust and seed with continuous simulation. Ball tracks and first impact times matched exactly. Six cases stayed live through the last frame. Across all frames the largest angular and speed errors were 0.00000611 rad and 0.0000435 rad/s; tension differed by at most 0.00351 N. On the i7-14700KF with Node 26.13.1, 40 warmed six-second leg and ball recordings alternating 0.43 and 0.63 kg took 12.47 ms median / 13.01 ms p95 continuously versus 5.17 / 5.46 ms regionally. This excludes reference generation, unrelated joints, deformation, rendering and file I/O. It does not bound error for arbitrary scenes or guarantee stable contact on other surfaces.

## Recipe

Version 1 accepts `workbench.take: "target"` with an optional `workbench.target` object. Earlier recipes without the object get these defaults:

```json
{ "seed": 8, "massKg": 0.43, "gustN": 0, "edits": {} }
```

The seed is an unsigned 16-bit integer, mass is 0.2–2 kg and gust is −0.6 to +0.6 N in +Z. The gust affects only the ball while time is in `[2, 3.75)` seconds and forward position in `[0.80, 1.35)` metres, between the orange lines. `edits` maps sample numbers 4–48 to height offsets within ±0.02 m. For example `{"8": -0.02}` lowers the 2 m station. All other samples retain their seeded values.

## Replay checks

```sh
node tools/legs.mjs --target --full
node tools/enclosure.mjs --target --full
node tools/target.mjs --full --profile
node examples/replay.mjs
```

The default kick first hits at 2.348 s and transfers a cumulative 0.802 N·s normal impulse. Without a gust the ball stops at 1.488 m. With +0.2 N it stops at 1.814 m. Doubling the rate to 1,920 Hz yields 1.465 and 1.787 m. Both classifications hold, but the unassisted margin is smaller than the 23.7 mm refinement difference. Near a line a change in integration rate can change the score. The tests also check mirror symmetry, equal and opposite response, seed seams, field boundaries, full re-record equivalence and replay after reopening the recipe.

At rest, resolve the applied acceleration along and into the current contact before advancing position. Hold only while the normal support is positive and the tangential demand is within its friction limit. The ramp test checks one second of no drift and release under a downhill force. A zero speed readout alone did not catch drift in the original projection step.

The [pitch player](../src/motion/replay.mjs) uses v1 metadata in `out/target-action.json` and track-major native Float32 pairs (rad, rad/s) in `out/target-action.f32`. Eleven moving tracks × 361 samples use 31,768 bytes. Cubic Hermite interpolation returns position and its derivative at clamped times. Zero tracks are omitted. Events use seconds. Treat the returned pose and speed as borrowed buffers. Native byte order is for local use, not a portable interchange format.

The [deformation cache](../src/motion/deformation.mjs) stores v1 metadata in `out/target-skin.json` and frame-major signed bytes in `out/target-skin.i8`. Sample the rest-space sheet displacement at 30 Hz, omit coordinate components never exceeding 0.25 mm at those samples, quantize to a shared scale in metres, then interpolate before skinning. The 2,916 retained components use 527,796 bytes excluding metadata. A rest-position and triangle fingerprint rejects different meshes. Pair each cache with its original action; the fingerprint does not identify the motion.

Over 9,114,528 vertex comparisons against the coupled 60 Hz result, pose-only replay differs by 0.32 mm RMS and 21.33 mm maximum. Cached replay differs by 0.037 mm RMS and 0.366 mm maximum. This checks approximation of the solver, not anatomical accuracy. The three-proportion [reuse example](../examples/replay.mjs) writes `out/lineup.glb` at the contact event without running the solver. Only the matching center body uses the cache. Retargeted poses alone do not guarantee foot contact.

One CPU run with the earlier 24,950-vertex mesh on an i7-14700KF with Node 26.13.1, 30 warmup and 361 timed frames, excluding setup, drawing and file I/O:

| Update | Median | p95 |
| --- | ---: | ---: |
| One pose + coupled sheets and skin | 4.261 ms | 4.411 ms |
| One pose + cached offsets, skin and rebuilt normals | 1.075 ms | 1.173 ms |
| Sixteen phase-offset pose-only updates, serial, reusing buffers | 16.235 ms | 16.858 ms |

This compares deformation after recording the dynamics. It is not a render frame rate or a count of independently simulated actors. Re-run on the intended hardware before choosing a budget.
