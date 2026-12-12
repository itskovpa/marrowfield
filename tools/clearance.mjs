import { readFile } from 'node:fs/promises';
import { readSession, poseAngle, radians } from '../examples/arm.mjs';
import { poseArm, shaftIds } from '../src/anatomy/arm.mjs';
import { crossingPairs } from '../src/geometry/crossings.mjs';

const args = process.argv.slice(2);
const path = args.find(arg => arg !== '--sweep') ?? new URL('../examples/lift.json', import.meta.url);
const session = readSession(JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')));
const { side, turnDeg, yawDeg } = session.recipe.workbench;
const { arm } = session;
const poses = [[poseAngle(session) / radians, turnDeg], [0, 0], [102, 0], [0, 125], [145, 125]];
for (const [bend, turn] of poses) {
  const frames = poseArm(arm, side, bend * radians, turn * radians, yawDeg * radians);
  const crossings = crossingPairs(arm.parts, frames);
  console.log(`${side}, bend ${bend.toFixed(2)}°, turn ${turn}°: ${crossings.length} crossing pairs`,
    crossings.map(pair => pair.join('/')).join(', '));
  if (crossings.length) process.exitCode = 1;
}

if (args.includes('--sweep')) {
  const bones = arm.parts.filter(part => shaftIds.includes(part.id));
  for (const activeSide of ['left', 'right']) {
    let tested = 0, failed = 0;
    const firstHit = new Map();
    for (let bend = 0; bend <= 145; bend += 5) {
      for (let turn = 0; turn <= 125; turn += 5) {
        const frames = poseArm(arm, activeSide, bend * radians, turn * radians, yawDeg * radians);
        const pairs = crossingPairs(bones, frames);
        tested++;
        if (pairs.length) failed++;
        for (const pair of pairs) {
          const label = pair.join('/');
          if (!firstHit.has(label)) firstHit.set(label, `bend ${bend}°, turn ${turn}°`);
        }
      }
    }
    console.log(`${activeSide} elbow, yaw ${yawDeg}°: ${failed}/${tested} poses with crossings`);
    for (const [label, pose] of firstHit) console.log(`  ${label} first detected at ${pose}`);
    if (failed) process.exitCode = 1;
  }
}
