import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { readSession } from '../examples/arm.mjs';
import { framesAt } from '../examples/pose.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { buildTissue } from '../src/anatomy/tissue.mjs';
import { bakePerformance, encodePerformance } from '../src/io/performance.mjs';
import { laneMeshes } from '../src/render/lane.mjs';
import { checkPerformance } from './performance-check.mjs';
import { modelCredits } from './credits.mjs';

function laneProps(shot) {
  const { ground, markers, ball } = laneMeshes(shot);
  const translations = new Float32Array(shot.forward.length * 3);
  for (let frame = 0; frame < shot.forward.length; frame++) {
    translations.set([shot.across, shot.up[frame], shot.forward[frame]], frame * 3);
  }
  const colors = new Uint8ClampedArray(markers.positions.length);
  for (let offset = 0; offset < colors.length; offset += 3) colors.set([120, 221, 175], offset);
  return [{ ...ground, name: 'Lane' }, { ...markers, name: 'Goal', colors }, { ...ball, name: 'Ball', translations }];
}

const args = process.argv.slice(2);
const options = args.filter(arg => arg.startsWith('--') && arg !== '--check');
const paths = args.filter(arg => !arg.startsWith('--'));
if (paths.length > 1 || options.length > 1 || options.some(arg => !['--target', '--kick', '--stride', '--hands'].includes(arg))) {
  throw new Error('Usage: node tools/animate.mjs [recipe.json] [--target | --kick | --stride | --hands] [--check]');
}
const input = JSON.parse((await readFile(paths[0] ?? new URL('../examples/muscle.json', import.meta.url), 'utf8')).replace(/^\uFEFF/, ''));
if (options.length) input.workbench = { ...input.workbench, take: options[0].slice(2) };
const session = readSession(input);
const { rig, contraction, lift, recipe } = session;
const { take } = recipe.workbench;
const skin = buildSkin(rig, contraction?.chains);
const tissue = contraction && buildTissue(rig, contraction.chains, skin);
const sample = frame => tissue ? tissue.deform(framesAt(session, frame), frame) : skin.deform(framesAt(session, frame));
const performance = bakePerformance(skin, lift.times, sample);
const props = contraction?.shot ? laneProps(contraction.shot) : [];
const bytes = encodePerformance(take, performance, props, modelCredits(rig.body));
const { shapes, residualM } = performance.corrections;
console.log(`${performance.joints.length} unique bands, ${shapes.length} shape corrections, peak local residual ${(1000 * residualM).toFixed(3)} mm`);
if (args.includes('--check')) checkPerformance(bytes, lift.times, sample, contraction?.shot);
const output = new URL('../out/', import.meta.url);
await mkdir(output, { recursive: true });
const file = `animated-${take}${rig.body.humerus ? '-landmarks' : ''}.glb`;
await writeFile(new URL(file, output), bytes);
console.log(`out/${file}: ${bytes.length} bytes, ${lift.times.length} poses, ${props.length} props`);
