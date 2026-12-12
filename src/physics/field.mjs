export function inScope(actor, field) {
  const vector = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
  if (!vector(actor.positionM) || !vector(field.centerM) ||
      typeof actor.id !== 'string' || !actor.id || typeof field.actorId !== 'string' || !field.actorId ||
      !Number.isFinite(field.radiusM) || field.radiusM <= 0) {
    throw new RangeError('Expected actor IDs, 3D positions and a positive field radius');
  }
  if (actor.id !== field.actorId) return false;
  const [offsetX, offsetY, offsetZ] = actor.positionM.map((value, axis) => value - field.centerM[axis]);
  return Math.hypot(offsetX, offsetY, offsetZ) <= field.radiusM;
}

export function downwardForce(field, time) {
  return time >= field.startS && time < field.endS ? field.downN : 0;
}
