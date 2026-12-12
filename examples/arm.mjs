import { buildArm } from '../src/anatomy/arm.mjs';
import { recordLift } from './lift.mjs';

export const radians = Math.PI / 180;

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
    body: { heightM: body.heightM, shoulderWidthM: body.shoulderWidthM, forearmM: body.forearmM,
      upperArmM: body.upperArmM, handM: body.handM },
    actor: { id: actor.id, positionM: actor.positionM },
    field: { actorId: field.actorId, centerM: field.centerM, radiusM: field.radiusM,
      startS: field.startS, endS: field.endS, downN: field.downN },
  };
  const lift = recordLift(recipe);
  const { upperArmM, handM } = lift.body;
  Object.assign(recipe.body, { upperArmM, handM });
  const { side = 'left', selected = 'radius', frame = 180, manualDeg = null, turnDeg = 18,
    yawDeg = 0, offsets = {}, widths = {} } = workbench;
  if (!['left', 'right'].includes(side) || !Number.isInteger(frame)) throw new Error('Invalid editor settings');
  for (const map of [widths, offsets]) {
    if (!map || Array.isArray(map) || typeof map !== 'object') throw new Error('Invalid bone settings');
  }
  bounded(frame, 0, lift.times.length - 1);
  if (manualDeg !== null) bounded(manualDeg, 0, 145);
  bounded(turnDeg, 0, 125);
  bounded(yawDeg, -8, 8);
  const arm = buildArm(lift.body, widths);
  const parts = new Map(arm.parts.map(part => [part.id, part]));
  for (const id of [selected, ...Object.keys(widths)]) {
    if (!parts.has(id)) throw new Error('Unknown bone');
  }
  for (const [key, values] of Object.entries(offsets)) {
    const [id, point] = key.split(':');
    if (!parts.get(id)?.landmarks.some((_, index) => `${id}:${index}` === key) || !point ||
        !Array.isArray(values) || values.length !== 3) throw new Error('Invalid attachment');
    for (const value of values) bounded(value, -8, 8);
  }
  recipe.workbench = { side, selected, frame, manualDeg, turnDeg, yawDeg, offsets, widths };
  return { recipe, arm, lift };
}

export function attachment(part, index, offsets) {
  const delta = offsets[`${part.id}:${index}`];
  return part.landmarks[index].point.map((value, axis) => value + (delta?.[axis] ?? 0) / 1000);
}

export function poseAngle({ recipe, lift }) {
  const { frame, manualDeg } = recipe.workbench;
  return manualDeg === null ? lift.reaction.angle[frame] : manualDeg * radians;
}
