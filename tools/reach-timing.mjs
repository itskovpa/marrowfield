import { capture } from './captures.mjs';
import { retargetCmu } from '../src/motion/retarget.mjs';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';

export async function reachTiming(dimensions) {
  const clip = await capture('15_06').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!clip) return null;
  const pose = retargetCmu(buildRig(buildBody(dimensions)), clip);
  const channels = ['chest', 'head', 'right:humerus', 'right:ulna'];
  function trace(first) {
    const samples = Array.from({ length: 9 }, (_, index) => {
      const frames = pose(clip.pose(first + 14 * index));
      return channels.map(key => Math.atan2(frames[key][9], frames[key][5]));
    });
    return channels.map((_, column) => {
      const start = samples[0][column], excursion = samples.at(-1)[column] - start;
      if (Math.abs(excursion) < 0.1) throw new Error('Insufficient signal for reach timing');
      return samples.map(row => (row[column] - start) / excursion);
    });
  }
  const first = trace(88), second = trace(925);
  return first.map((row, channel) => row.map((value, index) =>
    Math.round(1000 * (value + second[channel][index]) / 2) / 1000));
}
