# Progress clips

Capture a visible change while the earlier state is still reproducible. Make the point understandable on mute. Render the actual project assets, not a reconstruction of what a future system might do. Keep previews, video and baseline geometry in ignored `out/`. No command here posts anything.

## Cuts

| File in `out/clips/` | What it shows | What it does not claim |
| --- | --- | --- |
| `01-arm.mp4` | Three long bones, eight carpals, five metacarpals and fourteen phalanges assemble. Bend and turn use separate axes. | The assembly is an exploded view. Fingers are not independently actuated. |
| `02-elbow.mp4` | A matched-pose wipe between `a869c19` and `e3c38f0` at 145° bend and 125° turn. Red highlights whole humeral triangles pierced by the forearm surfaces, including hidden faces. | The count is for the [5° grid](workbench.md#checking-for-intersections) of the three long bones with default dimensions and yaw. It is not a continuous clearance guarantee. |
| `03-body.mp4` | The 30-bone arm expands to the `e95fb46` rig. Twelve rib meshes mirror into 24 ribs. A knee close-up shows the patella following half the bend angle. The final stride uses the workbench's motion function. | The assembly is exploded for illustration. The 206 bones share 120 meshes. The stride has no ground contact or balance simulation. |

Both are 12 seconds, portrait 1080 × 1920, 30 fps. The MP4s use H.264 with 4:2:0 color and AAC audio. Captions are part of the picture. The quiet tone cues are synthesized locally without music or recorded samples.

## Reproduce locally

Run from the root. Snapshots need only Node. Rendering uses an **optional** local `playwright-core` installation (tested with 1.66.0) and Chromium or Chrome. Set `CHROME` to the browser executable, and `FFMPEG` to an FFmpeg executable with libx264 and AAC if not on `PATH`. To keep production dependencies separate, install Playwright Core under `out/qa/` and set `NODE_PATH` to its absolute `node_modules` directory. The offline render page uses the same [module packer](../tools/modules.mjs) and [rasterizer](../src/render/raster.mjs) as the workbench. It captures no desktop, chat or account information.

```sh
node tools/shorts.mjs arm --preview
node tools/shorts.mjs arm
node tools/body.mjs --sweep
node tools/shorts.mjs body --preview
node tools/shorts.mjs body
```

`--preview` writes a twelve-frame PNG contact sheet, replacing only the sheet. Review it before encoding. The MP4 command refuses to overwrite a previous cut. Archive that file first. The exact font rendering depends on the local browser and fonts.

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

## Next milestone

1. Save a reproducible baseline and note the revision, recipe, units and camera. Decide on a single change that can be seen in a short comparison.
2. Use the [studio](../tools/shorts/studio.mjs) for views, labels and captions. Keep episode-specific timing and checks in [stories](../tools/shorts/stories.mjs), and encoding in the [runner](../tools/shorts.mjs). Give new cuts new filenames. Match before and after poses. Check numerical captions against the same scene before rendering.
3. Inspect the first and last frame, transitions and labels at phone size. Decode the finished MP4, verify duration, frame count and audio peaks, and review it muted. Keep references and unapproved assets out of the picture. Share local file paths for review, not a public upload.
