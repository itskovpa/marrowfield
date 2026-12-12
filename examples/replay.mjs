import { readFile, writeFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { poseRig } from '../src/anatomy/pose.mjs';
import { createReplay } from '../src/motion/replay.mjs';
import { deformationPlayer } from '../src/motion/deformation.mjs';
import { Surface } from '../src/geometry/surface.mjs';
import { encodeGlb } from '../src/io/glb.mjs';

const root = new URL('../out/', import.meta.url);
const action = JSON.parse(await readFile(new URL('target-action.json', root), 'utf8'));
const bytes = await readFile(new URL('target-action.f32', root));
const samples = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
const replay = createReplay({ ...action, samples });
const details = JSON.parse(await readFile(new URL('target-skin.json', root), 'utf8'));
details.values = Int8Array.from(await readFile(new URL('target-skin.i8', root)));
const time = replay.events.find(event => event.name === 'contact').time;
const meshes = [1.50, 1.76, 2.03].map((heightM, index) => {
  const scale = heightM / 1.76;
  const rig = buildRig(buildBody({ heightM, forearmM: 0.265 * scale, shoulderWidthM: 0.38 * scale }));
  const skin = buildSkin(rig);
  const pose = poseRig(rig, replay.sample(time));
  const offsets = index === 1 ? deformationPlayer(skin.source, details)(time) : undefined;
  const mesh = Surface.updateNormals(skin.deform(pose, offsets));
  return { ...mesh, name: `Player ${index + 1}`, translation: [(index - 1) * 0.82, 0, 0] };
});
await writeFile(new URL('lineup.glb', root), encodeGlb(meshes));
console.log(`out/lineup.glb: ${meshes.length} proportions at ${time.toFixed(3)} s, center uses the skin cache, no solver`);
