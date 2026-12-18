import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { posture } from '../src/anatomy/posture.mjs';
import { retargetCmu } from '../src/motion/retarget.mjs';
import { capture } from './captures.mjs';

// All source trials are 120 Hz. Keep transitions, trim long holds.
const selections = [
  ['front', '140_01', 120, 575], ['side', '140_03', 75, 750],
  ['back', '140_08', 65, 675], ['lie', '113_08', 75, 530], ['sitUp', '113_08', 1210, 1665],
];

export async function floorClips(dimensions, download = false) {
  const rig = buildRig(buildBody(dimensions)), result = {};
  let id, clip;
  for (const [name, trial, start, end] of selections) {
    if (trial !== id) {
      id = trial;
      clip = await capture(id, download).catch(error => {
        if (download || error.code !== 'ENOENT') throw error;
      });
    }
    if (!clip) continue;
    const map = retargetCmu(rig, clip), rows = [];
    for (let frame = start; frame <= end; frame += 5) {
      const row = posture(rig.body, map(clip.pose(frame)), 0.12);
      rows.push(row.map(value => Math.round(value * 10000) / 10000));
    }
    result[name] = { hz: 24, rows };
  }
  return result;
}
