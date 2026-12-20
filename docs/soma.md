# ProtoMotions motor lab

This optional backend runs NVIDIA's pretrained Anatomical SOMA tracker with CPU PyTorch and MuJoCo. A game can supply a motion index and disturb the body during tracking. The actor has direct access to simulated body state and upcoming reference poses. It needs no vision, hearing, goal network or online training. The original walking, muscle and shared labs remain independent.

## Run locally

From the repository root, run `node tools/soma-live.mjs` or double-click `tools/soma-live.cmd` on Windows after setup. This launches an isolated Chrome session and a Python process connected through standard input and output. Closing the window ends the session. Set `CHROME` or `PM_PYTHON` for alternative executable paths.

- Live mode starts in **Free control**. Hold **W/S** to walk forward or backward, **A/D** to sidestep and **Q/E** to turn. Combine keys for diagonals and curves. The on-screen buttons also respond to holding. Releasing the controls or leaving the window commands a stop. The camera follows the requested heading.
- **F** toggles the rig overlay. Orange marks NVIDIA SOMA and mint marks Marrowfield. Inspect the largest gap or select a specific joint. The readout is the 3D distance between solved SOMA and bound Marrowfield pivots in world space. The mean includes 12 limb joints, both clavicles, both toe hinges and six axial pivots. No scale correction or alignment is applied during measurement. The overlay reports alignment below 0.01 mm. These are rig landmarks. Rotate the view to see depth differences.
- **V** shows a wrist-relative close-up. Drag it to rotate. **H** switches hands. In live mode **G** closes the selected hand, **O** opens it and **1–5** toggle the thumb through little finger. Sliders give intermediate curl targets. Each side keeps its own inputs while you walk. Choose a finger motor under Joint feedback for its angle and torque. The offline replay shows the saved motion.
- **X** brings the selected thumb and index together and opens the close-up. Press **X** again to restore the previous curls. Moving either of those two sliders or pressing **G** or **O** exits the pinch. The other three fingers remain independently controllable. Watch the pad separation in millimetres and the normal force in newtons during contact.
- Select a motion or press **←** and **→** outside a form control. Each recording resets the physics to its first state and stops at its final frame. Pressing a movement key during a recording resets to free control.
- **T** applies 150 N along SOMA world +X at the chest for three decisions, 15 N·s in total. **U** cuts motor power until reset. Try both on the same take. **P** pauses and **0** restarts.
- Drag to orbit and scroll to zoom. Change the layer, playback rate or inspected motor while watching the character. Rate affects wall time only. The inspector shows the selected axis's signed limits, actual angle and last substep's motor effort. During release the target and tracking readouts switch off. The actual angle stays live. Opposite limbs can use opposite signs.
- For a self-contained offline replay open `out/soma.html`. The time slider scrubs solved samples. **T** and **U** select precomputed walks with interventions at 1.5 s. Arbitrary live pushes require the Python process.

## Patrol, chase and braking

Live free control starts in **Trained patrol**. Choose **Original patrol** for the prior controller. Hold **W** to move forward or **Shift + W** to chase. Touch users can hold the chase button while steering. Choose **Precision** for the original slower gait. Switching gait restarts free control. The playback rate is independent of the gait.

The original field controller asks the tracker for 2.2 m/s on patrol or 3.2 m/s in pursuit. It predicts steps at 1.45 cycles/s, limits forward acceleration to 2.7 m/s², bends the elbows as speed increases and reserves time to transfer support before accelerating out of a sidestep. Turning reduces the forward request. The motor controller feeds head pitch back into the existing hinge drive. The field profile uses elliptic contacts with impedance ratio 100 and a 5 ms contact time constant. Braking at the ring and little finger cup stops starts 2.5° inside the unchanged joint ranges.

For the [stream](../tools/protomotions.py), send `{"reset":"field"}` and then one command per tick. A forward chase towards a known stop can start with `{"command":[1,0,0],"chase":true,"stopAt":[10,0]}`. Continue sending the command and chase flag. The stop stays active until `"stopAt":null` or reset. The caller supplies heading and world XY in metres. The controller projects the point onto the reference heading to preview braking on a straight leg. It does not navigate around obstacles or correct for large position errors after impacts.

Run `python tools/soma-pace-check.py --practice --stress` in the optional environment. Add `--record out/pace.json` for solved samples. The [practice loop](../tools/soma-pace-check.py) compares four elbow bend settings with fixed stride, acceleration and cadence. It rejects falls, joint overruns, excessive tilt, slip, tracking error or late finishes before scoring. Two extra start and stop timings check the winner. The search prints its result and leaves network weights unchanged. The stress suite adds twelve repeatable 12 s sequences of mixed controls.

On the reference flat-ground trial, precision, patrol and chase crossed 10 m in 10.27, 5.00 and 3.77 s of simulation time from rest. Chase took 1.30 s to cover the first 2 m. Sudden release used another 2.01 m to brake. Planned stops at 2, 4, 10 and 20 m overshot by less than 9 cm and settled within 4 cm. Force-weighted tangential contact speed during pursuit was 0.19 m/s, including impacts at 960 Hz. These are isolated travel checks. They do not measure combat, game frame rate or group navigation.

Add `--opponent PATROL CHASE` with two speeds in m/s to require every straight run to match a constant-speed opponent at **both** 2 m and 10 m. The command exits unsuccessfully if the actor trails at either distance. The comparison assumes immediate opponent acceleration and measures crossing time. Use the separate approach trials to check stops.

### Learning acceleration, touchdown and braking

The [runner](../tools/soma_runner.py) uses a single 53-parameter tanh network for both legs. It observes measured forward speed, requested speed, sine and cosine of stride phase, and foot and head pitch cues. Four hidden units produce corrections for the hip, knee and ankle plus launch and braking rates. Blend the joint corrections around predicted touchdown. The original NVIDIA weights stay frozen. All motion still goes through limited joint torques and contact.

Use `{"reset":"field","trained":true}` for this profile. The live indicator shows **Neural stride** during a straight launch from rest, steady travel and braking. Changing pace while moving, giving a turn or sidestep command, reversing or supplying a stopping point returns to the ordinary tracker until a fresh start. The profile also uses fixed rules for stance phase, acceleration bounds, speed-dependent turn and sidestep demand, head pitch and roll, and a 4.5° braking margin inside the little finger spread limits. These settings are separate from the learned corrections. Planned stops use the existing approach preview.

Run in the optional Python environment from the project root.

```sh
python tools/soma-pace-check.py --trained --stress
python tools/train-runner.py --epochs 2 --workers 4
node tools/soma-live.mjs --weights out/runner/best.json
```

[Training](../tools/train-runner.py) uses mirrored perturbations of all weights and the mean of the top candidates. By default each epoch tests 11 networks on paired patrol and pursuit runs with randomized start and release times. The next invocation resumes from the latest epoch's search mean. Each winner separately competes with the current best or the bundled weights. For a fresh search pass a new `--out` directory. Use `--candidate PATH` to recheck saved weights. Use `--baseline` in a separate directory for an explicit comparison with the original field profile.

The promotion checks require eight fixed trials, four planned approaches and 51 seeded sequences of mixed commands. On straight runs, mean 2 m and 10 m times, maximum braking excursion averaged across trials, loaded contact speed and mean peak floor load must all hold or improve. At least one of the first four must improve. A trained incumbent also protects turn progress within 5 cm per trial. Rejected weights stay in the epoch file. Only a passing candidate writes `best.json`, so use the default live command if the output folder has no winner yet. This is bounded offline practice. Passing a regression suite cannot guarantee improvements on new commands.

### Host comparison

The [race worker](../tools/soma-race.py) reads JSON lines and returns a rig description first. Send `{"reset":"trained"}` or `{"reset":"base"}`, optionally with `"stopAt":[10,0]`. For each `{"forward":1,"chase":true}`, apply the two successive solved pelvis displacements to the host at 60 Hz. The returned samples are positions in metres, not deltas. Use zero forward demand to brake. Sum both components of `slip` during travel, then divide the first by the second to get load-weighted tangential contact speed in m/s including impacts.

Give both actors clear parallel lanes, identical start ticks and a common command clock. Test both a fly-through followed by release and a known stopping point. Swap lanes. Reject invalid support, contact correction or a missed finish. Report the first 2 m, the 10 m crossing, peak travel past the line and time to remain inside the target separately. The host supplies the opponent, collision checks and objective. This bridge assumes flat ground and has no collision feedback from the host. The private game adapter and replays stay local.

## Two-handed freight through the ship

After [setup](#reproduce-the-setup), run the joint controllers with a free case and a passive sliding door.

```sh
node tools/soma-live.mjs --freight --kg 2
python tools/freight-check.py
python tools/freight-check.py --ship
python tools/soma_exchange.py --freight --kg 2 --record out/freight.json
node tools/soma.mjs --freight
```

The last command builds a standalone replay at `out/freight.html`. Use **V** for both grips, **B** for the door, **M** for the planned route, **T** for posture, **P** to pause and **0** to restart. In live mode press **H** before the helper pushes to delay the door and press it again to proceed. **G** opens the grips. The two force readings are signed vertical loads on the case, averaged over one tracker interval.

The [freight scene](../tools/soma_freight.py) reads local lower-deck collision boxes from `out/qa/ship_boxes.json` or `--ship PATH`. Use the JSON export for freight and the existing GLB for tabletop and supply trials. Omit the file for a standalone passage with a matching obstacle. The local import selects axis-aligned floors, walls, frames, fixtures and crates for the lab and corridor. The stand, two-handle case and 4.25 kg sliding assembly are authored physics boxes. The viewer cuts away foreground walls and the header to keep the carry visible. Collision stays active.

The helper pushes the yellow handle along a damped rail. The carrier waits for hand impulse and 1.90 m of opening, then resumes at the same gait phase. A three-lane clearance check chooses the sidestep past the crates or rejects the route. The start, destination region and gait schedule are known. This covers one passage on one deck. It does not provide free exploration or write to a live game.

The carrier uses measured pelvis motion, paired arm IK and a pitch correction for the estimated load moment. Both wrists have independent finger motors. The left arm mirrors the sagittal frame with the SOMA hinge signs. A higher pitch drive gain leaves room for torque within the original target angles. The original force limits remain. A friction impedance ratio of 100 reduces numerical creep during prolonged contact. The case is supported only by contact, with no grasp constraints.

The carrier tucks the case 3 cm closer to the torso during transit. The two forward legs request 0.8 m/s. Unloaded arms fade to 5% of reach stiffness, with damping scaled by the square root of the stiffness ratio. The helper's unused arm stays compliant throughout. The [checks](../tools/freight-check.py) cover a 2 kg delivery, deliberate opening and a delayed 1.5 kg trial. They measure hand support, clearance, hinge and wrist ranges, chest shake, obstacle contact, door impulse and settled release.

The route advances 10 m with 1.51 m of lateral motion. The 2 kg ship run took 33.37 s with 9.64 and 9.97 N mean hand support. The prior 0.5 m/s carry took 40.87 s. The current checks cover both the local ship and a standalone passage. The 0.2–5 kg input range allows failure experiments. Heavier loads remain unverified with this controller.

## Supply and breaker practice

After [setup](#reproduce-the-setup), put local, metre-scale GLBs in `out/qa` or pass `--props DIRECTORY`. All trials require `power_box_01.glb` plus the selected prop. The [deck](#two-person-deck-exchange) is optional. These assets and replays stay local.

| Item | Local file | Default mass | Second check |
| --- | --- | ---: | ---: |
| cap | lab_cap_05.glb | 18 g | 50 g over 1.44 m |
| vial | lab_bottle_02.glb | 35 g | 75 g over 1.20 m |
| bottle | lab_bottle_01.glb | 45 g | 95 g over 1.44 m |
| beaker | lab_beaker_small.glb | 65 g | 100 g over 1.44 m |

```sh
node tools/soma-live.mjs --duty beaker --kg 0.1 --metres 1.44
python tools/soma_exchange.py --duty bottle --record out/duty.json
node tools/soma.mjs --duty
python tools/duty-check.py
python tools/duty-check.py --random 3 --seed 41 --report out/practice.json
```

In the live lab, **H** raises the second actor's hand to interrupt the reset. **G** opens the grip. **B** follows the breaker and **V** follows the cargo. **T** overlays posture in wide view. **P** pauses and **0** retries. The recording opens as `out/duty.html` with scrubbing and the same cameras.

Actor A picks up the specified item, side-steps to the second stand and sets it down. An opposed thumb and finger grip must be observed in each carrying interval. The stand has to take the load before the hand clears it. The item must settle upright within 60 mm of the target for half a second. Actor B must physically depress a spring-loaded pad for three uninterrupted seconds. The pad is an authored control on the local panel. The duration follows the game rule. Power and supply are separate simulation outcomes. Neither writes to a running game.

The [controller](../tools/soma_duties.py) uses the pretrained walking tracker and planned reaches with known object poses. It selects a grip height and finger closure per shape. Distance defaults to 0.96 m. Stop timing rounds to the nearest quarter second while the wrist target retains the requested distance. The four shapes have no added handles or attachment constraints. The renderer uses the original triangles with solid colors. Contact uses convex hulls of the source vertices, sectioned at the bottle necks and panel door. Small recesses and hollow interiors can still be filled. Finger capsules approximate the skin. Mass, uniform density and friction are practice assumptions.

The [practice runner](../tools/duty-check.py) checks joint and wrist limits at each physics step, measured support, lifted clearance and posture. It interrupts the reset, opens the hand, removes grip friction and reproduces an early slip above the correct stand. Random runs vary mass and distance with a repeatable seed. These are evaluation episodes. They do not update network weights or train navigation through rooms.

## Pick up, carry and hand over

After [setup](#reproduce-the-setup), run `node tools/soma-live.mjs --carry bar` for the 40 g bar or `node tools/soma-live.mjs --carry case` for the 55 g case. Both use the [deck loader](#two-person-deck-exchange) and work on the standalone floor. The two shapes have matching 52 mm grips. Each visible piece uses its own box geom on a single free body.

**T** shows vertical guides and the solved pelvis, neck and head in wide view. **V** follows the object up close. **H** makes the receiver wait before taking the load. Press it again to continue. **G** opens the hands. Try it during either carry. **P** pauses and **0** restarts. Drag to orbit and scroll to zoom.

Trunk lean measures the line from hips to neck against gravity. Head tilt measures the skull's up axis against vertical. Offset is the perpendicular distance from the head joint to the extended trunk line. It includes the rig's neutral geometry. The posture controller biases resting shoulders, then redistributes pitch between lower neck and head based on measured offset. The overlay compares the projected lines while the numbers are measured in 3D. These are engineering checks for this rig.

The pretrained tracker drives side steps and balance. A timed reach controller solves arm targets at 120 Hz, with a timed finger closure and contact checks. Each hand's signed vertical force is measured from the contact wrenches at 960 Hz and averaged over a 30 Hz control interval. Negative force means pushing down. The sender waits for three intervals with opposed contact on both grips and at least a quarter of the weight supported by the receiver. The second carry requires independent support after the sender clears the object. Delivery requires a settled load on the destination and both hands clear. The high-friction grips use modeled rolling and torsional resistance. This is a fixed route between two stands with known grip locations. It does not train a general grasp policy or estimate object poses from vision.

From the local SOMA Python environment, run the regression checks or make a local scrub-enabled replay.

```sh
python tools/carry-check.py
node tools/soma-live.mjs --carry bar --check
python tools/soma_exchange.py --carry case --record out/carry.json
node tools/soma.mjs --carry
```

Open `out/carry.html` for the recorded trial. Use `python tools/carry-check.py --ship` to check the local deck file. Checks compare corrected and uncorrected posture, verify both walks and wrist motion, withhold readiness, disable receiver closure, remove grip friction and force an early release.

## Two-person deck exchange

After [setup](#reproduce-the-setup), run `node tools/soma-live.mjs --exchange`. Add `--detour` for the longer approach around freight. **H** withholds or releases readiness before a push, **P** pauses, **V** switches to table height detail and **0** restarts. Drag to orbit and scroll to zoom. The readouts show cumulative normal contact impulse per right hand in N·s and the parcel's signed position relative to the table center in cm.

The default test floor works without game files. To use your own compatible ship GLB locally, pass `--ship path/to/ship.glb` or put it at `out/qa/deck-source.glb`. The loader accepts the open deck, containers and a crate from specific baked triangle groups. It verifies all eight corners and the two triangles covering each face. It converts ship coordinates to (x, −z, y) in metres and recenters the station. The detour relocates one crate to the approach. The station, legs and 250 g parcel are native boxes. Their visible dimensions come from the compiled physics geoms. The viewer cuts away foreground containers for visibility and draws the deck top under the shadows. Leave local game assets, replays and checkpoints under ignored output paths.

Two independent copies of the 98-axis actor share a 960 Hz MuJoCo simulation. The pretrained tracker runs at 30 Hz. A waypoint plan steers the walking references. Both solved pelvis positions and speeds gate the reach. The arm controller targets a closed-hand push with limited motors. The parcel is free in six dimensions. Each leg of the exchange requires measured hand contact and a settled parcel at least 45 mm beyond the center. A fall, obstructed path, drop, miss or timeout ends the trial. This is a fixed station task with privileged state. There is no ship motion, whole-level pathfinding, lifting or hand-to-hand grasp here.

From the local SOMA Python environment, run these checks and optionally fit a policy and build a scrub-enabled replay.

```sh
python tools/exchange-check.py
node tools/soma-live.mjs --exchange --check
python tools/fit-exchange.py
python tools/soma_exchange.py --policy out/exchange-policy.json --detour --record out/exchange.json
node tools/soma.mjs --exchange
```

Add `--ship` to the Python check to test the local deck file. It also removes hand contact, withholds readiness and deliberately walks into the crate. Fitting searches target stroke and waypoint clearance in metres on both routes, checks a delayed signal and writes the results to `out/exchange-policy.json`. Use `--policy out/exchange-policy.json` in the live lab to load it. The tracker weights remain fixed. These trials test a specific layout and response to timing changes.

## Tabletop grasp lab

Complete the [SOMA setup](#reproduce-the-setup) first. Download the [GraspXL](https://github.com/zdchan/GraspXL/tree/53ab112d05c55712030af58c10a6055e6f3da36a) right-hand checkpoint into the local output folder. The adapter checks its SHA-256 digest and loads tensors on the CPU.

```powershell
curl.exe -fL https://raw.githubusercontent.com/zdchan/GraspXL/53ab112d05c55712030af58c10a6055e6f3da36a/raisimGymTorch/data_all/floating_mixed/full_5600_r.pt -o out/grasp-xl.pt
node tools/soma-live.mjs --grasp
```

On Windows you can also open `tools/grasp.cmd`. Choose **1** cube, **2** cylinder or **3** ball. **P** pauses or resumes and **0** restarts. Drag to orbit, scroll to zoom, and press **V** to switch between the hand and the whole body. Try opening the hand with **G** at four seconds. The command stays active until restart. Switching finger control or friction restarts the same shape. Speed affects display time only.

In hand view **V**, pause with **P** to compare the five measured thumb angles with their limits. The base has opposition, spread and flexion. The knuckle (MCP) and tip (IP) each have one flexion axis. The three base hinges approximate a coupled human thumb joint. These are solved angles under contact load. The thumb web smooths locally as the thumb rotates across the palm.

Each trial starts with the right arm raised. The character reaches over a 45 g object and attempts to carry it 105 mm across the table. The mint mark is painted on the surface. The object has a free joint and no actuator. Its position and rotation come from MuJoCo, including after a missed grip. Table resistance stays constant when you remove hand friction. The visible table legs are decorative. The hand uses capsule and palm proxies, so skin contact can differ slightly from solver contact.

### Who controls the grasp

- NVIDIA SOMA tracks a standing reference at 30 Hz. Its preview includes the planned arm posture. A damped least-squares solve updates ten right arm motor targets at 240 Hz using the moving torso. The reach, close, lift, carry and release schedule is authored. The pelvis remains free. MuJoCo steps at 960 Hz.
- The [GraspXL adapter](../tools/grasp_xl.py) observes the actual hand, relative object motion, contact flags, estimated normal impulses and nearest surface vectors at 21 sites. The entire primitive is graspable. This approximates the [source observations](https://github.com/zdchan/GraspXL/blob/53ab112d05c55712030af58c10a6055e6f3da36a/raisimGymTorch/raisimGymTorch/env/envs/ours_demo/Environment.hpp) with analytic surfaces, wrist-frame errors and a linear projection of hinge angles.
- GraspXL originally controlled a floating MANO hand. We discard the six wrist actions, project 45 finger components onto 21 compatible hand axes and leave the two palm cup axes on their authored targets. Each learned correction is limited to 0.09 rad and fades with grip. The inspector reports the largest commanded correction. **Prior only** keeps the same authored closure and removes that contribution.
- This is a fixed right-hand pick and place. It uses known object geometry and a known starting point. It has no search for new grasps, walking carry, vision, or learned arm planning. No OmniGrasp weights are used.

The simulation settles for one second before the trial clock starts. The head turns toward the pickup and then the destination. The arm solver maintains clearance between the right shoulder and neck collision shapes while following overlapping reach and lift targets. Just before lateral travel the controller checks for loaded thumb contact and at least one other finger. If either is missing, it opens and withdraws. This check covers the initial lift. A later slip can still miss the target.

### Posture and joint limits

The lab opens in full-body view. The arm inspector reports the solved right forearm turn, wrist flexion and wrist deviation in degrees. Its ranges follow the [arm](../examples/arm.mjs) and [hand](../examples/pose.mjs) controls. These angles come from the combined rotation of three SOMA hinges. Reading an individual motor as the wrist bend gave misleading results.

The tabletop scene mounts the right palm at a fixed 90° around local Y, with the thumb forward and palm down in the T pose. The palm has no additional joint. The visual hand and finger chains use this same mounted pose. The ordinary tracker retains its original bind. The tabletop solver biases redundant shoulder and elbow motion toward a relaxed reach. It checks both the proposed posture and the compensated motor targets against the combined wrist ranges, retaining the last safe target when necessary. All 98 motor requests in this scene are bounded by their joint ranges. The underlying stops remain compliant, including when unpowered.

The skin uses shorter transitions from the chest to the neck and blends the deltoid into the rib cage. The visible radius carries the longitudinal part of palm rotation. A separate skin fit preserves foot thickness over the lower SOMA ankle while holding the sole and toe hinge in place. These are surface corrections. The bone and contact models remain simplified.

### Check the physical result

Run `out/pm-env/Scripts/python -B tools/grasp-check.py` and `node tools/soma-live.mjs --grasp --check`. The first checks each shape with and without learned corrections, with grip friction set to zero, and with an early opening command. Clearance uses the lowest point of the rotated object. Success requires a grip with thumb and another digit above 40 mm near the target, followed by at least half a second settled on the table within 25 mm and clear of the hand. The regression also checks sustained contact during transport and motor shutdown. The browser check exercises live controls and saves local screenshots under `out/qa`.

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
out/pm-env/Scripts/python -B tools/soma-release-check.py
out/pm-env/Scripts/python -B tools/soma-hands-check.py
out/pm-env/Scripts/python -B tools/soma-steering-check.py --stress
```

The Python exporter verifies both files against their Git LFS SHA-256 values before tensor-only loading. It generates `out/soma.json` for the checks and replay builder. Rebuild older replays to include neutral pivots and signed limits. The live lab reads the original model and motion pack directly.

## Controller contract

For precision control, send `{"reset":"manual"}` then `{"command":[1,0,0]}` for forward travel or `{"command":[0,0,0]}` to stop. Entries are forward, left and left turn in [-1, 1]. The [steering module](../tools/soma_steering.py) generates seven future targets from a smoothed velocity command and a one-second stepping cycle. The jog's initial spine pose supplies the resting torso alignment. There is no advancing recording in this mode. A separate kinematic skeleton predicts limb targets, while the actor reads actual poses and velocities and commands joint motors. The physics body receives no prescribed root movement. Nominal speeds are 1 m/s forward, 0.7 m/s backward, 0.5 m/s sideways and 1.1 rad/s turning. Precision uses elliptic friction with a 9 ms contact time constant and impedance ratio 10. Resetting to a recording restores the original contact settings.

[Tracker](../tools/protomotions.py) is a small standalone inference implementation of the pinned [Anatomical SOMA model](https://github.com/NVlabs/ProtoMotions/tree/ad3be4df7d0841c30d2cb1e26d2a60262ce43b6d/data/pretrained_models/motion_tracker/anatomic_soma_bones_fsq). It loads the upstream MJCF, motor configuration and trained actor tensors. It does not import the training framework. Use `Tracker.reset(clip)`, then call `step(force, drive)` at 30 Hz and `sample()` to retrieve a frame. Alternatively use `--stream`, read the metadata line, send `{"reset":0}` and then one JSON line per update such as `{"force":[150,0,0],"drive":true}`. Read one response for each request and reset after `done`.

1. Initialize positions and velocities from one sample. During motion the solver owns the free root and joints. The target sequence advances independently.
2. Read world body positions, orientations and velocities. Express observations relative to chest heading. Seven target times span one to 25 future decisions. The policy quantizes 40 latent scalars to nine levels and decodes them with current body state into 52 angle commands.
3. Scale the commands with the saved offsets and gains. Advance torque-limited position servos and contacts for 32 substeps at 960 Hz. The floor is flat. Force is in newtons in SOMA coordinates, +X forward, +Y left and +Z up.
4. Send 23 body poses in metres, wxyz quaternions and the solved joint angles to the [binding](../src/motion/soma.mjs). Rotate into Marrowfield's +Z forward, +X left, +Y up frame. Calibrate segment geometry once using neutral offsets from MuJoCo. Each segment then follows its solved position and orientation with fixed dimensions. The skin blends length corrections separately from rigid rotations. Multiple vertebrae share a simulated body. Each toe hinge carries the corresponding group of phalanges. Finger geometry follows the solved angles independently of the motor targets.

## Physical fingers

The pinned ProtoMotions package includes [SMPL-X finger joints](https://github.com/NVlabs/ProtoMotions/blob/ad3be4df7d0841c30d2cb1e26d2a60262ce43b6d/protomotions/data/assets/mjcf/smplx_humanoid.xml) and a [G1 Dex3 configuration](https://github.com/NVlabs/ProtoMotions/blob/ad3be4df7d0841c30d2cb1e26d2a60262ce43b6d/protomotions/robot_configs/g1_dex3.py) with seven robot hand motors per side. The Anatomical SOMA checkpoint ends at the wrists. Following the G1 separation of body tracking and hand commands, the adapter preserves the original 53 observed bodies and 52 outputs. It adds 17 moving links and 23 independently simulated axes per hand to the same MuJoCo solve. The first 52 entries in feedback follow the original motor order. The remaining entries use named hand axes, left then right.

At startup Python invokes Node once to [read the existing rig](../tools/soma-hand.mjs), limits and fist path. The [hand model](../tools/soma_hands.py) shares the original mass and neutral center of mass between the palm and digits. Each finger has knuckle spread, knuckle bend and two distal bends. The outer two fingers also cup at the palm. Each thumb has five axes including opposition. Contact uses capsules and a palm box. Inertia, collision dimensions and gains are estimates. The controller follows an authored closing path with torque limited to 0.32 N·m per axis. The mesh can still intersect in extreme poses or arbitrary combinations. Grasp planning and force-controlled object manipulation remain open.

Supply `{"hands":[[1,0,1,1,1],[0,0,0,0,0]]}` each tick to extend the left index and open the right hand. Each row orders curl fractions from thumb to little finger. Omitting both hand commands holds the last intermediate targets. A reset begins at 24% curl. The [hand check](../tools/soma-hands-check.py) compares simulated pivots with the visible fingers, checks thumb skin clearance through opening and closure, commands all ten digits separately while walking and applies a 3 N load to one fingertip. It also measures finger-floor contact force after motor release.

Add `"pinch":[true,false]` to the live request each tick for a left pinch, or switch the two values for the right. With curl input present, omitting the pinch field releases it. The response includes `pads`, one pair of signed separation in metres and normal force in newtons per hand. The thumb and index pass through a relaxed pose before entering or leaving the pinch. Fist timing follows joint travel along the curl path. In free control, the standing and walking reference eases the corresponding upper arm outward to clear the thigh. Recorded body references stay unchanged.

The pinch uses authored motor targets calibrated to this rig. Two massless spheres on each hand resolve contact only against one another. The hand still interacts with other objects through its existing capsules. This is a fingertip contact exercise, separate from the tabletop policy. The hand check tests loaded skin clearance on both sides while walking, then pulls one thumb away with 3 N and checks contact recovery at fixed motor targets.

## Unpowered motion

The pelvis is free. The same 98 signed hinge axes and ranges apply during tracking and release. A knee or elbow has one hinge. Hip and shoulder sockets each use three. Joint stops begin to brake 1° inside the body and palm cup ranges, 2° at the thumb base flexion axis and 3.5° at the other digit axes, with a time constant of two 960 Hz timesteps. The added axes have passive damping of 0.012 N·m·s/rad during release. These are compliant constraints. Extreme loads could still exceed the range.

On release, the tracker skips policy inference and disables actuation through integration and the final dynamics evaluation. The streaming API takes a drive flag per tick. The live interface keeps sending `drive: false` until restart. The passive solve uses 10% of the MJCF damping coefficients and zero spring stiffness. This is an empirical setting. Gravity, collisions, joint limits and external pushes continue to act. There is no pose clamp or powered return to neutral. The model's ranges and damping have no independent human ligament validation.

The [release check](../tools/soma-release-check.py) measures 19,808 unpowered substeps across seven trials including turning under a push, walking, jogging and jumping. Every axis moved by more than 1° in at least one case. No axis crossed its limit and motor torque stayed zero. The closest approach was 0.152° inside the limit. The check also exercises reset and verifies passive dissipation.

## Checks and boundaries

The [steering check](../tools/soma-steering-check.py) covers direction, stopping, simultaneous turn and walk, opposite arm swing, contact slip, motor release and restoring playback. The optional stress test switches commands every half second across eight seeded 16-second trials. Hands, ankles and feet can still slide or miss their targets. Disturbances can cause falls. Use **0** to restart. Free control currently covers flat-ground walking and turning. Selecting another mode restarts the actor.

The [replay check](../tools/soma-check.mjs) measures mean position error over the 53 original simulated bodies including 30 hinge carriers. Average each clip after initialization, then average the ten clips equally. The local run measured 4.47 cm. The largest single-frame mean was 15.09 cm.

Separately, the maximum world-space body pivot gap was 0.00179 mm over 2,139 frames. This is consistent with the precision of the transmitted poses. The check measures the preceding bone's distal end except at the two clavicle roots, tests both sides of connected joints and deliberately changes one neutral forearm by 20 mm to verify sensitivity. This measures registration of the articulated rig. Skin contacts, mesh enclosure and anatomical landmark accuracy remain separate checks.

The pushed walk diverged by 7.68 cm at frame 65 and returned within 1.5 mm of the unpushed pelvis at the last frame. Motor release dropped the pelvis below 25 cm with zero measured motor effort. These checks do not establish arbitrary recovery, transitions or a multi-bot game runtime. The fall clip has an intentional fall target.

The [source](https://github.com/NVlabs/ProtoMotions/tree/ad3be4df7d0841c30d2cb1e26d2a60262ce43b6d) is Apache-2.0. The checkpoint is licensed by NVIDIA Corporation under the NVIDIA Open Model License. See the [model card and notices](https://github.com/NVlabs/ProtoMotions/blob/ad3be4df7d0841c30d2cb1e26d2a60262ce43b6d/data/pretrained_models/motion_tracker/anatomic_soma_bones_fsq/MODEL_CARD.md). Motion and robot asset rights require separate review before distribution. Keep the clone, model, BONES-SEED samples and generated artifacts local.
