import { buildRig } from '../src/anatomy/rig.mjs';
import { inView, readPose, scopes } from './pose.mjs';
import { recordLift } from './lift.mjs';
import { readRelease, recordRelease } from './passive.mjs';
import { recordContraction } from './contraction.mjs';
import { readTarget } from './target.mjs';

const usesMuscles = take => ['muscle', 'kick', 'target'].includes(take);

export { poseAngle, radians } from './pose.mjs';

function bounded(value, min, max) {
  if (!Number.isFinite(value) || value < min || value > max) throw new RangeError(`Expected ${min} to ${max}`);
  return value;
}

export function readSession(input) {
  const { version, body, actor, field, workbench = {} } = input;
  for (const section of [body, actor, field, workbench]) {
    if (!section || typeof section !== 'object' || Array.isArray(section)) throw new Error('Invalid recipe');
  }
  const recipe = {
    version,
    body: { heightM: body.heightM, shoulderWidthM: body.shoulderWidthM, forearmM: body.forearmM, humerus: body.humerus,
      upperArmM: body.upperArmM, handM: body.handM, kneeHeightM: body.kneeHeightM, footM: body.footM },
    actor: { id: actor.id, positionM: actor.positionM },
    field: { actorId: field.actorId, centerM: field.centerM, radiusM: field.radiusM,
      startS: field.startS, endS: field.endS, downN: field.downN },
  };
  const lift = recordLift(recipe, 240, usesMuscles(workbench.take));
  if (lift.body.humerus) recipe.body.humerus = lift.body.humerus;
  const { upperArmM, handM, kneeHeightM, footM } = lift.body;
  Object.assign(recipe.body, { upperArmM, handM, kneeHeightM, footM });
  const { side = 'left', scope = input.workbench ? 'arm' : 'body', selected = scopes[scope], frame = 180,
    manualDeg = null, turnDeg = 18, yawDeg = 0, offsets = {}, widths = {}, take = 'lift' } = workbench;
  if (typeof scope !== 'string' || !Object.hasOwn(scopes, scope) || !(usesMuscles(take) || ['lift', 'stride', 'hands', 'passive'].includes(take))) throw new Error('Invalid view');
  const { drive = 1, layer = 'skin', loadSide = side } = workbench;
  bounded(drive, 0, 1);
  if (!['left', 'right'].includes(loadSide) || !['bones', 'ligaments', 'muscles', 'fascia', 'skin', 'cached', 'base'].includes(layer)) {
    throw new Error('Invalid muscle settings');
  }
  const { skin = !input.workbench } = workbench;
  if (typeof skin !== 'boolean') throw new Error('Invalid skin setting');
  const pose = readPose(workbench.pose);
  if (!['left', 'right'].includes(side) || !Number.isInteger(frame)) throw new Error('Invalid editor settings');
  for (const map of [widths, offsets]) {
    if (!map || Array.isArray(map) || typeof map !== 'object') throw new Error('Invalid bone settings');
  }
  bounded(frame, 0, lift.times.length - 1);
  if (manualDeg !== null) bounded(manualDeg, 0, 145);
  bounded(turnDeg, 0, 125);
  bounded(yawDeg, -8, 8);
  const rig = buildRig(lift.body, widths);
  const parts = new Map(rig.templates.map(part => [part.id, part]));
  for (const id of [selected, ...Object.keys(widths)]) {
    if (!parts.has(id)) throw new Error('Unknown bone');
  }
  if (!inView(parts.get(selected).area, scope)) throw new Error('Selection outside view');
  for (const [key, values] of Object.entries(offsets)) {
    const [id, point] = key.split(':');
    if (!parts.get(id)?.landmarks.some((_, index) => `${id}:${index}` === key) || !point ||
        !Array.isArray(values) || values.length !== 3) throw new Error('Invalid attachment');
    for (const value of values) bounded(value, -8, 8);
  }
  recipe.workbench = { side, selected, frame, manualDeg, turnDeg, yawDeg, offsets, widths, scope, pose, take, skin,
    release: readRelease(workbench.release), drive, layer, loadSide, target: readTarget(workbench.target) };
  const session = { recipe, arm: rig.arm, rig, lift };
  refreshMotion(session);
  return session;
}

export function refreshMotion(session) {
  const { take, release, yawDeg } = session.recipe.workbench;
  const active = usesMuscles(take);
  if (session.lift.referenceOnly !== active) session.lift = recordLift(session.recipe, 240, active);
  session.release = take === 'passive' ? recordRelease(session.rig, release, yawDeg, session.lift.times.length) : null;
  session.contraction = active ? recordContraction(session) : null;
}

export { refreshMotion as refreshRelease };

export function attachment(part, index, offsets) {
  const delta = offsets[`${part.bone ?? part.id}:${index}`];
  return part.landmarks[index].point.map((value, axis) => value + (delta?.[axis] ?? 0) / 1000);
}
