import { readSession } from '../../examples/arm.mjs';
import { framesAt } from '../../examples/pose.mjs';
import { scoreShot } from '../../examples/target.mjs';
import { anatomyLayers } from '../../src/render/layers.mjs';
import { laneRenderer } from '../../src/render/lane.mjs';
import { createStudio, ease, amber, mint, paper } from './studio.mjs';

export function handoffStory(session) {
  const { rig, contraction } = session;
  const { shot } = contraction;
  const entry = shot.dynamic.indexOf(1), exit = shot.dynamic.lastIndexOf(1) + 1;
  const count = shot.dynamic.length - 1;
  if (count !== 360 || entry < 120 || exit > 290 || entry > shot.hitTime * 60 ||
      !shot.dynamic.subarray(entry, exit).every(Boolean)) throw new Error('Review handoff captions');
  const saving = Math.round(100 * (1 - shot.evaluations / (count * 16 + 1)));
  const lane = laneRenderer(shot), render = anatomyLayers(rig, contraction), studio = createStudio();
  const outsideLeg = rig.parts.filter(part => part.side !== 'left' || !['leg', 'foot'].includes(part.area));
  return time => {
    const frame = Math.round(time * 30), live = shot.dynamic[frame], accent = live ? amber : mint;
    const zoom = ease(time, 1.4, 4.4) - ease(time, 4.8, 6.7);
    const view = studio.view([0, 0.74 - 0.29 * zoom, 0.87 - 0.57 * zoom], 325 + 400 * zoom, -62 - 16 * zoom, 0, 19 - 8 * zoom);
    const draw = (mesh, matrix, color) => view.draw(mesh, matrix, color);
    const frames = framesAt(session, frame);
    studio.begin();
    lane(draw, frame);
    if (live) render(draw, frames, frame, 'muscles');
    render(draw, frames, frame, 'skin', live ? outsideLeg : rig.parts);
    view.paint();
    const { context } = studio;
    const position = value => 86 + 818 * value / count;
    context.fillStyle = mint;
    context.fillRect(86, 1282, 818, 10);
    context.fillStyle = amber;
    context.fillRect(position(entry), 1282, position(exit) - position(entry), 10);
    context.fillStyle = paper;
    context.fillRect(position(frame) - 4, 1267, 8, 40);
    studio.text(`${(frame / 60).toFixed(2)} s`, 86, 480, 58, paper);
    studio.text(live ? 'Leg simulation' : 'Recorded leg', 86, 535, 38, accent);
    studio.text('Adapted from Gait2392 & Arm26  /  CC BY 3.0', 86, 1622, 31, mint);
    const caption = frame < entry ? ['Replay the windup.', 'Watch the orange interval.'] : live ?
      (time < 6.6 ? ['The ball pushes back.', 'Solve hip, knee and ankle.'] : ['The ball is clear.', 'Wait for muscles to settle.']) :
      ['Back to the recording.', `${saving}% fewer leg solves per edit.`];
    return studio.finish(time, '11', 'Replay or solve?', caption, accent);
  };
}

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
