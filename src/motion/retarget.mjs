import { compose, identity, rotate, transform } from '../geometry/frame.mjs';

const zero = [0, 0, 0];
const reflection = [-1, ...identity.slice(1)];
const roll = angle => rotate([0, 0, 1], angle);
const difference = (first, second) => first.map((value, axis) => value - second[axis]);
const center = source => source.lhipjoint.end.map((value, axis) => (value + source.rhipjoint.end[axis]) / 2);

function anchor(frame, local, world) {
  const result = frame.slice();
  const offset = difference(world, transform(frame, local, 0));
  for (let axis = 0; axis < 3; axis++) result[4 * axis + 3] = offset[axis];
  return result;
}

export function retargetCmu({ body }, { bones, pose }) {
  const { shoulder, elbow, forearmM, hip, knee, ankle, scale } = body;
  const pelvis = [0, hip[1], 0], wrist = [0, -forearmM, 0];
  const upper = difference(shoulder, elbow);
  const origin = center(pose(0));
  origin[1] = 0;
  const ratio = (hip[1] - ankle[1]) / (bones.get('lfemur').length + bones.get('ltibia').length);
  const sides = ['left', 'right'].map(side => {
    const prefix = side[0], sign = side === 'left' ? 1 : -1;
    const mirror = sign === 1 ? identity : reflection;
    const arm = compose(bones.get(prefix + 'humerus').basis, rotate([0, 1, 0], Math.PI));
    const leg = bones.get(prefix + 'femur').basis;
    const hand = compose(roll(sign * Math.PI / 2), rotate([0, 1, 0], -sign * Math.PI / 2));
    const align = ([across, up]) => roll(-sign * Math.atan2(across, -up));
    return { side, prefix, mirror, arm: compose(arm, mirror), hand: compose(hand, mirror), leg: compose(leg, mirror),
      humerus: compose(arm, compose(align(difference(elbow, shoulder)), mirror)),
      thigh: compose(leg, compose(align(difference(knee, hip)), mirror)),
      shin: compose(leg, compose(align(difference(ankle, knee)), mirror)) };
  });
  return source => {
    const target = difference(center(source), origin).map(value => value * ratio);
    const frames = { pelvis: anchor(source.root.frame, pelvis, target) };
    let parent = frames.pelvis;
    for (const [region, chain] of [['L', ['lowerback', 'lowerback', 'upperback', 'upperback', 'thorax']],
      ['C', ['lowerneck', 'lowerneck', 'lowerneck', 'upperneck', 'upperneck', 'head', 'head']]]) {
      for (const [index, bone] of chain.entries()) {
        const number = chain.length - index;
        const pivot = (region === 'L' ? [0, 1196 - number * 33, -30] : [0, 1589 - number * 15, -34])
          .map(value => value * scale / 1000);
        parent = anchor(source[bone].frame, pivot, transform(parent, pivot));
        frames[region + number] = parent;
      }
    }
    frames.chest = frames.L1;
    frames.neck = frames.C5;
    frames.head = frames.jaw = frames.C1;
    for (const side of sides) {
      const key = side.side + ':';
      const orient = (bone, basis) => compose(source[side.prefix + bone].frame, basis);
      for (const name of ['pelvis', 'chest', 'head']) frames[key + name] = compose(frames[name], side.mirror);
      const humerus = anchor(orient('humerus', side.humerus), upper, transform(frames[key + 'chest'], shoulder));
      frames[key + 'humerus'] = frames[key + 'hinge'] = humerus;
      frames[key + 'ulna'] = anchor(orient('radius', side.arm), zero, transform(humerus, zero));
      const radius = anchor(orient('wrist', side.hand), zero, transform(humerus, zero));
      frames[key + 'radius'] = radius;
      frames[key + 'hand'] = anchor(orient('hand', side.hand), wrist, transform(radius, wrist));
      const thigh = anchor(orient('femur', side.thigh), hip, transform(frames[key + 'pelvis'], hip));
      const shin = anchor(orient('tibia', side.shin), knee, transform(thigh, knee));
      frames[key + 'thigh'] = frames[key + 'patella'] = thigh;
      frames[key + 'shin'] = shin;
      frames[key + 'foot'] = anchor(orient('foot', side.leg), ankle, transform(shin, ankle));
    }
    return frames;
  };
}
