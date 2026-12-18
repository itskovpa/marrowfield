import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { retargetCmu } from '../src/motion/retarget.mjs';
import { columnDot, transform } from '../src/geometry/frame.mjs';
import { capture } from './captures.mjs';

export async function walkCycle(dimensions) {
  const clip = await capture('02_01').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!clip) return null;
  const body = buildBody(dimensions);
  const map = retargetCmu(buildRig(body), clip);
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
    row.push(Math.asin(chest[4]), Math.asin(head[4]));
    for (const side of ['left', 'right']) {
      const shoulder = transform(frames[side + ':girdle'], body.shoulder);
      const wrist = transform(frames[side + ':hand'], [0, -body.forearmM, 0]);
      row.push(Math.atan2(wrist[2] - shoulder[2], shoulder[1] - wrist[1]));
    }
    samples.push(row);
  }
  const last = samples.pop();
  const loop = samples.map((row, index) => row.map((value, channel) =>
    value - (last[channel] - samples[0][channel]) * index / samples.length));
  // Keep the relative motion but remove the performer's fixed heading and lateral lean.
  for (const channel of [0, 1, 2, 5, 10, 11]) {
    const mean = loop.reduce((sum, row) => sum + row[channel], 0) / loop.length;
    for (const row of loop) row[channel] -= mean;
  }
  return loop.map(row => row.map(value => Math.round(10000 * value) / 10000));
}
