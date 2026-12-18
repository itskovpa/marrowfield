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

Run `node tools/momentum.mjs`. At both 240 and 480 Hz the default rig completed all 14 tested push timings with feedback, and 13 without it. For the 13 paired successes, root-mean-square roll over the second after each push decreased by 3.84% and 3.65% respectively. The sweep uses one lateral direction, one speed, one impulse and a flat floor. These are deterministic regression cases used during tuning. They establish the controller response in this scene. Human likeness still needs independent comparisons against captured perturbation trials.

A separate spot check at 240 Hz used ±16 N·s across the chest after six completed steps. For 1.8 m/s, wait another 10, 18, 27, 38, 47, 56, 66 or 78 ticks before pushing. For 4.2 m/s, use 9, 16, 24, 34, 42, 50, 59 or 70 ticks. Over one second after each push the adaptive runner stayed upright in 32 of 32 cases, the baseline in 30 of 32. Both baseline falls occurred at 1.8 m/s. These are additional simulated cases on the same body.

The automated check also exercises translation, spin, off-axis impulses, support anchors, sliding, flight and inversion. Constant three-axis angular momentum is checked between fully airborne samples of undisturbed flights. A push in midair changes velocity and joint targets while retaining the planned rotation corrections, so angular momentum after that push can deviate. Grounded locomotion, falls and handstands still use reduced dynamics. Flight planning adds work at release, particularly on long jumps. The controller adapts to current state and recent grip, with no training or persistent learning of gains.
