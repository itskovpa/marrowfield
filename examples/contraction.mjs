import { buildChains } from '../src/anatomy/chains.mjs';
import { stepHinge } from '../src/physics/hinge.mjs';
import { fiberTorque } from '../src/physics/fiber.mjs';
import { measureMuscle, stepMuscle } from '../src/physics/muscle.mjs';
import { downwardForce, inScope } from '../src/physics/field.mjs';
import { recordLeg } from './kick.mjs';
import { createTarget } from './target.mjs';

const gestures = { bend: 1, reach: 0.075, wrist: 0.08, nod: 0.06, lean: -0.035 };

export function recordContraction({ rig, lift, recipe }, rate = 960, chains = buildChains(rig, recipe.workbench.release)) {
  const { field, actor, workbench } = recipe;
  const { loadSide, drive } = workbench;
  const substeps = rate / 60;
  if (!Number.isInteger(substeps) || substeps < 4 || substeps > 32 || !Number.isFinite(drive) || drive < 0 || drive > 1) {
    throw new RangeError('Expected 240–1920 Hz in multiples of 60 and drive in [0,1]');
  }
  const scoped = inScope(actor, field);
  const { clip, times, body } = lift;
  const track = () => new Float64Array(times.length);
  const dt = 1 / rate;
  let shot;
  for (const side of ['left', 'right']) {
    const leg = legChains(chains, side);
    if (side === loadSide && workbench.take === 'target') shot = recordShot(leg, workbench, lift, rate);
    else recordLeg(leg, times.length, rate, drive, workbench.take === 'kick' && side === loadSide);
  }
  const order = chains.filter(chain => Object.hasOwn(gestures, chain.key))
    .sort((first, second) => Number(first.key === 'bend') - Number(second.key === 'bend'));
  for (const chain of order) {
    const { muscles, hinge, key } = chain;
    const ratio = gestures[key];
    const state = { angle: ratio * clip.angle[0], speed: 0 };
    chain.angle = track();
    chain.speed = track();
    chain.passive = track();
    chain.torque = track();
    for (const unit of muscles) {
      unit.length = track();
      unit.force = track();
      unit.activity = track();
      measureMuscle(unit.path, state.angle);
      unit.lengthM = unit.path.lengthM - unit.tendonM;
    }
    const elbow = key === 'bend';
    const loaded = elbow && chain.side === loadSide && scoped;
    const lean = elbow && chains.find(item => item.key === 'lean').angle;
    const reach = elbow && chains.find(item => item.key === 'reach' && item.side === chain.side).angle;
    const wrist = elbow && chains.find(item => item.key === 'wrist' && item.side === chain.side).angle;
    const capacity = muscles.reduce((sum, unit) => sum + unit.maxN * Math.max(0, unit.path.momentArmM), 0);
    const gain = Math.min(1.75, 380 * hinge.inertiaKgM2 / capacity);
    const damping = 1.4 * Math.sqrt(gain * hinge.inertiaKgM2 / capacity);
    const drag = hinge.inertiaKgM2 * 6;
    for (let tick = 0; tick <= (times.length - 1) * substeps; tick++) {
      const frame = Math.floor(tick / substeps), sample = tick % substeps;
      const next = Math.min(times.length - 1, frame + 1);
      const target = ratio * (clip.angle[frame] + sample / substeps * (clip.angle[next] - clip.angle[frame]));
      const velocity = ratio * (clip.speed[frame] + sample / substeps * (clip.speed[next] - clip.speed[frame]));
      const force = loaded ? downwardForce(field, tick / rate) : 0;
      const weight = elbow ? 9.81 * hinge.massMomentKgM : 0;
      const command = gain * (target - state.angle) + damping * (velocity - state.speed) + weight * Math.sin(target) / capacity;
      const brace = 0.025 + 0.04 * (clip.angle[frame] - clip.angle[0]);
      const passive = fiberTorque(chain.fibers, state.angle, state.speed);
      let torque = 0;
      for (const unit of muscles) {
        measureMuscle(unit.path, state.angle);
        const stimulus = brace + Math.max(0, unit.path.momentArmM < 0 ? -command : command);
        if (tick) torque += stepMuscle(unit, drive * Math.min(1, stimulus), dt);
        if (!sample) {
          unit.length[frame] = unit.lengthM;
          unit.force[frame] = unit.tensionN;
          unit.activity[frame] = unit.activation;
        }
      }
      if (!sample) {
        chain.angle[frame] = state.angle;
        chain.speed[frame] = state.speed;
        chain.passive[frame] = passive;
        chain.torque[frame] = torque;
      }
      let external = 0;
      if (elbow) {
        const fraction = sample / substeps;
        const pitch = state.angle + (1 - fraction) * (reach[frame] - lean[frame]) + fraction * (reach[next] - lean[next]);
        const palm = pitch + (1 - fraction) * wrist[frame] + fraction * wrist[next];
        const correction = (body.palmM - body.forearmM) * (Math.sin(palm) - Math.sin(pitch));
        external = (weight + force * body.palmM) * Math.sin(pitch) + (9.81 * body.handKg + force) * correction;
      }
      stepHinge(state, hinge, torque + passive - external - drag * state.speed, dt);
    }
  }
  const focus = chains.find(chain => chain.side === loadSide && chain.key === 'bend');
  return { chains, focus, shot };
}

function recordShot(leg, workbench, lift, rate) {
  const { shot, interact } = createTarget(lift.body, leg, workbench.target, lift.times.length, rate);
  recordLeg(leg, lift.times.length, rate, workbench.drive, true, interact);
  return shot;
}

export function refreshShot(session) {
  const { workbench } = session.recipe;
  if (!session.contraction?.shot || workbench.take !== 'target') throw new RangeError('Expected a target take');
  const leg = legChains(session.contraction.chains, workbench.loadSide);
  const shot = recordShot(leg, workbench, session.lift, 960);
  session.contraction = { ...session.contraction, shot };
}

export function legChains(chains, side) {
  return ['hip', 'knee', 'ankle'].map(key => chains.find(chain => chain.side === side && chain.key === key));
}

export function contractionPose({ chains }, frame) {
  const pose = { reduced: true, left: {}, right: {} };
  for (const chain of chains) (chain.side ? pose[chain.side] : pose)[chain.key] = chain.angle[frame];
  return pose;
}
