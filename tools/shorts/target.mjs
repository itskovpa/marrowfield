import { readSession } from '../../examples/arm.mjs';
import { framesAt } from '../../examples/pose.mjs';
import { scoreShot } from '../../examples/target.mjs';
import { anatomyLayers } from '../../src/render/layers.mjs';
import { laneRenderer } from '../../src/render/lane.mjs';
import { createStudio, ease, amber, mint, paper } from './studio.mjs';

export function targetStory(session) {
  const recipe = structuredClone(session.recipe);
  recipe.workbench.target.gustN = 0.2;
  const takes = [session, readSession(recipe)].map(take => {
    const { rig, contraction } = take;
    const { shot } = contraction;
    return { take, shot, lane: laneRenderer(shot), render: anatomyLayers(rig, contraction) };
  });
  const [plain, assisted] = takes;
  if (scoreShot(plain.shot, 360) !== 'Short' || scoreShot(assisted.shot, 360) !== 'On target' ||
      !assisted.shot.wind.includes(0.2) || plain.shot.hitTime !== assisted.shot.hitTime ||
      takes.some(({ shot }) => shot.goal !== 1.75 || shot.tolerance !== 0.25)) throw new Error('Review target captions');
  const studio = createStudio();
  return time => {
    const second = time >= 6;
    const { take, shot, lane, render } = second ? assisted : plain;
    const clock = time % 6, frame = Math.min(360, Math.round(60 + clock * 54));
    const result = scoreShot(shot, frame);
    const settled = result === 'Short' || result === 'On target';
    const accent = second ? mint : amber;
    studio.begin();
    const zoom = ease(clock, 1.8, 4.6);
    const view = studio.view([0, 0.74, 0.87], 334, -62 + 12 * zoom, 0, 20 + zoom * 6);
    const draw = (mesh, matrix, color) => view.draw(mesh, matrix, color);
    lane(draw, frame);
    render(draw, framesAt(take, frame), frame, 'skin');
    view.paint();
    const label = second ? 'With gust' : 'No wind';
    if (second) {
      studio.text('No wind', 86, 475, 39, amber);
      studio.text(`${plain.shot.forward.at(-1).toFixed(3)} m`, 86, 549, 58);
    }
    const left = second ? 406 : 86;
    studio.text(label, left, 475, 39, accent);
    studio.text(`${shot.forward[frame].toFixed(3)} m`, left, 549, 58, paper);
    if (second) studio.text('Adapted from Gait2392 & Arm26  /  CC BY 3.0', 86, 1622, 31, mint);
    const detail = second ? 'A 0.20 N push in the orange zone.' : 'Stop the ball in the green.';
    const margin = Math.round(1000 * (shot.goal - shot.tolerance - shot.forward[frame]));
    const caption = second ? 'Same kick. Same terrain.' : `The center stops ${margin} mm short.`;
    return studio.finish(time, '10', second ? 'Now add wind.' : 'Can it reach?',
      settled ? [caption, result] : [detail, 'Target: 1.50 to 2.00 m'], accent);
  };
}
