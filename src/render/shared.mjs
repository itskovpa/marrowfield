import { articulatedFrames } from '../anatomy/articulation.mjs';
import { compose } from '../geometry/frame.mjs';

// Place the rendered anatomy in the same frame as the contact probes.
export function worldFrames(rig, actor) {
  const { fx, fz, origin: [x, y, z] } = actor;
  const frame = [fz, 0, fx, x, 0, 1, 0, y, -fx, 0, fz, z];
  const pose = articulatedFrames(rig, actor.state.model);
  for (const key of Object.keys(pose)) pose[key] = compose(frame, pose[key]);
  return pose;
}
