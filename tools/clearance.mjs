import { readFile } from 'node:fs/promises';
import { readSession, poseAngle, radians } from '../examples/arm.mjs';
import { poseArm } from '../src/anatomy/arm.mjs';
import { inspectSurface, surfacesCross } from '../src/geometry/crossings.mjs';

const path = process.argv[2] ?? new URL('../examples/lift.json', import.meta.url);
const session = readSession(JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')));
const { side, turnDeg, yawDeg } = session.recipe.workbench;
const { arm } = session;
const poses = [[poseAngle(session) / radians, turnDeg], [0, 0], [102, 0], [0, 125], [145, 125]];
for (const [bend, turn] of poses) {
  const frames = poseArm(arm, side, bend * radians, turn * radians, yawDeg * radians);
  const surfaces = arm.parts.map(part => inspectSurface(part, frames[part.frame]));
  const crossings = [];
  for (let first = 0; first < surfaces.length; first++) {
    for (let second = first + 1; second < surfaces.length; second++) {
      if (surfacesCross(surfaces[first], surfaces[second])) {
        crossings.push(`${arm.parts[first].id}/${arm.parts[second].id}`);
      }
    }
  }
  console.log(`${side}, bend ${bend.toFixed(2)}°, turn ${turn}°: ${crossings.length} crossing pairs`, crossings.join(', '));
}
