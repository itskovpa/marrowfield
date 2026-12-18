import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { retargetCmu } from '../src/motion/retarget.mjs';
import { columnDot } from '../src/geometry/frame.mjs';
import { capture } from './captures.mjs';

export async function walkCycle(dimensions) {
  const clip = await capture('02_01').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!clip) return null;
  const map = retargetCmu(buildRig(buildBody(dimensions)), clip);
  const pitch = frame => Math.atan2(frame[9], frame[5]);
  const yaw = frame => Math.atan2(frame[2], frame[10]);
  const samples = [];
  for (let tick = 196; tick <= 326; tick += 5) {
    const frames = map(clip.pose(tick));
    const { pelvis, chest, head } = frames;
    const row = [yaw(pelvis), Math.asin(pelvis[4]), yaw(chest), pitch(chest), pitch(head), yaw(head)];
    for (const side of ['left', 'right']) {
      const arm = frames[side + ':humerus'], forearm = frames[side + ':ulna'];
      row.push(pitch(chest) - pitch(arm), Math.acos(Math.min(1, columnDot(arm, 1, forearm, 1))));
    }
    samples.push(row);
  }
  const last = samples.pop();
  return samples.map((row, index) => row.map((value, channel) =>
    Math.round(10000 * (value - (last[channel] - samples[0][channel]) * index / samples.length)) / 10000));
}
