import { inspectSurface, surfacesCross } from '../../src/geometry/crossings.mjs';
import { surfaceGap } from '../../src/geometry/proximity.mjs';
import { trialFrames } from '../registration.mjs';
import { createStudio, ease, amber, coral, mint, bone, orange } from './studio.mjs';

export function gapStory(arm) {
  const studio = createStudio();
  arm.origin = [0, 0, 0];
  const upper = arm.parts.find(part => part.id === 'humerus');
  const lower = arm.parts.find(part => part.id === 'radius');
  const fixed = inspectSurface(upper, trialFrames(arm, 'left', 0, 0).humerus);
  function measure(degrees) {
    const pose = trialFrames(arm, 'left', 0, 0, degrees * Math.PI / 180);
    const radial = inspectSurface(lower, pose.radius);
    const gap = surfaceGap(fixed, radial);
    return { pose, gap, crossing: surfacesCross(fixed, radial) };
  }
  if (Math.abs(measure(0).gap.distance - 0.003) > 1e-6 || measure(10).crossing || !measure(13).crossing) {
    throw new Error('Review clearance captions');
  }
  return time => {
    const degrees = 13 * (ease(time, 2.4, 7.4) - ease(time, 8.6, 11));
    const { pose, gap, crossing } = measure(degrees);
    const accent = crossing ? coral : degrees > 6 ? amber : mint;
    const close = ease(time, 0.3, 3.4) - ease(time, 9.4, 11.9);
    studio.begin();
    const view = studio.view([0.009 + 0.008 * close, -0.013, 0], 7800 + 14600 * close, 23 * (1 - close));
    view.draw(upper, pose.humerus, bone);
    view.draw(lower, pose.radius, crossing ? [255, 101, 80] : orange);
    view.paint(true);
    const { context } = studio;
    const first = view.point(gap.first), second = view.point(gap.second);
    for (const [color, width] of [['#101718', 12], [accent, 6]]) {
      context.strokeStyle = color;
      context.lineWidth = width;
      context.beginPath();
      context.moveTo(...first);
      context.lineTo(...second);
      for (const [across, up] of [first, second]) {
        context.moveTo(across + 15, up);
        context.arc(across, up, 15, 0, 2 * Math.PI);
      }
      context.stroke();
    }
    studio.text(`Test tilt   ${degrees.toFixed(1)}°`, 86, 414, 41);
    studio.text(crossing ? 'Crossing' : `${(gap.distance * 1000).toFixed(2)} mm gap`, 938, 414, 49, accent, 600, 'right');
    const caption = time < 2.4 ? ['Humerus above, radius below.', 'Measure the gap in 3D.'] : time < 8.6 ?
      (crossing ? ['The surfaces cross.', 'Reject this adjustment.'] : ['Tilt the forearm outward.', 'Watch the space disappear.']) :
      ['Restore the original pose.', 'Check the gap again.'];
    studio.text('Procedural elbow test   /   Two bones shown', 86, 1622, 31, mint);
    return studio.finish(time, '13', 'Too close?', caption, accent);
  };
}
