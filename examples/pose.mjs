import { poseRig } from '../src/anatomy/pose.mjs';
import { fingers } from '../src/anatomy/digits.mjs';
import { handShape } from '../src/motion/gesture.mjs';
import { contractionPose } from './contraction.mjs';

export const radians = Math.PI / 180;
export const scopes = { body: 'femur', head: 'mandible', trunk: 'sternum', arm: 'radius', elbow: 'ulna', hand: 'scaphoid', leg: 'femur', foot: 'talus' };
export const controls = {
  trunk: [['lean', 'Forward bend', -20, 40], ['twist', 'Spine twist', -35, 35]],
  head: [['look', 'Head turn', -65, 65], ['nod', 'Head nod', -30, 40], ['jaw', 'Jaw opening', 0, 25]],
  arm: [['reach', 'Shoulder flexion', -40, 120], ['raise', 'Arm abduction', 0, 100]],
  hand: [['wrist', 'Wrist flexion', -45, 50], ['deviation', 'Wrist deviation', -30, 20],
    ['ringCup', 'Ring palm cup', 0, 10], ['littleCup', 'Little palm cup', 0, 15]],
  thumb: [['thumbOppose', 'Opposition', 0, 75], ['thumbSpread', 'Spread', -25, 30],
    ['thumbBase', 'Base flexion', -15, 35], ['thumbMcp', 'Knuckle flexion', -10, 55], ['thumbIp', 'Tip flexion', -15, 70]],
  ...Object.fromEntries(fingers.map(name => [name, [
    [name + 'Spread', 'Spread', -15, 15], [name + 'Mcp', 'Knuckle flexion', -20, 85],
    [name + 'Pip', 'Middle flexion', 0, 100], [name + 'Dip', 'Tip flexion', -5, 65],
  ]])),
  leg: [['hip', 'Hip flexion', -30, 110], ['spread', 'Hip abduction', 0, 45], ['knee', 'Knee flexion', 0, 135], ['ankle', 'Ankle flexion', -40, 25]],
};
export const pairedGroups = ['arm', 'hand', 'thumb', ...fingers, 'leg'];

export function inView(area, scope) {
  return scope === 'body' || scope === area || (scope === 'arm' && area === 'hand') ||
    (scope === 'elbow' && area === 'arm') || (scope === 'leg' && area === 'foot');
}

export function regionParts({ rig, recipe }) {
  const { scope, side } = recipe.workbench;
  if (scope === 'body') return rig.parts;
  return rig.parts.filter(part => inView(part.area, scope) &&
    (scope === 'head' || scope === 'trunk' || part.side === side));
}

export function readPose(input = {}) {
  function angles(values, groups) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('Invalid pose');
    const result = {};
    for (const [id, , min, max] of groups.flatMap(group => controls[group])) {
      const angle = values[id] === undefined ? 0 : values[id];
      if (!Number.isFinite(angle) || angle < min || angle > max) throw new RangeError(`Invalid ${id} angle`);
      result[id] = angle;
    }
    return result;
  }
  const pose = angles(input, ['trunk', 'head']);
  for (const side of ['left', 'right']) pose[side] = angles(input[side] === undefined ? {} : input[side], pairedGroups);
  return pose;
}

export function stride(time) {
  const phase = time * Math.PI * 2 / 1.2;
  const swing = Math.cos(phase), lift = Math.sin(phase);
  function limb(sign) {
    const advance = swing * sign, recovery = Math.max(0, -lift * sign);
    return {
      hip: (6 + 20 * advance + 11 * recovery) * radians, knee: (7 + 7 * lift ** 2 + 34 * recovery ** 2) * radians,
      ankle: (4 * advance - 8 * recovery) * radians, reach: -advance * 18 * radians, raise: 3 * radians,
      bend: (22 - 10 * advance) * radians, turn: 70 * radians,
      wrist: (3 - 4 * advance) * radians, deviation: -3 * recovery * radians, ...handShape(0.19 - 0.04 * advance, 0.15),
    };
  }
  return { lean: 4 * radians, twist: swing * 6 * radians, look: -swing * 6 * radians, left: limb(1), right: limb(-1) };
}

export function handStudy(time, body) {
  const ramp = (start, end) => {
    const phase = Math.max(0, Math.min(1, (time - start) / (end - start)));
    return phase * phase * (3 - 2 * phase);
  };
  const close = ramp(0.45, 2.1) - ramp(4.35, 5.85);
  const release = ramp(2.6, 3.05);
  const point = ramp(3.05, 3.65) - ramp(4.15, 5.15);
  const stretch = body ? body.handM / (0.176 * body.scale) : 1;
  const hand = handShape(0.035 + 0.965 * close, 0.88 * (1 - close), 0, { release, stretch });
  for (const key of ['indexMcp', 'indexPip', 'indexDip']) hand[key] *= 1 - point;
  hand.wrist = (-9 + 23 * close - 17 * point) * radians;
  hand.deviation = (9 - 18 * close + 6 * point) * radians;
  hand.turn = (5 + 32 * close) * radians;
  hand.raise = 4 * radians;
  return hand;
}

export function poseAngle({ recipe, lift, release, contraction }, frame = recipe.workbench.frame) {
  const { manualDeg, take } = recipe.workbench;
  if (contraction) return contraction.focus.angle[frame];
  if (take === 'hands') return 0;
  if (take === 'passive') return release.angle[frame];
  return manualDeg === null ? lift.reaction.angle[frame] : manualDeg * radians;
}

export function referenceAngle(session, frame) {
  return session.recipe.workbench.take === 'passive' ? session.release.angle[0] : session.lift.clip.angle[frame];
}

export function framesAt(session, frame = session.recipe.workbench.frame, reference = false) {
  const { lift, rig, recipe } = session;
  const { side, turnDeg, yawDeg, pose, take } = recipe.workbench;
  if (take === 'stride') return poseRig(rig, reference ? {} : stride(lift.times[frame]));
  if (take === 'hands') return poseRig(rig, reference ? {} : { [side]: handStudy(lift.times[frame], rig.body) });
  if (session.contraction) {
    const pose = contractionPose(session.contraction, frame);
    if (reference) pose[recipe.workbench.loadSide].bend = referenceAngle(session, frame);
    return poseRig(rig, pose);
  }
  const angles = {};
  for (const [group, entries] of Object.entries(controls)) {
    for (const key of pairedGroups.includes(group) ? ['left', 'right'] : [null]) {
      const target = key ? angles[key] ??= {} : angles;
      for (const [id] of entries) target[id] = (key ? pose[key] : pose)[id] * radians;
    }
  }
  const bend = reference ? referenceAngle(session, frame) : poseAngle(session, frame);
  Object.assign(angles[side], { bend, turn: turnDeg * radians, yaw: yawDeg * radians });
  return poseRig(rig, angles);
}
