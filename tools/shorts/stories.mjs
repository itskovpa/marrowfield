import { readSession, radians } from '../../examples/arm.mjs';
import { stride } from '../../examples/pose.mjs';
import { recordRelease } from '../../examples/passive.mjs';
import { fiberTorque } from '../../src/physics/fiber.mjs';
import { drawFiber, fiberColors } from '../../src/render/fibers.mjs';
import { poseRig } from '../../src/anatomy/pose.mjs';
import { poseArm, shaftIds } from '../../src/anatomy/arm.mjs';
import { compose, rotate, transform } from '../../src/geometry/frame.mjs';
import { crossingPairs, inspectSurface, surfacesCross } from '../../src/geometry/crossings.mjs';
import { createStudio, ease, amber, mint, coral, paper, bone, orange, green } from './studio.mjs';
import { skinStory } from './skin.mjs';
import { calibrationStory, tissueStory } from './tissue.mjs';
import { muscleStory } from './muscles.mjs';
import { balanceStory } from './balance.mjs';
import { replanningStory } from './replanning.mjs';
import { impactStory } from './impact.mjs';
import { passStory } from './pass.mjs';
import { exchangeStory } from './exchange.mjs';
import { junctionStory } from './junction.mjs';
import { referenceStory } from './reference.mjs';
import { heelStory } from './heel.mjs';
import { landingStory } from './landing.mjs';
import { somaStory } from './soma.mjs';
import { acrobaticsStory, feedbackStory, gaitStory, hierarchyStory, navigationStory, recoveryStory, runningStory, iceStory, stanceStory, strideStory, walkingStory } from './walking.mjs';
import { anchorStory } from './anchors.mjs';
import { kickStory } from './kick.mjs';
import { targetStory, handoffStory } from './target.mjs';
import { exportStory } from './export.mjs';
import { gapStory } from './gap.mjs';
import { landmarkStory } from './landmarks.mjs';
import { captureStory, collectionStory, fistStory, handStory, postureStory, transitionStory, wrapStory } from './mocap.mjs';

const colors = { radius: orange, ulna: green, humerus: bone };
const pose = (arm, bend, turn) => poseArm(arm, 'left', bend * radians, turn * radians);

export function createStory({ recipe, before, story, still }) {
  if (story === 'soma') return somaStory(recipe, before);
  if (story === 'walking') return walkingStory(recipe);
  if (story === 'ice') return iceStory(recipe);
  if (story === 'feedback') return feedbackStory(recipe);
  if (story === 'hierarchy') return hierarchyStory(recipe);
  if (story === 'stance') return stanceStory(recipe);
  if (story === 'stride') return strideStory(recipe);
  if (story === 'reference') return referenceStory(recipe);
  if (story === 'heel') return heelStory(recipe);
  if (story === 'landing') return landingStory(recipe);
  if (story === 'navigation') return navigationStory(recipe);
  if (story === 'replanning') return replanningStory(recipe, before);
  if (story === 'impact') return impactStory(recipe);
  if (story === 'pass') return passStory(recipe);
  if (story === 'exchange') return exchangeStory(recipe);
  if (story === 'junction') return junctionStory(recipe);
  if (story === 'detour') return junctionStory(recipe, true);
  if (story === 'running' || story === 'traction') return runningStory(recipe, story === 'traction');
  if (story === 'gait') return gaitStory(recipe, before);
  if (story === 'contact') return gaitStory(recipe, before, true);
  if (story === 'recovery') return recoveryStory(recipe);
  if (story === 'jumps' || story === 'flips') return acrobaticsStory(recipe, story === 'flips');
  if (story === 'balance') return balanceStory(recipe);
  if (story === 'collection') return collectionStory(before);
  if (story === 'transition') return transitionStory(before);
  if (story === 'posture') return postureStory(before);
  const session = readSession(recipe);
  if (story === 'muscles') return muscleStory(session, still);
  if (story === 'fist') return fistStory(session.rig, before);
  if (story === 'wrap') return wrapStory(session.rig, before);
  if (story === 'hands') return handStory(session.rig, before);
  if (story === 'mocap') return captureStory(session.rig, before);
  const { arm, rig } = session;
  if (story === 'landmarks') return still ? tissueStory(session, true) : landmarkStory(readSession(before), session);
  if (story === 'export') return exportStory(session, before);
  if (story === 'gap') return gapStory(arm);
  if (story === 'target') return targetStory(session);
  if (story === 'handoff') return handoffStory(session);
  if (story === 'kick') return kickStory(session);
  if (story === 'anchors') return anchorStory(session);
  if (story === 'calibration') return calibrationStory(session);
  if (story === 'tissue') return tissueStory(session, still);
  if (story === 'skin') return skinStory(rig, still);
  if (story === 'body') return bodyStory(rig);
  arm.origin = [0, 0, 0];
  const studio = createStudio();
  if (story === 'passive') return passiveStory(studio, rig);
  if (arm.parts.length !== 30) throw new Error('The arm count changed; review the captions');
  if (!before) return time => assembly(studio, arm, time);
  if (before.parts.map(part => part.id).join() !== shaftIds.join()) throw new Error('Unexpected snapshot bones');
  before.origin = arm.origin;
  for (const part of before.parts) {
    part.positions = Float32Array.from(part.positions);
    part.normals = Float32Array.from(part.normals);
    part.indices = Uint32Array.from(part.indices);
  }
  if (JSON.stringify(before.rotation) !== JSON.stringify(arm.rotation) ||
      JSON.stringify(before.flexion) !== JSON.stringify(arm.flexion)) throw new Error('Mismatched joint axes');
  const pairs = crossingPairs(before.parts, pose(before, 145, 125));
  if (pairs.length !== 2 || !pairs.every(pair => pair.includes('humerus'))) throw new Error('Expected the original elbow crossings');
  return time => elbow(studio, before, arm, time);
}

function passiveStory(studio, rig) {
  const release = recordRelease(rig, { startDeg: 140 }, 0, 181);
  const slack = recordRelease(rig, { startDeg: 72 }, 0, 181);
  const { fibers } = release;
  const violet = fiberColors[1];
  if (fibers[0].tensionN || fibers[1].tensionN <= 0 || release.speed[1] >= 0 ||
      !slack.angle.every(angle => angle === slack.angle[0]) || slack.fibers.some(fiber => fiber.lengthM >= fiber.slackM)) {
    throw new Error('Check initial force and resting pose captions');
  }
  fiberTorque(fibers, release.angle[60], release.speed[60]);
  if (fibers[0].tensionN <= 0 || fibers[1].tensionN || release.speed[90] <= 0) throw new Error('Expected front fiber rebound');
  const bones = rig.arm.parts.filter(part => shaftIds.includes(part.id));
  return time => {
    studio.begin();
    const intro = time < 3, still = time >= 9;
    const track = still ? slack : release;
    const sample = 60 * (intro ? time : still ? time - 9 : (time - 3) / 4);
    const index = Math.floor(sample);
    const interpolate = values => values[index] + (sample - index) * (values[index + 1] - values[index]);
    const angle = interpolate(track.angle);
    fiberTorque(track.fibers, angle, interpolate(track.speed));
    const frames = poseArm(rig.arm, 'left', angle, 18 * radians);
    const pullback = ease(time, 9.25, 11.6);
    const zoom = ease(time, 1.1, 2.8);
    const view = intro ? studio.view([0, 0.053 + 0.077 * zoom, 0.185], 1220 + 300 * zoom, 66 - time * 6, 2) :
      studio.view([-0.01, 0.14 * pullback, 0.19 * pullback], 9800 / (1 + 5.45 * pullback),
        still ? 53 + 28 * pullback : 42 + (time - 3) * 4, -4, 5);
    for (const part of intro || still ? rig.arm.parts : bones) {
      view.draw(part, frames[part.frame], part.id === 'ulna' ? orange : bone);
    }
    view.paint(true);
    for (const [position, fiber] of track.fibers.entries()) {
      const start = view.point(transform(frames.humerus, fiber.fixed));
      const end = view.point(transform(frames.ulna, fiber.moving));
      const color = fiberColors[position];
      drawFiber(studio.context, start, end, color, fiber.tensionN, intro ? 1.45 : 3.2 - 1.7 * pullback);
      if (!intro) {
        const label = position ? 'Back' : 'Front';
        studio.text(`${label}   ${fiber.tensionN.toFixed(1)} N`, position ? 614 : 86, 440, 46, color);
      }
    }
    if (intro) {
      studio.text(`${Math.round(angle / radians)}° bend`, 86, 440, 50, amber);
      return studio.finish(time, '04', 'Let it go.', ['No motor. No gravity.', 'Two virtual fibers move the arm.']);
    }
    if (still) return studio.finish(time, '04', 'Start at 72°.', ['Both fibers are slack.', 'The elbow stays still.'], mint);
    return time < 6 ? studio.finish(time, '04', 'Quarter speed.', ['The back fiber pulls', 'the elbow open.'], violet) :
      studio.finish(time, '04', 'Watch it rebound.', ['The arm coasts, then the', 'front fiber pulls it back.'], mint);
  };
}

function bodyStory(rig) {
  const studio = createStudio();
  const firstArm = part => part.side === 'left' && ['arm', 'hand'].includes(part.area);
  const ribs = rig.parts.filter(part => part.bone.startsWith('rib-'));
  if (new Set(rig.parts.map(part => part.id)).size !== 206 || rig.parts.filter(firstArm).length !== 30 ||
      ribs.length !== 24 || new Set(ribs.map(part => part.positions)).size !== 12 || rig.templates.length !== 120) {
    throw new Error('Update the body captions');
  }
  const rest = poseRig(rig);
  return time => {
    studio.begin();
    if (time < 3) {
      const zoom = ease(time, 0.1, 1.95);
      const view = studio.view([0.25 * (1 - zoom), 1.06 - zoom * 0.18, 0], 1020 - 552 * zoom, -30 + time * 18);
      for (const part of rig.parts) {
        const height = transform(rest[part.frame], part.landmarks[0].point)[1];
        const start = 0.59 + (1.76 - height) * 0.71;
        if (firstArm(part)) view.draw(part, rest[part.frame], orange);
        else if (time >= start) {
          const spread = 1 - ease(time, start, start + 0.58);
          view.draw(part, rest[part.frame], bone, [spread * (part.side === 'right' ? -0.43 : part.side ? 0.43 : 0), -0.17 * spread, 0]);
        }
      }
      view.paint();
      return studio.finish(time, '03', 'From 30 to 206.', ['We started with one arm.', 'Now the whole skeleton moves.']);
    }
    if (time < 6) {
      const view = studio.view([0, 1.32, 0], 1670 + 300 * ease(time, 4.1, 5.8), -28 + 26 * (time - 3), 0, 10);
      for (const part of rig.parts) {
        if (part.area !== 'trunk') continue;
        const frame = rest[part.frame];
        if (!part.bone.startsWith('rib-')) view.draw(part, frame, bone);
        else {
          const start = 3 + Number(part.bone.slice(4)) * 0.11;
          const spread = 1 - ease(time, start, start + 0.65);
          const left = part.side === 'left';
          view.draw(part, frame, left ? orange : green, [(left ? 1 : -1) * 0.15 * spread, 0, 0]);
        }
      }
      view.paint();
      return studio.finish(time, '03', 'Build one side.', ['Generate 12 rib shapes.', 'Mirror them to make 24.'], mint);
    }
    if (time < 9) {
      const bend = 85 * ease(time, 6, 7.55) - 65 * ease(time, 7.7, 9);
      const frames = poseRig(rig, { left: { knee: bend * radians } });
      const view = studio.view(rig.body.knee, 3450, 55 + (time - 6) * 15, 0, 4);
      for (const part of rig.parts) {
        if (part.side === 'left' && part.area === 'leg') {
          view.draw(part, frames[part.frame], part.bone === 'patella' ? orange : part.bone === 'tibia' ? green : bone);
        }
      }
      view.paint();
      const point = transform(frames['left:patella'], [0.094, 0.488, 0.041]);
      studio.label('Patella', view.point(point), 920, 680, amber);
      studio.text(`${Math.round(bend)}°`, 90, 557, 80, mint);
      return studio.finish(time, '03', 'Bend the knee.', ['The kneecap follows half', 'the bend angle in this rig.']);
    }
    const frames = poseRig(rig, stride(time - 9));
    const view = studio.view([0, 0.88, 0], 472, 82 - 21 * (time - 9), 0, 3);
    for (const part of rig.parts) view.draw(part, frames[part.frame], part.side === 'left' && part.area === 'leg' ? orange : bone);
    view.paint();
    return studio.finish(time, '03', 'First stride.', ['206 bones. 120 meshes.', 'No ground contact yet.'], mint);
  };
}

function assembly(studio, arm, time) {
  studio.begin();
  if (time < 2 || (time >= 5 && time < 8)) {
    const intro = time < 2;
    const frames = pose(arm, 0, 0);
    const view = studio.view([0.002, -0.342, 0.012], intro ? 4400 - 480 * time : 4020,
      intro ? -38 + time * 29 : -30 + (time - 5) * 17, intro ? 160 + time * 9 : 172, 8);
    for (const part of arm.parts) {
      if (part.id === 'humerus') continue;
      let color = colors[part.id];
      let offset;
      if (part.group) {
        const order = part.group === 'Wrist' ? 0 : part.name === 'Metacarpal' ? 1 : 2;
        color = intro ? bone : [green, orange, bone][order];
        const start = 5 + [0, 0.45, 0.9][order] + (order === 2 ? Number(part.id.at(-1)) * 0.15 : 0);
        if (!intro && time < start) continue;
        const spread = intro ? 0 : 1 - ease(time, start, start + 0.57);
        offset = [part.landmarks[0].point[0] * spread, -0.18 * spread, 0];
      }
      view.draw(part, frames[part.frame], color, offset);
    }
    view.paint();
    return intro ? studio.finish(time, '01', 'One arm. 30 bones.', ['Building a game character', 'from the skeleton out.']) :
      studio.finish(time, '01', 'Add the hand.', ['8 wrist bones, 5 in the palm,', '14 in the fingers.']);
  }
  if (time < 5) {
    const view = studio.view([0, -0.024, 0], 3670, -19 + (time - 2) * 11, -9);
    const frames = pose(arm, 0, 0);
    const labels = [];
    for (const [index, [id, point, left, top, color]] of [
      ['humerus', [-0.017, 0.076, 0], 115, 538, paper], ['radius', [0.023, -0.125, 0], 894, 973, amber],
      ['ulna', [-0.012, -0.033, 0], 119, 968, mint],
    ].entries()) {
      const part = arm.parts.find(part => part.id === id);
      const start = 2 + index * 0.4;
      const offset = (1 - ease(time, start, start + 0.85)) * [0, 0.18, -0.18][index];
      view.draw(part, frames[id], colors[id], [offset, 0, 0]);
      point[0] += offset;
      if (time > start + 0.6) labels.push([part.name, view.point(point), left, top, color]);
    }
    view.paint();
    for (const label of labels) studio.label(...label);
    return studio.finish(time, '01', 'Start at the elbow.', ['Two forearm bones meet', 'one upper arm bone.'], mint);
  }
  const bend = 12 + 96 * ease(time, 8, 9.9), turn = 125 * ease(time, 10, 11.85);
  const frames = pose(arm, bend, turn);
  const view = studio.view(transform(frames.ulna, [0, -0.19, 0]), 1610, 64, 10);
  for (const part of arm.parts) view.draw(part, frames[part.frame], colors[part.id]);
  view.paint(true);
  studio.text(`${Math.round(time < 10 ? bend : turn)}°`, 87, 422, 62, amber);
  return time < 10 ? studio.finish(time, '01', 'Bend the elbow.', ['Both forearm bones move', 'around the same hinge.']) :
    studio.finish(time, '01', 'Turn the forearm.', ['The radius turns, carrying', 'the hand with it.']);
}

function bilateral(studio, arm, time) {
  const bend = 145 * ease(time, 9.1, 11.6);
  const turn = 125 * ease(time, 9.5, 11.85);
  const hanging = Math.max(0, Math.cos(bend * radians));
  const view = studio.view([0, 0.15 - 0.20 * hanging, 0], 1640 - 590 * hanging, 0);
  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? 1 : -1;
    const frames = poseArm(arm, side, bend * radians, turn * radians);
    const camera = rotate([0, 1, 0], sign * 20 * radians);
    for (const part of arm.parts) {
      view.draw(part, compose(camera, frames[part.frame]), colors[part.id], [sign * 0.11, 0, 0]);
    }
  }
  view.paint();
  return studio.finish(time, '02', '1,560 poses tested.', ['Both elbows, in 5° steps.', 'Zero crossings detected.'], mint);
}

function elbow(studio, before, arm, time) {
  studio.begin();
  if (time >= 9) return bilateral(studio, arm, time);
  const { context } = studio;
  const bend = time < 7 ? 78 + 67 * ease(time, 0, 1.55) : 145 - 58 * Math.sin(Math.PI * ease(time, 7, 9));
  const turn = 125;
  const frames = pose(arm, bend, turn);
  const wipe = ease(time, 5.2, 6.8) * 1080;
  const yaw = 35 + 20 * Math.sin(time * 0.82);
  const view = studio.view([0.002, 0.017, 0], 9700 + 1300 * ease(time, 1.5, 4), yaw, -10, -6);
  function joint(model, previous) {
    const parts = model.parts.filter(part => shaftIds.includes(part.id));
    for (const part of parts) view.draw(part, frames[part.frame], colors[part.id]);
    view.paint(true);
    const [upper, ...lower] = parts.map(part => inspectSurface(part, frames[part.frame]));
    const hits = lower.map(surface => upper.faces.filter(face => surfacesCross({ ...face, faces: [face] }, surface)));
    if (previous) {
      context.strokeStyle = coral;
      context.fillStyle = '#ff3b3377';
      context.lineWidth = 2;
      for (const face of hits.flat()) {
        context.beginPath();
        for (const point of face.points) context.lineTo(...view.point(point));
        context.closePath();
        context.fill();
        context.stroke();
      }
    }
    return hits.filter(faces => faces.length).length;
  }
  let count;
  if (wipe < 1080) count = joint(before, true);
  if (wipe > 0) {
    context.save();
    context.beginPath();
    context.rect(0, 0, wipe, 1920);
    context.clip();
    studio.begin();
    count = joint(arm, false);
    context.restore();
    if (wipe < 1080) {
      context.fillStyle = mint;
      context.fillRect(wipe, 397, 4, 910);
    }
  }
  if (time >= 1.6 && time < 5 && count !== 2) throw new Error('Expected the original two crossings');
  if (time >= 7 && count) throw new Error('Unexpected crossing on the revised elbow');
  studio.text(`${Math.round(bend)}° bend    /    ${turn}° turn`, 86, 427, 40, paper);
  if (time < 3) return studio.finish(time, '02', 'Watch the elbow.', ['At a deep bend, the bones', 'pass through each other.'], coral);
  if (time < 5) return studio.finish(time, '02', 'Two intersections.', ['Red marks both crossings', 'on the upper arm bone.'], coral);
  if (time < 7) return studio.finish(time, '02', 'Reshape the joint.', ['Change the bone profiles.', 'Keep the same hinge.'], mint);
  return studio.finish(time, '02', 'Bend it again.', ['Same range of motion.', 'No crossings detected.'], mint);
}
