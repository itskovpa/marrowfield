import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { readSession } from '../examples/arm.mjs';
import { controls, framesAt, radians, stride } from '../examples/pose.mjs';
import { poseRig } from '../src/anatomy/pose.mjs';
import { crossingPairs } from '../src/geometry/crossings.mjs';
import { encodePose } from '../src/io/glb.mjs';
import { modelCredits } from './credits.mjs';

const args = process.argv.slice(2);
const path = args.find(arg => arg !== '--sweep') ?? new URL('../examples/lift.json', import.meta.url);
const session = readSession(JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')));
const { rig } = session;
const frames = framesAt(session);
const counts = { head: 29, trunk: 57, arm: 6, hand: 54, leg: 8, foot: 52 };
for (const [area, count] of Object.entries(counts)) {
  if (rig.parts.filter(part => part.area === area).length !== count) throw new Error(`Unexpected ${area} count`);
}
if (rig.parts.length !== 206 || new Set(rig.parts.map(part => part.id)).size !== 206) throw new Error('Invalid bone inventory');
for (const part of rig.templates) {
  if (!part.positions.every(Number.isFinite) || !part.normals.every(Number.isFinite) ||
      !part.indices.length || !part.indices.every(index => index * 3 < part.positions.length) ||
      !part.landmarks.length || !part.landmarks.every(marker => marker.point.every(Number.isFinite))) {
    throw new Error(`Invalid geometry: ${part.id}`);
  }
}
const meshBytes = rig.templates.reduce((sum, part) => sum + part.positions.byteLength + part.normals.byteLength + part.indices.byteLength, 0);
console.log(`${rig.parts.length} bones, ${rig.templates.length} shared meshes, ${meshBytes} geometry bytes`);

function inspect(label, pose) {
  for (const part of rig.parts) {
    if (!pose[part.frame]?.every(Number.isFinite)) throw new Error(`Invalid frame: ${part.frame}`);
  }
  const pairs = crossingPairs(rig.parts, pose);
  if (pairs.length) {
    console.error(`${label}: ${pairs.length} crossing pairs`, pairs.map(pair => pair.join('/')).join(', '));
    process.exitCode = 1;
  }
  return pairs.length;
}

if (!inspect('Selected pose', frames)) console.log('Selected pose: no crossings detected');
if (args.includes('--sweep')) {
  if (!inspect('Rest', poseRig(rig))) console.log('Rest: no crossings detected');
  let failures = 0;
  for (let frame = 0; frame < 72; frame++) {
    if (inspect(`Stride ${frame}`, poseRig(rig, stride(session.lift.times[frame])))) failures++;
  }
  console.log(`Stride: ${failures}/72 frames with crossings`);
  for (const [id, label, min, max] of [...controls.arm, ...controls.leg]) {
    if (!['raise', 'reach', 'knee'].includes(id)) continue;
    let crossings = 0, samples = 0;
    for (let degrees = min; degrees <= max; degrees += 5) {
      const limb = { [id]: degrees * radians };
      if (inspect(`${label} ${degrees}°`, poseRig(rig, { left: limb, right: limb }))) crossings++;
      samples++;
    }
    console.log(`${label}: ${crossings}/${samples} bilateral poses with crossings`);
  }
}
const output = new URL('../out/', import.meta.url);
const bytes = encodePose(rig, frames, modelCredits(rig.body, !!session.contraction));
const file = rig.body.humerus ? 'body-landmarks.glb' : 'body.glb';
await mkdir(output, { recursive: true });
await writeFile(new URL(file, output), bytes);
console.log(`out/${file}: ${bytes.length} bytes, static pose`);
