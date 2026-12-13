import { buildSkin, regionIndices } from '../../src/anatomy/skin.mjs';
import { poseRig } from '../../src/anatomy/pose.mjs';
import { handStudy } from '../../examples/pose.mjs';
import { identity, transform } from '../../src/geometry/frame.mjs';
import { Surface } from '../../src/geometry/surface.mjs';
import { retargetCmu } from '../../src/motion/retarget.mjs';
import { createStudio, mint, amber, paper } from './studio.mjs';
import { readPerformance } from '../performance-reader.mjs';

const decode = bytes => readPerformance(Uint8Array.from(atob(bytes), char => char.charCodeAt(0)));

function previousHand(clip, key) {
  const { positions, character } = clip.pose(0);
  if (clip.times[135] !== 2.25 || positions.length !== 26738 * 3) throw new Error('Expected the previous hand study');
  const indices = [];
  for (let offset = 0; offset < character.indices.length; offset += 3) {
    const face = character.indices.subarray(offset, offset + 3);
    if (face.every(vertex => positions[3 * vertex] > 0.2 && positions[3 * vertex + 1] > 0.55)) indices.push(...face);
  }
  const mesh = Surface.updateNormals(clip.pose(key).character);
  return { ...mesh, indices: Uint16Array.from(indices) };
}

export function wrapStory(rig, baseline) {
  const studio = createStudio(), skin = buildSkin(rig), clip = decode(baseline);
  const before = previousHand(clip, 0);
  const indices = regionIndices(skin, rig.parts, part => part.side === 'left' && ['arm', 'hand'].includes(part.area));
  const captions = [
    ['Before', 'Each finger had its own shell.', 'Look at the thumb base.'],
    ['One surface', 'The palm now flows into', 'the thumb and fingers.'],
    ['Under the jaw', 'The head and neck share', 'one moving surface.'],
    ['Down to the toes', 'The same webbing connects', 'each toe to the foot.'],
  ];
  return time => {
    studio.begin();
    const shot = Math.floor(time / 3), phase = time % 3;
    const frames = poseRig(rig, { left: { ...handStudy(0, rig.body), raise: 0 }, look: shot === 2 ? 0.5 * Math.cos(phase) : 0 });
    const center = transform(frames['left:hand'], [0.012, -rig.body.forearmM - 0.078, 0.012]);
    const view = shot < 2 ? studio.view(center, 4250, -43 + 22 * phase, 175, 2) :
      shot === 2 ? studio.view([0, 1.565, 0], 2360, -60 + 28 * phase, 0, -9) :
        studio.view([0.098, 0.03, 0.124], 4400, 22 - phase * 14, 0, 52);
    const surface = skin.deform(frames);
    view.draw(shot === 0 ? before : shot === 1 ? { ...surface, indices } : surface, identity);
    view.paint();
    const [title, ...caption] = captions[shot];
    return studio.finish(time, '21', title, caption, shot ? mint : amber);
  };
}

export function fistStory(rig, baseline) {
  const studio = createStudio(), skin = buildSkin(rig), clip = decode(baseline);
  const before = previousHand(clip, 135);
  const left = part => part.side === 'left';
  const bones = rig.parts.filter(part => left(part) && part.area === 'hand');
  const indices = regionIndices(skin, rig.parts, part => left(part) && ['arm', 'hand'].includes(part.area));
  return time => {
    studio.begin();
    const phase = time % 3, comparison = time < 6;
    const sample = comparison ? 2.25 : 0.9 + phase * 0.53;
    const frames = poseRig(rig, { left: { ...handStudy(sample, rig.body), raise: 0 } });
    const center = transform(frames['left:hand'], [0.004, -rig.body.forearmM - 0.073, 0.031]);
    const view = studio.view(center, comparison ? 5600 : 4650, comparison ? 6 + 25 * phase : 12 + 11 * phase, 165, 18);
    if (time >= 6 && time < 9) {
      for (const part of bones) view.draw(part, frames[part.frame], part.group === 'Thumb' ? [87, 206, 181] : undefined);
    } else view.draw(time < 3 ? before : { ...skin.deform(frames), indices }, identity);
    view.paint();
    if (time < 3) return studio.finish(time, '20', 'Before', ['The thumb slipped inside', 'as the fingers curled.']);
    if (time < 6) return studio.finish(time, '20', 'Thumb on top', ['Now it rests across the', 'index and middle fingers.'], mint);
    if (time < 9) return studio.finish(time, '20', 'First, the fingers', ['Watch the thumb in green.', 'It stays clear of the curl.'], mint);
    return studio.finish(time, '20', 'Then the thumb', ['The fingers fold in first.', 'The thumb closes last.'], mint);
  };
}

export function handStory(rig, clips) {
  const studio = createStudio(), skin = buildSkin(rig);
  const [before, after] = clips.map(decode);
  if (before.times.length !== 1803 || before.times.length !== after.times.length ||
      before.times.some((value, index) => value !== after.times[index]) || before.pose(0).positions.length !== 76014 ||
      after.pose(0).positions.length !== skin.source.positions.length) throw new Error('Expected matching reach exports');
  const hand = rig.parts.filter(part => part.area === 'hand' && part.side === 'left');
  const indices = regionIndices(skin, rig.parts, part => part.side === 'left' && ['arm', 'hand'].includes(part.area));
  return time => {
    studio.begin();
    if (time < 9) {
      const bones = time < 3, pointing = time >= 6;
      const frames = poseRig(rig, { left: handStudy(bones ? time : time - 3) });
      const center = transform(frames['left:hand'], [0.006, -rig.body.forearmM - 0.079, 0.023]);
      const view = studio.view(center, 3830, 3 + 20 * Math.sin((bones ? time : time - 3) * 1.15), 160, 5);
      if (bones) {
        for (const part of hand) view.draw(part, frames[part.frame], part.group === 'Thumb' ? [87, 206, 181] : undefined);
      } else view.draw({ ...skin.deform(frames), indices }, identity);
      view.paint();
      if (bones) return studio.finish(time, '19', 'Inside the grip', ['27 bones in one hand.', 'Watch the thumb turn in.'], mint);
      return pointing ? studio.finish(time, '19', 'Point and release', ['The index straightens first.', 'The other fingers follow.'], mint) :
        studio.finish(time, '19', 'Same grip, skin on', ['The wrist bends and tilts.', 'The palm cups as fingers curl.']);
    }
    const key = Math.round((time - 9) * 60);
    for (const [index, take] of [before, after].entries()) {
      const view = studio.view([0, 1.17, 0.33], 469, -86);
      studio.context.save();
      studio.context.beginPath();
      studio.context.rect(index * 540, 450, 540, 930);
      studio.context.clip();
      studio.context.translate(index ? 270 : -270, 0);
      view.draw(take.pose(key).character, identity);
      view.paint();
      studio.context.restore();
      studio.text(index ? 'After' : 'Before', index ? 784 : 296, 445, 39, index ? mint : paper, 600, 'center');
    }
    studio.text('Motion: mocap.cs.cmu.edu   /   NSF EIA-0196217', 86, 1610, 29, mint);
    return studio.finish(time, '19', 'One recorded reach', ['Same take. Added shoulder', 'and finger motion is estimated.'], mint);
  };
}

export function postureStory(clips) {
  const studio = createStudio();
  const [before, after] = clips.map(decode);
  if (before.times.length !== 175 || after.times.length !== before.times.length ||
      before.times.some((value, index) => value !== after.times[index]) ||
      before.pose(0).positions.length !== 24950 * 3 || after.pose(0).positions.length === 24950 * 3) {
    throw new Error('Expected the original walk-to-run export from 7ef061a and the revised take');
  }
  const shots = [
    ['Head angle', 'Same recorded run.', 'A more level head.', 2.15, 0.25, 1470, 1.56, -87],
    ['Shoulder line', 'The neck now slopes', 'into the shoulders.', 0, 0.5, 824, 1.33, 5],
    ['Spine motion', 'The turn spreads across', 'the neck and lower back.', 1.4, 0.5, 804, 1.33, -42],
    ['Walk to run', 'The revised model', 'at normal speed.', 0, 1, 415, 0.87, -70],
  ];
  return time => {
    const shot = Math.floor(time / 3), compare = shot < 3;
    const [title, first, second, start, rate, scale, height, angle] = shots[shot];
    const frame = Math.min(before.times.length - 1, Math.round((start + rate * (time % 3)) * 60));
    const original = before.pose(frame).character, revised = after.pose(frame).character;
    const target = [0, height, 0];
    for (let vertex = 0; vertex < 64; vertex++) {
      target[0] += original.positions[3 * vertex] / 64;
      target[2] += original.positions[3 * vertex + 2] / 64;
    }
    studio.begin();
    const { context } = studio;
    for (const sign of compare ? [-1, 1] : [0]) {
      const view = studio.view(target, scale, angle);
      context.save();
      if (compare) {
        context.beginPath();
        context.rect(sign < 0 ? 0 : 540, 310, 540, 1080);
        context.clip();
        context.translate(sign * 264 + (shot === 0 ? 34 : 0), 0);
      }
      view.draw(sign < 0 ? original : revised, identity);
      view.paint();
      context.restore();
    }
    if (compare) {
      studio.text('Before', 276, 417, 40, mint, 600, 'center');
      studio.text(`${rate}×`, 540, 417, 32, paper, 500, 'center');
      studio.text('After', 804, 417, 40, amber, 600, 'center');
    }
    studio.text('Motion: CMU 02_01 + 02_03   /   NSF EIA-0196217', 86, 1610, 29, mint);
    return studio.finish(time, '18', title, [first, second]);
  };
}

export function transitionStory(clips) {
  const studio = createStudio();
  const players = clips.map(decode);
  return time => {
    const compare = time >= 3 && time < 9;
    const seconds = compare ? 1.15 + (time - 3) / 4 : time % 3;
    const frame = Math.min(174, Math.round(seconds * 60));
    const base = players[0].pose(frame).character;
    const live = players[1].pose(frame).character;
    studio.begin();
    const view = studio.view([base.positions[0], compare ? 1.14 : 0.9, base.positions[2]], compare ? 490 : 412, -72);
    for (const sign of compare ? [-1, 1] : [0]) {
      studio.context.save();
      studio.context.translate(sign * 254 + (compare ? 24 : 0), 0);
      view.draw(sign < 0 || time < 3 ? base : live, identity);
      view.paint();
      studio.context.restore();
    }
    if (compare) {
      studio.text('Playback', 286, 450, 39, mint, 600, 'center');
      studio.text('With torque', 794, 450, 39, amber, 600, 'center');
    }
    studio.text('Motion: CMU 02_01 + 02_03   /   NSF EIA-0196217', 86, 1610, 29, mint);
    return studio.finish(time, '17', compare ? 'Elbow response' : time < 3 ? 'Walk to run' : 'Full speed',
      compare ? ['Quarter speed replay', seconds < 1.45 ? 'Watch the near arm.' : seconds < 1.6 ? '16 N·m at the elbow.' :
        seconds < 2.5 ? 'The arm springs back.' : 'Back on the recording.'] :
        time < 3 ? ['Two recorded strides.', 'One continuous motion.'] : ['Only one elbow reacts.', 'The legs stay on track.']);
  };
}

export function collectionStory(clips) {
  const studio = createStudio();
  const players = clips.map(({ bytes }) => decode(bytes));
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
  const maps = clips.map(({ bones, samples, headPitchRad, action }) =>
    retargetCmu(rig, { bones: new Map(bones), pose: index => samples[index], headPitchRad, action }));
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
