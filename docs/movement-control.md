# How a runner recovers from a push

In the [walking lab](walking.md), choose **Replay side push**. Switch **Adaptive running** off and repeat. Both trials reset the target speed to 2.7 m/s and floor friction to 0.85. A 20 N·s impulse acts to the left 2.325 s into the run, about 8 ms before toe-off. The runner has very little time left to change velocity through the planted foot.

The baseline tries to regain the original velocity before leaving the ground. Its required impulse exceeds the remaining friction budget and the controller hands off to a fall. The adaptive runner accepts 20 / 72.2 ≈ 0.277 m/s of lateral drift, finishes the planned forward push and uses the next contact to recover. The fall is a consequence of the baseline controller's failure criterion. This comparison cannot predict whether a human would fall.

## What natural and robotic systems suggest

| Evidence | Implication for the controller |
| --- | --- |
| [Bruijn & van Dieën, 2018](https://doi.org/10.1098/rsif.2017.0816) review how people combine visual, vestibular and proprioceptive information to estimate balance. Foot placement, ankle moments and trunk motion all contribute. | Read body motion and available support together. The game has direct access to state and currently omits sensory delay and noise. |
| [Rankin et al., 2014](https://doi.org/10.1152/jn.00138.2014) perturbed the swing leg during walking. Greater lateral displacement of the center of mass relative to the stance foot was associated with more swing-phase gluteus medius activity and more lateral placement. | Adjust the landing while the leg can still move. Applying the principle to running is an engineering hypothesis. The study does not supply these running gains. |
| [Hof et al., 2005](https://doi.org/10.1016/j.jbiomech.2004.03.025) extrapolate balance using position plus velocity times `sqrt(length / gravity)`. [Todorov & Jordan, 2002](https://doi.org/10.1038/nn963) model corrections concentrated on errors that matter for a task. | Predict lateral deviation, ignore a small amount of normal sway and allow multiple joint paths to satisfy the same task. |
| [MIT, Simple Models of Legged Locomotion](https://underactuated.mit.edu/simple_legs.html) describes Raibert's separate controls for hopping height, forward speed and body attitude. [MIT, Humanoids](https://underactuated.mit.edu/humanoids.html) covers momentum about the center of mass and feasible contact forces. | Separate the requested speed, the swing target and the available ground impulse. Turning and braking share the same traction budget. |
| [Geyer & Herr, 2010](https://doi.org/10.1109/TNSRE.2010.2047592) demonstrate walking in a simulated muscle-reflex model. | A possible later experiment is to replace one joint controller with a delayed force or length feedback loop and measure whether the foot and trunk responses survive. Muscle geometry in this lab currently follows pose. |

## From a moving hand to a step

1. [Segment motion](../src/physics/segments.mjs) samples 15 rig regions each physics tick. They are pelvis, trunk, head and six per side covering thigh, shin, foot, upper arm, forearm and hand. Rigid ellipsoids approximate their mass distributions. The fractions are estimates shared with the flight model. For each region, sum mass times world velocity and angular momentum about the moving whole-body center. The latter includes both orbital motion and spin. Rotating the covariance axes gives a pose-dependent inertia tensor. A chest push uses that tensor to convert angular impulse into a change in angular velocity.
2. [Running feedback](../src/motion/feedback.mjs) compares the measured lateral velocity with the planned velocity, projects tilt and tilt rate over `sqrt(height / gravity)`, and converts the deviation into a bounded swing-foot correction and torso lean. At default scale the dead zone is 12 mm. The target can move 33 mm inward or 135 mm outward. The response tapers over the final 75 ms. The planted correction produces a reduced restoring moment that eases off as the body straightens.
3. [Stance](../src/motion/running.mjs) retains peak grip usage from the preceding stance with decay. Little grip reduces acceleration and the allowed turn rate. After a late lateral impulse, the runner can carry the disturbance into flight if it can still pay for propulsion. The same friction limit applies in both modes. With zero friction a stationary runner cannot start and a moving runner cannot power the next stride.
4. [Pose reconstruction](../src/anatomy/walking.mjs) adjusts the torso and solves both legs again with fixed ankle targets. Leg reach can prevent the grounded center from matching the requested height. In running flight the residual translation aligns the segment center with the ballistic path.
5. [Airborne rotation](../src/physics/air-turn.mjs) predicts successive joint poses and solves a common rotation around the body center for each interval. A single takeoff angular momentum is chosen to reach the intended orientation at touchdown. Initializing from the planned motion preserves full turns. This is a boundary condition on a prescribed maneuver. The solver does not establish that the muscles or ground torques could produce that takeoff.

## Muscle-driven stance

For level walking and running with the same solver, see [stride recruitment and training](stride-training.md).

The [stance controller](../src/motion/muscle-balance.mjs) runs independently of the renderer at 240 Hz or higher. Call `muscleBalance(body)` with a generated body. Each `step()` advances one fixed tick. `push('chest', 0, 15)` delivers 15 N·s along world +Z over 0.1 s. The [lab adapter](../src/motion/stance.mjs) adds body-relative disturbances, knee bends, joint requests and rendering frames.

1. The [articulated model](../src/anatomy/articulation.mjs) assigns a mass and three second moments to each of 15 segments. A freely translating and rotating pelvis supports 32 relative revolute coordinates across the spine, neck, hips, knees, ankles, shoulders, forearms and wrists. Distances use metres and angles use radians. The world has +Y up and +Z anterior at rest.
2. The [tree solver](../src/physics/articulated.mjs) computes the mass matrix from position and orientation Jacobians. It includes gravity, centripetal and Coriolis terms. Recruitment estimates a double-support pressure distribution from a desired acceleration and its required wrench. It uses this estimate and local stretch feedback to request signed joint torques. The estimated wrench never enters the external force vector.
3. Each axis has two [opposing muscle groups](../src/physics/antagonists.mjs). Signed constant moment arm `r` gives path length `L₀ − r(q − q₀)`. Activation rises and decays with 18 and 32 ms time constants. The shared [fiber and tendon model](../src/physics/muscle.mjs) produces tension. Only the sum of `r × tension` contributes active joint torque. The first tick initializes standing pretension. Subsequent requests must wait for activation and tendon loading.
4. A factored mass solve handles coupled motion and implicit viscosity. Iterated unilateral joint stops and floor impulses limit penetration and bound tangential impulse by friction times normal impulse. Total linear momentum advances by external impulse. The new segment axes determine the corresponding pelvis velocity. The inspector sums instantaneous orbital and spin momentum. No step writes a desired pelvis position or overwrites the pose with IK.
5. Excessive trunk tilt or a low center of mass switches recruitment to protective targets. At a mass height below 0.54 m times body scale the lab marks the trial down and reduces drive to 24% of its setting. The same dynamic joints and contacts continue to run. Reset starts the next trial.

The actuator strengths, lever arms, joint ranges, bracing thresholds and controller gains are estimates. One pair represents an axis, while the illustrated anatomy includes many separate muscles. The force model omits multi-joint routing, independent finger and vertebral dynamics, and body self-contact. Contact uses sparse probes. Extreme joint angles and impacts can show clipping. The stance policy assumes a level floor and has no recovery step.

Run `node tools/muscle-balance.mjs` for [reproducible checks](../tools/muscle-balance.mjs). The default 72.2 kg body stands for 20 s, shifts about 20.5 mm after a 15 N·s forward push and loads the hands without head contact after 45 N·s at 240 and 480 Hz. A zero-friction hand push tests momentum across the moving links. Removing all excitation or disabling the left knee pair causes a fall. These results characterize this simulated body only.

## Hierarchical controller

The [supervisor](../src/motion/hierarchy.mjs) retains the travel goal and checks obstacle distances before advancing the gait. It can temporarily request a stop on a straight approach to a block, increase swing clearance over a low obstacle or request a running jump at the next suitable stance. Turning and sidestepping remain under player control. The existing walking and running planners own stance duration and foot placement.

The [joint layer](../src/motion/joint-response.mjs) tracks short regional changes to the nominal gait with critically damped second-order responses. The pose solver evaluates the nominal and perturbed centers before recentering. Their horizontal difference is the **Mass shift** readout. During support, this shift changes the gravity lever for [upright control](../src/motion/posture-control.mjs). Correction torque is bounded by normal load times a nominal 0.22 m effective lever times strength. This combined ankle and hip approximation is a tuning choice. The torso may tilt, trigger a recovery step or lose balance. The displayed **Lean** measures controller pitch and roll, excluding animated spine bend.

The [obstacles](../src/physics/obstacles.mjs) are upright boxes with horizontal sliding and floor friction. The 3 kg hurdle is 115 mm high and the 55 kg block is 1.05 m high at default scale. Collision tests use 15 segment probes, an effective mass along the normal and a limb compliance estimate. An impulse on the box has an equal and opposite impulse on the character. During bracing the contact velocity comes from the tumbling body's motion. Position correction separates the probes by inverse mass. Probes can miss fingers or other extremities. The boxes do not tip, stack, support body weight or collide with each other. Scripted standing acrobatics and floor playback suspend these tests. Late placements, turns and poorly timed steps can still hit obstacles.

Use the [stress test](walking.md#stress-test) or call these methods on a recovery controller. Input X is left and Z is forward in the character's heading when the event occurs. The two disturbance examples below are independent.

```js
state.control.field.add('hurdle', 3.55);
state.control.disturb('left:hand', 'move', .6, .8);
state.control.disturb('chest', 'push', 16, 0);
state.control.balance.strength = .7;
state.control.randomize(1337, .8);
// Advance state.step() at the fixed rate. To end the sequence use
// state.control.stopRandom(). Clear the course with state.control.field.clear().
```

Run `node tools/hierarchy.mjs` to check seeded replay, all 15 target paths, fall and recovery thresholds, hurdle clearance, braking and resumption, impact and bracing clearance. The running jump checks compare internal motion with an external hand push at two tick rates. In flight the change in angular momentum is the impulse moment about the measured center. The corrected foot locations carry into the landing.

## Reuse and checks

```js
import { recoveryController } from './src/motion/recovery.mjs';

const state = recoveryController(rig);
state.adaptive = true;
state.steer(2.7);
for (let tick = 0; tick < 798; tick++) {
  if (tick === 558) state.push(20, 0);
  state.step();
}
const { parts, linear, angular, inertia } = state.momentum;
```

All vectors use world axes, +X left at the initial heading, +Y up, +Z forward. Linear momentum is in kg·m/s, angular momentum in kg·m²/s and inertia in kg·m². Copy arrays to keep a historical sample. The live controller reuses them. Floor practice and recorded get-ups suspend measurement. The cheaper `locomotion(body)` path uses the reduced mass state without building the rig each tick.

Run `node tools/momentum.mjs`. At both 240 and 480 Hz the default rig completed all 14 tested push timings with feedback, and 13 without it. For the 13 paired successes, root-mean-square roll over the second after each push decreased by 11.17% and 10.84% respectively. The sweep uses one lateral direction, one speed, one impulse and a flat floor. These are deterministic regression cases used during tuning. They establish the controller response in this scene. Human likeness still needs independent comparisons against captured perturbation trials.

A historical spot check on revision f19f90c at 240 Hz used ±16 N·s across the chest after six completed steps. For 1.8 m/s, wait another 10, 18, 27, 38, 47, 56, 66 or 78 ticks before pushing. For 4.2 m/s, use 9, 16, 24, 34, 42, 50, 59 or 70 ticks. Over one second after each push the adaptive runner stayed upright in 32 of 32 cases, the baseline in 30 of 32. Both baseline falls occurred at 1.8 m/s. These are additional simulated cases on the same body.

The automated check also exercises translation, spin, off-axis impulses, support anchors, sliding, flight and inversion. Constant three-axis angular momentum is checked between fully airborne samples of undisturbed flights. During a disturbed running flight the solver uses the most recent pose, the takeoff momentum and any applied impulse moments. Touchdown uses a small-angle correction and approximate foot contacts. Grounded locomotion, falls and handstands still use reduced dynamics. Flight planning adds work at release, particularly on long jumps. The controller adapts to current state and recent grip, with no training or persistent learning of gains.
