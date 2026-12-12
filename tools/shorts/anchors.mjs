import { framesAt, radians } from '../../examples/pose.mjs';
import { transform } from '../../src/geometry/frame.mjs';
import { measureMuscle } from '../../src/physics/muscle.mjs';
import { anatomyLayers } from '../../src/render/layers.mjs';
import { createStudio, ease, amber, mint, orange, green } from './studio.mjs';

export function anchorStory(session) {
  const { rig, contraction, recipe } = session;
  const { focus } = contraction;
  const [biceps, triceps, brachialis] = focus.muscles;
  if (biceps.insertion.bone !== 'radius' || brachialis.insertion.bone !== 'ulna' ||
      !triceps.path.wrap || focus.angle[100] <= triceps.path.wrap.onset) throw new Error('Review elbow captions');
  const studio = createStudio();
  const render = anatomyLayers(rig, contraction);
  const arm = rig.parts.filter(part => part.area === 'arm' && part.side === focus.side);
  return time => {
    studio.begin();
    const frame = Math.round(time < 3 || time >= 9 ? time * 30 : time < 6 ? 42 + (time - 3) * 24 : 114 + (time - 6) * 52);
    const frames = framesAt(session, frame);
    const elbow = transform(frames[focus.parent], focus.hinge.pivot);
    const angle = focus.angle[frame];
    const first = time < 3, close = time < 6, whole = time >= 9;
    const view = first ? studio.view(elbow, 4200, 18 + 34 * ease(time, 0, 3)) :
      close ? studio.view(elbow, 6500, 93 + 26 * ease(time, 3, 6)) :
      whole ? studio.view([0, 0.884, 0], 455, -42 + 62 * ease(time, 9, 12)) :
        studio.view([0.245, 1.2, 0.077], 3260, 92 - 35 * ease(time, 6, 9));
    const layer = close ? 'muscles' : whole ? 'skin' : 'fascia';
    render((mesh, matrix, color) => {
      const tint = first && (mesh.bone === 'radius' ? orange : mesh.bone === 'ulna' ? green : null);
      view.draw(mesh, matrix, tint || color);
    }, frames, frame, layer, whole ? rig.parts : arm);
    view.paint(close);
    if (first) {
      const site = unit => view.point(transform(frames[`${focus.side}:${unit.insertion.bone}`], unit.insertion.point));
      studio.label('Brachialis', site(brachialis), 80, 1070, mint);
      studio.label('Biceps', site(biceps), 929, 694, amber);
      return studio.finish(time, '07', 'Two flexors', ['Biceps pulls on the radius.', 'Brachialis pulls on the ulna.'], mint);
    }
    if (close) {
      const { path } = triceps;
      measureMuscle(path, angle);
      const contact = angle > path.wrap.onset ? transform(frames[focus.parent], path.wrap.contact(angle, 0.5)) :
        transform(frames[`${focus.side}:ulna`], triceps.insertion.point);
      studio.label('Triceps tendon', view.point(contact), 84, 1060, amber);
      studio.text(`${(angle / radians).toFixed(0)}° bend`, 86, 440, 46, amber);
      return studio.finish(time, '07', 'Around the joint', [angle > path.wrap.onset ? 'The tendon wraps.' : 'The tendon runs straight.',
        `Lever arm: ${(-path.momentArmM * 1000).toFixed(1)} mm`]);
    }
    if (!whole) return studio.finish(time, '07', 'Inside the arm', ['Gold marks movement', 'in the fascia layer.'], mint);
    return studio.finish(time, '07', 'Back to skin', [`${recipe.field.downN} N palm load released.`, 'The same rig lowers the arm.'], mint);
  };
}
