import { planarTree } from '../physics/planar.mjs';
import { rotate, transform } from '../geometry/frame.mjs';
import { poseRig } from './pose.mjs';
import { handShape } from '../motion/gesture.mjs';

export const limbs = [
  { side: 'left', arm: 5, thigh: 9, foot: 11 },
  { side: 'right', arm: 7, thigh: 12, foot: 14 },
];

export function standingBody(body) {
  const { scale, ankle, knee, hip, shoulder, elbow, palmM } = body;
  const waist = 1.097 * scale - hip[1], chest = shoulder[1] - hip[1] - waist;
  const upper = shoulder[1] - elbow[1], thigh = hip[1] - knee[1], shin = knee[1] - ankle[1];
  const heel = -0.06 * body.footM / 0.25, ball = 0.14 * body.footM / 0.25;
  const links = [], probes = [];
  function link(parent, up, mass, centerY, length, torque, min, max, centerZ = 0) {
    const kg = mass * scale ** 3;
    links.push({ parent, up, forward: 0, kg, centerY, centerZ, inertia: kg * length ** 2 / 12,
      torque: torque * scale ** 4, min, max });
  }
  link(-1, 0, 12, waist * 0.38, 0.28 * scale, 0);
  link(2, waist, 23, chest * 0.49, 0.47 * scale, 240, -0.48, 0.85);
  link(3, chest + 0.094 * scale, 5, 0.105 * scale, 0.24 * scale, 40, -0.8, 0.9);
  for (const { arm } of limbs) {
    link(3, chest, 2.1, -0.45 * upper, upper, 95, -2.95, 0.8);
    link(arm, -upper, 1.6, -0.51 * palmM, palmM, 72, -2.5, 0);
  }
  for (const { thigh: index, foot } of limbs) {
    link(2, 0, 7.8, -0.44 * thigh, thigh, 225, -2.2, 0.65);
    link(index, -thigh, 3.5, -0.43 * shin, shin, 195, 0, 2.45);
    link(index + 1, -shin, 1.1, -0.5 * ankle[1], body.footM, 145, -0.8, 0.65, 0.04 * scale);
    for (const forward of [heel, ball]) probes.push({ link: foot, forward, up: -ankle[1] });
  }
  for (const [index, height, radius] of [[2, 0, 0.128], [3, 0, 0.15], [3, 0.5 * chest, 0.15],
    [3, chest, 0.13], [4, 0.11 * scale, 0.121], [4, 0.045 * scale, 0.107],
    [6, 0, 0.05], [8, 0, 0.05], [6, -palmM, 0.045], [8, -palmM, 0.045], [10, 0, 0.06], [13, 0, 0.06]]) {
    probes.push({ link: index, forward: 0, up: height, radius: radius * scale });
  }
  probes.push({ link: 4, forward: 0.105 * scale, up: 0.093 * scale, radius: 0.052 * scale });
  for (const { arm, foot } of limbs) {
    probes.push({ link: foot, forward: 0.192 * body.footM / 0.25, up: -ankle[1] + 0.022 * scale, radius: 0.015 * scale });
    probes.push({ link: arm + 1, forward: 0.064 * scale, up: -palmM, radius: 0.045 * scale });
    probes.push({ link: arm + 1, forward: 0, up: -body.forearmM, radius: 0.054 * scale });
    probes.push({ link: arm + 1, forward: 0, up: -body.forearmM - body.handM, radius: 0.036 * scale });
  }
  const tree = planarTree(links, probes);
  const hands = limbs.map(({ arm }) => tree.point(arm + 1, 0, -palmM));
  const feet = limbs.map(({ foot }) => tree.point(foot, 0, -ankle[1]));
  function load(side, kilograms) {
    for (const { arm, side: name } of limbs) {
      const forearm = links[arm - 1], payload = side === name ? kilograms : 0;
      const base = 1.6 * scale ** 3;
      forearm.kg = base + payload;
      forearm.centerY = -palmM * (base * 0.51 + payload) / forearm.kg;
      forearm.inertia = base * palmM ** 2 / 12 + base * payload / forearm.kg * (0.49 * palmM) ** 2;
    }
  }
  return { ...tree, hands, feet, load, scale, waist, chest, upper, palmM, thigh, shin, heel, ball, ankle: ankle[1] };
}

export function standingFrames(rig, state) {
  const { position } = state.model, hip = rig.body.hip[1];
  const root = rotate([1, 0, 0], position[2], [0, hip, 0]);
  root[7] += position[1] - hip;
  root[11] += position[0];
  const pose = { root, hingeKnees: true, lean: position[3] - position[2], nod: position[4] - position[3] };
  for (const { side, arm, thigh, foot } of limbs) {
    const active = side === state.side;
    pose[side] = {
      hip: position[2] - position[thigh], knee: position[thigh + 1] - position[thigh],
      ankle: position[thigh + 1] - position[foot], reach: position[3] - position[arm],
      bend: position[arm] - position[arm + 1], turn: 1.1 - (active ? state.reach * 0.55 : 0),
      ...handShape(active ? 0.22 + state.reach * (state.kg ? 0.67 : -0.16) : 0.24),
    };
  }
  const frames = poseRig(rig, pose);
  if (!state.reach || state.fallen) return frames;
  const { side, model } = state;
  const hand = model.hands[side === 'left' ? 0 : 1];
  const shoulder = transform(frames[side + ':girdle'], rig.body.shoulder);
  const elbow = transform(frames[side + ':humerus'], [0, 0, 0]);
  const palm = transform(frames[side + ':hand'], [0, -model.palmM, 0]);
  const drop = shoulder[1] - hand.y, forward = hand.z - shoulder[2];
  const length = Math.hypot(palm[2] - elbow[2], palm[1] - elbow[1]);
  const cosine = (drop ** 2 + forward ** 2 - model.upper ** 2 - length ** 2) / (2 * model.upper * length);
  const bend = Math.acos(Math.max(-1, Math.min(1, cosine)));
  const current = Math.atan2(elbow[2] - shoulder[2], shoulder[1] - elbow[1]);
  const offset = Math.atan2(palm[2] - elbow[2], elbow[1] - palm[1]) - current;
  const correction = angle => state.reach * Math.max(-0.15, Math.min(0.15, angle));
  const adjust = correction(bend - offset);
  const aim = Math.atan2(forward, drop) - Math.atan2(length * Math.sin(offset + adjust), model.upper + length * Math.cos(offset + adjust));
  pose[side].reach += correction(aim - current);
  pose[side].bend += adjust;
  return poseRig(rig, pose);
}
