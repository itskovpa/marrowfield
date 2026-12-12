import { legChains } from '../../examples/contraction.mjs';
import { framesAt, radians } from '../../examples/pose.mjs';
import { anatomyLayers } from '../../src/render/layers.mjs';
import { transform } from '../../src/geometry/frame.mjs';
import { createStudio, ease, amber, mint, coral } from './studio.mjs';

export function kickStory(session) {
  const { rig, contraction } = session;
  const leg = legChains(contraction.chains, 'left');
  const rectus = leg[1].muscles.find(unit => unit.source === 'rect_fem');
  if (leg.flatMap(chain => chain.muscles).length !== 15 || rectus.path.arms.length !== 2 ||
      Math.max(...leg[1].angle) < 30 * radians) throw new Error('Review supported kick captions');
  const render = anatomyLayers(rig, contraction), studio = createStudio();
  const parts = rig.parts.filter(part => part.side === 'left' && ['leg', 'foot', 'hip'].includes(part.bone === 'hip' ? part.bone : part.area));
  return time => {
    studio.begin();
    const frame = Math.round(time < 9 ? time * 30 : 72 + (time - 9) * 55);
    const frames = framesAt(session, frame);
    const layer = time < 1 ? 'bones' : time < 3 ? 'ligaments' : time < 6 ? 'muscles' : time < 9 ? 'fascia' : 'skin';
    const view = time < 3 ? studio.view([0.1, 0.53, 0.045], 820, -14 - 59 * ease(time, 0, 3)) :
      time < 6 ? studio.view([0.1, 0.64, 0.12], 1050, -73 + 50 * ease(time, 3, 6)) :
        time < 9 ? studio.view([0.1, 0.49, 0.17], 800, -23 - 53 * ease(time, 6, 9)) :
          studio.view([0, 0.88, 0.09], 458, -76 + 60 * ease(time, 9, 12));
    render((mesh, matrix, color) => view.draw(mesh, matrix, color), frames, frame, layer, time < 9 ? parts : rig.parts);
    view.paint();
    if (time < 3) return studio.finish(time, '09', 'Inside a kick', ['The hip, knee and ankle', 'move together.'], amber);
    if (time < 6) {
      const { start, end } = rectus.path.belly;
      const first = transform(frames[start.frame], start.point), second = transform(frames[end.frame], end.point);
      studio.label('Rectus femoris', view.point(first.map((value, axis) => (value + second[axis]) / 2)), 88, 705, amber);
      return studio.finish(time, '09', 'One pull, two joints', [`${rectus.force[frame].toFixed(0)} N of tension helps flex`, 'the hip and extend the knee.'], coral);
    }
    if (time < 9) return studio.finish(time, '09', 'Fascia moves', ['Gold shows displacement.', `Knee bend: ${(leg[1].angle[frame] / radians).toFixed(1)}°`], mint);
    studio.text('Adapted from Gait2392 & Arm26  /  CC BY 3.0', 86, 1622, 31, mint);
    return studio.finish(time, '09', 'Replay with skin', ['15 muscle units per leg.', 'The pelvis stays supported.'], mint);
  };
}
