import { buildSkin } from '../../src/anatomy/skin.mjs';
import { identity, transform } from '../../src/geometry/frame.mjs';
import { retargetCmu } from '../../src/motion/retarget.mjs';
import { createStudio, mint, amber } from './studio.mjs';
import { readPerformance } from '../performance-reader.mjs';

export function collectionStory(clips) {
  const studio = createStudio();
  const players = clips.map(({ bytes }) => readPerformance(Uint8Array.from(atob(bytes), char => char.charCodeAt(0))));
  const shots = [
    ['Crouch walk', 120, 450, -25, 0.1, 0.8, -0.1, 1.1, 0],
    ['Jump', 12, 326, 35, 0.1, 1.12, 0.2, 0, 0],
    ['Soccer kick', 230, 406, 52, 0, 0.88, 0.1, -0.4, 1.2],
    ['Balance', 200, 393, 25, 0, 0.93, 0, 0, 0],
    ['Crawl', 180, 465, -120, 0.1, 0.5, 0.05, 0, -0.8],
    ['Cartwheel', 83, 360, -80, 0, 1.02, -0.65, 0, -2],
  ];
  return time => {
    const index = Math.floor(time / 2), fraction = time / 2 - index;
    const [label, start, scale, angle, across, height, depth, pan, travel] = shots[index];
    const { character } = players[index].pose(start + Math.round(fraction * 120));
    studio.begin();
    const view = studio.view([across + fraction * pan, height, depth + fraction * travel], scale, angle);
    view.draw(character, identity);
    view.paint();
    studio.text('Motion: mocap.cs.cmu.edu   /   NSF EIA-0196217', 86, 1610, 29, mint);
    return studio.finish(time, '16', label, [`CMU ${clips[index].id}   /   Take ${index + 1} of 6`, 'One rig, six recordings.'], mint);
  };
}

export function captureStory(rig, clips) {
  const studio = createStudio(), skin = buildSkin(rig);
  const { context, text } = studio;
  const maps = clips.map(({ bones, samples }) => retargetCmu(rig, { bones: new Map(bones), pose: index => samples[index] }));
  return time => {
    const frame = Math.round(time * 30);
    const index = frame < 86 ? 0 : frame < 130 ? 1 : 2;
    const { id, samples } = clips[index];
    const source = samples[frame - [0, 86, 130][index]];
    const frames = maps[index](source);
    const [across, , forward] = transform(frames.pelvis, [0, rig.body.hip[1], 0]);
    studio.begin();
    const follow = axis => index === 2 ? 0.23 * (source.lwrist.end[axis] + source.rwrist.end[axis] - 2 * source.root.end[axis]) : 0;
    const view = studio.view([across + follow(0), 0.9, forward + follow(2)], index === 2 ? 370 : 402, [62, 70, 27][index]);
    context.save();
    context.translate(246, 0);
    view.draw(skin.deform(frames), identity);
    view.paint();
    context.restore();
    context.lineCap = 'round';
    context.lineWidth = 9;
    context.strokeStyle = mint;
    const project = point => {
      const [left, top] = view.point([point[0] - source.root.end[0] + across, point[1], point[2] - source.root.end[2] + forward]);
      return [left - 246, top];
    };
    for (const { start, end } of Object.values(source)) {
      if (!start) continue;
      context.beginPath();
      context.moveTo(...project(start));
      context.lineTo(...project(end));
      context.stroke();
      context.beginPath();
      context.arc(...project(end), 7, 0, 2 * Math.PI);
      context.fillStyle = mint;
      context.fill();
    }
    text(`CMU  ${id}`, 294, 440, 36, mint, 600, 'center');
    text('Our rig', 786, 440, 36, amber, 600, 'center');
    text('Motion: mocap.cs.cmu.edu   /   NSF EIA-0196217', 86, 1610, 29, mint);
    return studio.finish(time, '15', ['Walk', 'Run', 'Reach'][index], index === 2 ?
      ['Different arm lengths.', 'Same timing and directions.'] : ['Real motion on a new rig.', 'Played at original speed.']);
  };
}
