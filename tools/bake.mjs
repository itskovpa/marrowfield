import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { recordLift } from '../examples/lift.mjs';
import { buildSkeleton } from '../src/anatomy/skeleton.mjs';
import { encodeGlb } from '../src/io/glb.mjs';

const path = process.argv[2] ?? new URL('../examples/lift.json', import.meta.url);
const output = new URL('../out/', import.meta.url);
const recipe = JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));
const { body, times, clip, reaction, steps } = recordLift(recipe);
const meshes = buildSkeleton(body);
const joint = { part: 'Elbow.L', axis: [-1, 0, 0] };
const bytes = encodeGlb(meshes, times, [
  { ...joint, name: 'Lift · interaction', track: reaction },
  { ...joint, name: 'Lift · reference', track: clip },
]);
await mkdir(output, { recursive: true });
await writeFile(new URL('lift.glb', output), bytes);
const template = await readFile(new URL('./study.html', import.meta.url), 'utf8');
const study = template.replace('LIFT_BINARY', bytes.toString('base64'));
await writeFile(new URL('lift.html', output), study);
const difference = reaction.angle.reduce((peak, angle, frame) =>
  Math.max(peak, Math.abs(clip.angle[frame] - angle)), 0);
console.log(`out/lift.glb: ${bytes.length} bytes, ${times.length} samples per take`);
console.log(`${steps} dynamic steps, peak deviation ${(difference * 180 / Math.PI).toFixed(2)}°`);
