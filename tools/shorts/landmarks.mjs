import { framesAt, radians } from '../../examples/pose.mjs';
import { transform, identity } from '../../src/geometry/frame.mjs';
import { downwardForce, inScope } from '../../src/physics/field.mjs';
import { anatomyLayers } from '../../src/render/layers.mjs';
import { createStudio, ease, amber, mint, bone, green } from './studio.mjs';

export function landmarkStory(original, fitted) {
  const { rig, contraction, recipe } = fitted;
  const { focus } = contraction;
  const models = [original, fitted].map(({ rig, arm }, index) => {
    const part = arm.parts.find(bone => bone.id === 'humerus');
    const [head, , medial, lateral] = part.landmarks.map(site => site.point);
    const shift = [(index ? 0.08 : -0.115) - head[0], 0.155 - head[1], -head[2]];
    const markers = [head, medial, lateral].map(point => point.map((value, axis) => value + shift[axis]));
    return { part, shift, markers, length: Math.round(rig.body.upperArmM * 1000) };
  });
  if (models[0].length !== 321 || models[1].length !== 277 || rig.body.humerus.rollDeg !== 18.6 ||
      !inScope(recipe.actor, recipe.field) || recipe.field.downN !== 32 || Math.round(focus.angle[180] / radians) !== 94) {
    throw new Error('Review fit captions');
  }
  const studio = createStudio();
  const render = anatomyLayers(rig, contraction);
  const arm = rig.parts.filter(part => part.side === focus.side && part.area === 'arm');
  return time => {
    studio.begin();
    studio.text('Fit: H. B. Henninger v1.11   /   CC BY 4.0', 86, 1622, 31, mint);
    studio.text('doi.org/10.5281/zenodo.19077748', 86, 1663, 30, '#afc9c6', 500);
    if (time < 4) {
      const view = studio.view([0.015, 0, 0], 2250, -18 + 36 * ease(time, 0, 4));
      for (const [index, model] of models.entries()) view.draw(model.part, identity, index ? green : bone, model.shift);
      view.paint();
      const { context } = studio;
      for (const [index, model] of models.entries()) {
        const [head, medial, lateral] = model.markers.map(view.point);
        const center = head[0] + 70;
        studio.text(index ? 'Fitted' : 'Original', center, 416, 46, index ? mint : amber, 600, 'center');
        context.lineWidth = 5;
        context.strokeStyle = '#102623';
        context.beginPath();
        context.moveTo(...medial);
        context.lineTo(...lateral);
        context.stroke();
        for (const point of [head, medial, lateral]) {
          context.beginPath();
          context.arc(...point, 12, 0, 2 * Math.PI);
          context.fillStyle = index ? mint : amber;
          context.fill();
          context.stroke();
        }
        studio.text(`${model.length} mm`, center, 1320, 48, index ? mint : amber, 600, 'center');
      }
      return studio.finish(time, '14', 'Upper arm fit', time < 2 ? ['120 upper arm bones.', 'Fit two ratios and one angle.'] :
        ['Same scale. New shape.', 'Shoulder to elbow in mm.'], mint);
    }
    const frame = Math.min(360, Math.round((time - 4) * 45));
    const pose = framesAt(fitted, frame);
    const elbow = transform(pose[focus.parent], focus.hinge.pivot);
    const whole = time >= 9;
    const view = whole ? studio.view([0, 0.885, 0], 455, -42 + 64 * ease(time, 9, 12)) :
      time < 6.5 ? studio.view(elbow, 5450, -83 + 20 * ease(time, 4, 6.5)) :
        studio.view([0.245, 1.268, 0.09], 2180, 78 - 38 * ease(time, 6.5, 9));
    const layer = whole ? 'skin' : time < 6.5 ? 'ligaments' : time < 8 ? 'muscles' : 'fascia';
    render((mesh, matrix, color) => view.draw(mesh, matrix, color), pose, frame, layer, whole ? rig.parts : arm);
    view.paint();
    if (time < 6.5) {
      const origin = transform(pose[focus.parent], focus.fibers[0].origin.point);
      studio.label('Anchor', view.point(origin), 88, 650, amber);
      return studio.finish(time, '14', 'Reattach', ['The bone changed shape.', 'Refit the ligament anchors.']);
    }
    if (!whole) {
      const load = downwardForce(recipe.field, fitted.lift.times[frame]);
      return studio.finish(time, '14', load ? 'Under load' : 'Release', [load ? `${load} N at the palm.` : 'Palm load removed.',
        layer === 'muscles' ? `${Math.round(focus.muscles[0].force[frame])} N in the biceps.` : 'Fascia moves with the arm.'], mint);
    }
    return studio.finish(time, '14', 'Back to skin', ['Same lift, new proportions.', 'A simulation, not a scan.'], mint);
  };
}
