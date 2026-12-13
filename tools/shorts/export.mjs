import { buildSkin } from '../../src/anatomy/skin.mjs';
import { buildTissue } from '../../src/anatomy/tissue.mjs';
import { identity } from '../../src/geometry/frame.mjs';
import { framesAt } from '../../examples/pose.mjs';
import { readPerformance } from '../performance-reader.mjs';
import { createStudio, ease, amber, mint } from './studio.mjs';

export function exportStory(session, encoded) {
  const studio = createStudio();
  const skin = buildSkin(session.rig, session.contraction.chains);
  const tissue = buildTissue(session.rig, session.contraction.chains, skin);
  const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
  const { times, pose, props } = readPerformance(bytes);
  if (times.length !== 361 || props.map(mesh => mesh.name).join('/') !== 'Lane/Goal/Ball') throw new Error('Review export captions');
  const size = `${(bytes.length / 1e6).toFixed(2)} MB`;
  return time => {
    const compare = time < 5;
    const frame = Math.min(360, Math.round(compare ? time * 38 : (time - 5) * 55));
    const { character, ball } = pose(frame);
    studio.begin();
    if (compare) {
      const yaw = -28 - 23 * ease(time, 0, 5);
      const view = studio.view([0, 0.86, 0.08], 392, yaw, 0, 4);
      const angle = yaw * Math.PI / 180;
      const shift = sign => [sign * 0.63 * Math.cos(angle), 0, sign * 0.63 * Math.sin(angle)];
      const reference = tissue.deform(framesAt(session, frame), frame);
      view.draw(reference, identity, undefined, shift(-1));
      view.draw(character, identity, undefined, shift(1));
      view.paint();
      studio.text('Simulation', 292, 460, 45, amber, 600, 'center');
      studio.text('GLB replay', 786, 460, 45, mint, 600, 'center');
    } else {
      const orbit = ease(time, 5, 11.6);
      const view = studio.view([0, 0.74, 0.85], 333, -76 + orbit * 37, 0, 16 + orbit * 12);
      view.draw(props[0], identity);
      view.draw(props[1], identity);
      view.draw(props[2], identity, undefined, ball);
      view.draw(character, identity);
      view.paint();
      studio.text(size, 86, 473, 57, mint);
      studio.text('animated-target.glb', 86, 526, 36);
    }
    studio.text('Adapted from Gait2392 & Arm26  /  CC BY 3.0', 86, 1622, 31, mint);
    const caption = time < 2.5 ? ['One kick, two ways.', 'Watch the knee bend.'] : compare ?
      ['Under 1 mm apart.', 'Checked at every keyframe.'] : time < 8 ?
        ['Just the file playing now.', 'No physics solver.'] : ['Player, ball and terrain.', 'One animated 3D file.'];
    return studio.finish(time, '12', compare ? 'Spot the replay.' : 'Take it with you.', caption, compare ? amber : mint);
  };
}
