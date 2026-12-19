# ProtoMotions motor lab

This optional backend runs NVIDIA's pretrained Anatomical SOMA tracker with CPU PyTorch and MuJoCo. A game can supply a motion index and disturb the body during tracking. The actor has direct access to simulated body state and upcoming reference poses. It needs no vision, hearing, goal network or online training. The original walking, muscle and shared labs remain independent.

## Run locally

From the repository root, run `node tools/soma-live.mjs` or double-click `tools/soma-live.cmd` on Windows after setup. This launches an isolated Chrome session and a Python process connected through standard input and output. Closing the window ends the session. Set `CHROME` or `PM_PYTHON` for alternative executable paths.

- Live mode starts in **Free control**. Hold **W/S** to walk forward or backward, **A/D** to sidestep and **Q/E** to turn. Combine keys for diagonals and curves. The on-screen buttons also respond to holding. Releasing the controls or leaving the window commands a stop. The camera follows the requested heading.
- **F** toggles the rig overlay. Orange marks NVIDIA SOMA and mint marks Marrowfield. Inspect the largest gap or select a specific joint. The readout is the 3D distance between solved SOMA and bound Marrowfield pivots in world space. The mean includes 12 limb joints and the first pivot driven by each of six axial bodies. No scale correction or alignment is applied during measurement. These are rig landmarks, not measured anatomical joint centers. Rotate the view to see depth differences.
- Select a motion or press **←** and **→** outside a form control. Each recording resets the physics to its first state and stops at its final frame. Pressing a movement key during a recording resets to free control.
- **T** applies 150 N along SOMA world +X at the chest for three decisions, 15 N·s in total. **U** cuts motor power until reset. Try both on the same take. **P** pauses and **0** restarts.
- Drag to orbit and scroll to zoom. Change the layer, playback rate or inspected motor while watching the character. Rate affects wall time only. The telemetry shows commanded angles, solved angles and the last substep's applied motor effort. Release leaves the command visible while effort drops to zero.
- For a self-contained offline replay open `out/soma.html`. The time slider scrubs solved samples. **T** and **U** select precomputed walks with interventions at 1.5 s. Arbitrary live pushes require the Python process.

## Reproduce the setup

Tested with Windows, Python 3.13, Git LFS, Node and Chrome. Use a fresh ignored output folder for a new installation. Only the two listed large files are needed. Leave other LFS assets as pointers.

```powershell
$env:GIT_LFS_SKIP_SMUDGE = '1'
git -c core.longpaths=true clone --no-checkout https://github.com/NVlabs/ProtoMotions.git out/ProtoMotions
git -C out/ProtoMotions -c core.longpaths=true checkout --detach ad3be4df7d0841c30d2cb1e26d2a60262ce43b6d
Remove-Item Env:GIT_LFS_SKIP_SMUDGE
git -C out/ProtoMotions lfs pull --include="data/pretrained_models/motion_tracker/anatomic_soma_bones_fsq/inference_last.ckpt,data/motion_for_trackers/anatomic_soma_bones_seed_mini.pt"
python -m venv out/pm-env
out/pm-env/Scripts/python -m pip install --only-binary=:all: torch==2.16.0 --index-url https://download.pytorch.org/whl/cpu
out/pm-env/Scripts/python -m pip install --only-binary=:all: numpy==2.5.5 mujoco==4.2.0
npm install --prefix out/qa --no-save playwright-core@1.66.0
out/pm-env/Scripts/python tools/protomotions.py
node tools/soma-check.mjs
node tools/soma.mjs
node tools/soma-live.mjs --check
out/pm-env/Scripts/python -B tools/soma-steering-check.py --stress
```

The Python exporter verifies both files against their Git LFS SHA-256 values before tensor-only loading. It generates `out/soma.json` for the checks, replay builder and progress clip. The live lab reads the original model and motion pack directly.

## Controller contract

For continuous control, send `{"reset":"manual"}` then `{"command":[1,0,0]}` for forward travel or `{"command":[0,0,0]}` to stop. Entries are forward, left and left turn in [-1, 1]. The [steering module](../tools/soma_steering.py) generates seven future targets from a smoothed velocity command and a one-second stepping cycle. The jog's initial spine pose supplies the resting torso alignment. There is no advancing recording in this mode. A separate kinematic skeleton predicts limb targets, while the actor reads actual poses and velocities and commands joint motors. The physics body receives no prescribed root movement. Nominal speeds are 1 m/s forward, 0.7 m/s backward, 0.5 m/s sideways and 1.1 rad/s turning. Free control uses elliptic friction with a 9 ms contact time constant and impedance ratio 10. Resetting to a recording restores the original contact settings.

[Tracker](../tools/protomotions.py) is a small standalone inference implementation of the pinned [Anatomical SOMA model](https://github.com/NVlabs/ProtoMotions/tree/ad3be4df7d0841c30d2cb1e26d2a60262ce43b6d/data/pretrained_models/motion_tracker/anatomic_soma_bones_fsq). It loads the upstream MJCF, motor configuration and trained actor tensors. It does not import the training framework. Use `Tracker.reset(clip)`, then call `step(force, drive)` at 30 Hz and `sample()` to retrieve a frame. Alternatively use `--stream`, read the metadata line, send `{"reset":0}` and then one JSON line per update such as `{"force":[150,0,0],"drive":true}`. Read one response for each request and reset after `done`.

1. Initialize positions and velocities from one sample. During motion the solver owns the free root and joints. The target sequence advances independently.
2. Read world body positions, orientations and velocities. Express observations relative to chest heading. Seven target times span one to 25 future decisions. The policy quantizes 40 latent scalars to nine levels and decodes them with current body state into 52 angle commands.
3. Scale the commands with the saved offsets and gains. Advance torque-limited position servos and contacts for 32 substeps at 960 Hz. The floor is flat. Force is in newtons in SOMA coordinates, +X forward, +Y left and +Z up.
4. Send 23 body poses in metres and wxyz quaternions to the [binding](../src/motion/soma.mjs). Rotate into Marrowfield's +Z forward, +X left, +Y up frame. Rebuild connected limbs with Marrowfield proportions, elbow-local arms, distributed spine motion and approximate foot height. Fingers use a relaxed pose. Skin, toes and fingers have no separate collision response here.

## Checks and boundaries

The [steering check](../tools/soma-steering-check.py) covers direction, stopping, simultaneous turn and walk, opposite arm swing, contact slip, motor release and restoring playback. The optional stress test switches commands every half second across eight seeded 16-second trials. Hands, ankles and feet can still slide or miss their targets. Disturbances can cause falls. Use **0** to restart. Free control currently covers flat-ground walking and turning. Selecting another mode restarts the actor.

The [replay check](../tools/soma-check.mjs) measures mean position error over 53 simulated bodies including 30 hinge carriers. Average each clip after initialization, then average the ten clips equally. The local run measured 4.43 cm. The largest single-frame mean was 14.39 cm. The rendered ankle transfer check separately compares the visible ankle against the simulated ankle with a constant sole-height offset. The maximum difference across the twelve trials was 2.63 cm. This leaves room for visible sliding or floor penetration.

The pushed walk diverged by 7.92 cm at frame 65 and returned within 2.3 mm of the unpushed pelvis at the last frame. Motor release instead dropped the pelvis below 25 cm with zero measured motor effort. These checks cover one push and a power cut. They do not establish arbitrary recovery, continuous steering, transitions or a multi-bot game runtime. The fall clip has an intentional fall target.

The [source](https://github.com/NVlabs/ProtoMotions/tree/ad3be4df7d0841c30d2cb1e26d2a60262ce43b6d) is Apache-2.0. The checkpoint is licensed by NVIDIA Corporation under the NVIDIA Open Model License. See the [model card and notices](https://github.com/NVlabs/ProtoMotions/blob/ad3be4df7d0841c30d2cb1e26d2a60262ce43b6d/data/pretrained_models/motion_tracker/anatomic_soma_bones_fsq/MODEL_CARD.md). Motion and robot asset rights require separate review before distribution. Keep the clone, model, BONES-SEED samples and generated artifacts local.
