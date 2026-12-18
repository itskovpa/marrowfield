import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { retargetCmu } from '../src/motion/retarget.mjs';
import { capture } from './captures.mjs';

const rig = buildRig(buildBody(JSON.parse(await readFile('examples/lift.json')).body));
// Frame ranges are zero-based. Yaw aligns the sagittal projection with
// each performer's heading. Ground and platform heights are uncorrected.
for (const [id, hz, start, end, yaw] of [
  ['02_04', 120, 15, 265, 0],
  ['49_02', 120, 1008, 1076, -.17],
  ['87_04', 60, 94, 181, 1.58],
  ['88_02', 60, 680, 820, Math.PI],
]) {
  const clip = await capture(id, process.argv.includes('--download'));
  const map = retargetCmu(rig, clip);
  const pitch = frame => Math.round(Math.atan2(Math.sin(yaw) * frame[1] + Math.cos(yaw) * frame[9],
    frame[5]) * 180 / Math.PI);
  console.log(id, hz, 'Hz. Frame, seconds, left and right toe and hand heights (m), pelvis, chest, head, left thigh, shin and arm pitch (degrees)');
  for (let i = start; i <= end; i += hz / 20) {
    const source = clip.pose(i), frames = map(source);
    const heights = ['ltoes', 'rtoes', 'lhand', 'rhand'].map(key => source[key].end[1].toFixed(3));
    const angles = ['pelvis', 'chest', 'head', 'left:thigh', 'left:shin', 'left:humerus'].map(key => pitch(frames[key]));
    console.log(i, ((i - start) / hz).toFixed(2), ...heights, ...angles);
  }
}
