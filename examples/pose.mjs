import { poseRig } from '../src/anatomy/pose.mjs';
import { contractionPose } from './contraction.mjs';

export const radians = Math.PI / 180;
export const scopes = { body: 'femur', head: 'mandible', trunk: 'sternum', arm: 'radius', elbow: 'ulna', hand: 'scaphoid', leg: 'femur', foot: 'talus' };
export const controls = {
  trunk: [['lean', 'Forward bend', -20, 40], ['twist', 'Spine twist', -35, 35]],
  head: [['look', 'Head turn', -65, 65], ['nod', 'Head nod', -30, 40], ['jaw', 'Jaw opening', 0, 25]],
  arm: [['reach', 'Shoulder flexion', -40, 120], ['raise', 'Arm abduction', 0, 100], ['wrist', 'Wrist flexion', -45, 50]],
  leg: [['hip', 'Hip flexion', -30, 110], ['spread', 'Hip abduction', 0, 45], ['knee', 'Knee flexion', 0, 135], ['ankle', 'Ankle flexion', -40, 25]],
};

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
  for (const side of ['left', 'right']) pose[side] = angles(input[side] === undefined ? {} : input[side], ['leg', 'arm']);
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
    };
  }
  return { lean: 4 * radians, twist: swing * 6 * radians, look: -swing * 6 * radians, left: limb(1), right: limb(-1) };
}

export function poseAngle({ recipe, lift, release, contraction }, frame = recipe.workbench.frame) {
  const { manualDeg, take } = recipe.workbench;
  if (take === 'muscle') return contraction.focus.angle[frame];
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
  if (take === 'muscle') {
    const pose = contractionPose(session.contraction, frame);
    if (reference) pose[recipe.workbench.loadSide].bend = referenceAngle(session, frame);
    return poseRig(rig, pose);
  }
  const angles = {};
  for (const [group, entries] of Object.entries(controls)) {
    for (const key of group === 'arm' || group === 'leg' ? ['left', 'right'] : [null]) {
      const target = key ? angles[key] ??= {} : angles;
      for (const [id] of entries) target[id] = (key ? pose[key] : pose)[id] * radians;
    }
  }
  const bend = reference ? referenceAngle(session, frame) : poseAngle(session, frame);
  Object.assign(angles[side], { bend, turn: turnDeg * radians, yaw: yawDeg * radians });
  return poseRig(rig, angles);
}
