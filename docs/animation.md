# Bake and check a performance

Use the [workbench](workbench.md) to edit the body and take, then save the recipe. A performance captures the assembled character for playback without the original solver. For editable joint actions, contact events or a different body, use [action replay](target.md#replay-checks) instead. For named skeletal geometry use `tools/body.mjs`.

```sh
node tools/animate.mjs --check
node tools/animate.mjs --kick --check
node tools/animate.mjs --target --check
node tools/animate.mjs --stride --check
node tools/animate.mjs --hands --check
node tools/animate.mjs examples/landmarks.json --check
node tools/animate.mjs out/my-recipe.json --check
```

Each command replaces `out/animated-<take>.glb` after the optional checks. Without a recipe, the input is `examples/muscle.json`. Flags override only the take. The entire six-second take exports, not the selected frame or inspection layer. A frozen manual pose may have no animation channel. The stride is authored, not a balance simulation. The target includes the lane, goal markers and the ball's center track. No viewer lighting, shadows, editor, custom extensions or separate files are required. Model credits are in `asset.copyright`.

Recipes with `body.humerus` get a `-landmarks` filename suffix. The [fitted lift](references.md#humerus-landmark-profile) writes `out/animated-muscle-landmarks.glb`, separate from the original.

## What plays back

The rig blends a pair of bone transforms for each skin band. Instead of asking another renderer to reproduce that blend, the [baker](../src/io/performance.mjs) records the resulting rigid transforms in metres relative to rest. Identical tracks share one joint. Each vertex receives one unit influence. These are **virtual joints**, not a 206-bone hierarchy. They have identity inverse binds and sign-continuous quaternion keys. The first pose is also the default scene.

For each sampled vertex, invert its band transform, subtract rest, and keep only coordinates moving at least a micrometre on one axis. This captures tissue and fold changes that rigid motion alone misses. Repeatedly select the largest residual coordinate across all poses, take that pose's residual as a shape, and remove its contribution from every pose. Stop at 0.45 mm per component or 24 shapes. This is a stopping criterion, not a maximum vector-error guarantee. Store the shapes as sparse position targets and their signed contributions as animated weights. Players must support all the targets, including negative weights, **before** skinning. The file rotates rest normals without correction shapes for shading; local crease lighting can differ. The solver is not running during playback.

## Check the result

`--check` reads the encoded JSON and binary chunks back through a [separate keyframe reader](../tools/performance-reader.mjs), not the in-memory bake. It reconstructs the corrected positions and applies quaternion rotations and translations. It compares all 26,738 vertices at 361 keys (9,652,418 samples), demands less than 1 mm worst Euclidean error and checks the ball center to within 1 µm. This narrow reader is for our own output, not untrusted files. The check does not bound interpolation error between keys, guarantee compatibility with every viewer or validate the source anatomy.

| Take | Bytes | Bands | Shapes | RMS mm | Worst mm |
| --- | ---: | ---: | ---: | ---: | ---: |
| Muscle lift | 2,233,852 | 41 | 6 | 0.0105 | 0.3548 |
| Landmark fit lift | 2,233,528 | 41 | 6 | 0.0105 | 0.4804 |
| Supported kick | 2,748,772 | 57 | 9 | 0.0127 | 0.4463 |
| Target kick | 2,795,468 | 57 | 9 | 0.0121 | 0.3286 |
| Stride | 3,636,120 | 192 | 3 | 0.0082 | 0.1827 |
| [Hand study](hands.md) | 2,095,848 | 56 | 1 | <0.0001 | 0.0008 |

All six passed the Khronos glTF Validator without errors or warnings. See [cut 12](shorts.md) for a side-by-side replay rendered from the bytes. On the earlier 24,950-vertex mesh, on an i7-14700KF with Node 26.13.1, the median of three default target bakes, excluding session setup, encoding and checking, went from 2.043 s with full residual rows to 1.724 s with active vertices only. First-bake process peak RSS went from 204,704 to 127,108 KiB, including setup. The worst residual stayed 0.329 mm. Packing byte joint indices and normalized unit weights saved another 399,184 file bytes. These are offline costs, not game frame times.
