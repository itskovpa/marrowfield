import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { readSession } from '../examples/arm.mjs';
import { framesAt } from '../examples/pose.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { buildTissue } from '../src/anatomy/tissue.mjs';
import { bakePerformance, encodePerformance } from '../src/io/performance.mjs';
import { laneMeshes } from '../src/render/lane.mjs';
import { checkPerformance } from './performance-check.mjs';

const models = 'https://github.com/opensim-org/opensim-models/blob/d9b05d470b1a481c222372c85b75772faf8f7792/Models/';
const credits = [
  'Procedural shaft profiles informed by BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.',
  'https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html https://creativecommons.org/licenses/by/4.0/',
  'Elbow strength and timing adapted to three groups from Arm26 by the OpenSim Development Team (J. Reinbolt, A. Seth, A. Habib, S. Hamner), after Kate Holzbaur.',
  `${models}Arm26/arm26.osim`,
  'Leg strength, length ratios and timing adapted for new routes from Gait2392 by D.G. Thelen, A. Seth, F.C. Anderson, S.L. Delp, J.P. Loan, M.G. Hoy, F.E. Zajac, E.L. Topp and J.M. Rosen.',
  `${models}Gait2392_Simbody/gait2392_thelen2003muscle.osim`,
  'Arm26 and Gait2392: CC BY 3.0 https://creativecommons.org/licenses/by/3.0/',
].join(' ');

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
if (paths.length > 1 || options.length > 1 || options.some(arg => !['--target', '--kick', '--stride'].includes(arg))) {
  throw new Error('Usage: node tools/animate.mjs [recipe.json] [--target | --kick | --stride] [--check]');
}
const input = JSON.parse((await readFile(paths[0] ?? new URL('../examples/muscle.json', import.meta.url), 'utf8')).replace(/^\uFEFF/, ''));
if (options.length) input.workbench = { ...input.workbench, take: options[0].slice(2) };
const session = readSession(input);
const { rig, contraction, lift, recipe } = session;
const { take } = recipe.workbench;
const skin = buildSkin(rig);
const tissue = contraction && buildTissue(rig, contraction.chains, skin);
const sample = frame => tissue ? tissue.deform(framesAt(session, frame), frame) : skin.deform(framesAt(session, frame));
const performance = bakePerformance(skin, lift.times, sample);
const props = contraction?.shot ? laneProps(contraction.shot) : [];
const bytes = encodePerformance(take, performance, props, credits);
const { shapes, residualM } = performance.corrections;
console.log(`${performance.joints.length} unique bands, ${shapes.length} shape corrections, peak local residual ${(1000 * residualM).toFixed(3)} mm`);
if (args.includes('--check')) checkPerformance(bytes, lift.times, sample, contraction?.shot);
const output = new URL('../out/', import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL(`animated-${take}.glb`, output), bytes);
console.log(`out/animated-${take}.glb: ${bytes.length} bytes, ${lift.times.length} poses, ${props.length} props`);
