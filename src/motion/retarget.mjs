import { columnDot, compose, identity, rotate, transform } from '../geometry/frame.mjs';
import { blend, dualQuaternion } from '../geometry/binding.mjs';
import { spinePivot } from '../anatomy/spine.mjs';
import { poseCarpus, poseDigits } from '../anatomy/digits.mjs';
import { gesture } from './gesture.mjs';
import { poseGirdle } from '../anatomy/girdle.mjs';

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

function axialMapper(scale, pitch) {
  const joints = [];
  const scratch = new Float64Array(8);
  const orientation = new Float64Array(12);
  const channels = ['root', 'lowerback', 'upperback', 'thorax', 'lowerneck', 'upperneck', 'head'];
  const samples = channels.map(() => new Float64Array(8));
  const correction = pitch ? rotate([1, 0, 0], pitch) : null;
  function chain(region, start, count) {
    for (let index = 1; index <= count; index++) {
      const position = start + 3 * index / count;
      const number = count + 1 - index;
      joints.push({ key: region + number, pivot: spinePivot(region, number, scale / 1000),
        first: samples[Math.floor(position)], second: samples[Math.ceil(position)], weight: position % 1 });
    }
  }
  chain('L', 0, 5);
  chain('C', 3, 7);
  return (source, frames) => {
    for (let index = 0; index < channels.length; index++) {
      const { frame } = source[channels[index]];
      dualQuaternion(correction && index > 3 ? compose(frame, correction) : frame, samples[index]);
    }
    let parent = frames.pelvis;
    for (const { key, pivot, first, second, weight } of joints) {
      blend(first, second, weight, scratch, orientation);
      parent = anchor(orientation, pivot, transform(parent, pivot));
      frames[key] = parent;
    }
    frames.chest = frames.L1;
    frames.neck = frames.C5;
    frames.head = frames.jaw = frames.C1;
  };
}

export function retargetCmu({ body, digits }, { bones, pose, headPitchRad = 0, action }) {
  const { shoulder, elbow, forearmM, hip, knee, ankle, scale } = body;
  const pelvis = [0, hip[1], 0], wrist = [0, -forearmM, 0];
  const upper = difference(shoulder, elbow);
  const origin = center(pose(0));
  origin[1] = 0;
  const ratio = (hip[1] - ankle[1]) / (bones.get('lfemur').length + bones.get('ltibia').length);
  const mapSpine = axialMapper(scale, headPitchRad);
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
  return (source, overrides) => {
    const target = difference(center(source), origin).map(value => value * ratio);
    const frames = { pelvis: anchor(source.root.frame, pelvis, target) };
    mapSpine(source, frames);
    for (const side of sides) {
      const key = side.side + ':';
      const orient = (bone, basis) => compose(source[side.prefix + bone].frame, basis);
      for (const name of ['pelvis', 'chest', 'head']) frames[key + name] = compose(frames[name], side.mirror);
      const orientation = orient('humerus', side.humerus);
      poseGirdle(frames, key, body, orientation);
      const humerus = anchor(orientation, upper, transform(frames[key + 'girdle'], shoulder));
      frames[key + 'humerus'] = frames[key + 'hinge'] = humerus;
      frames[key + 'ulna'] = anchor(orient('radius', side.arm), zero, transform(humerus, zero));
      const radius = anchor(orient('wrist', side.hand), zero, transform(humerus, zero));
      frames[key + 'radius'] = radius;
      const hand = frames[key + 'hand'] = anchor(orient('hand', side.hand), wrist, transform(radius, wrist));
      poseCarpus(frames, key, wrist);
      const thumb = source[side.prefix + 'thumb'];
      const shape = gesture(action, side.side, source.root.index ?? 0, {
        bend: (1 - columnDot(humerus, 1, frames[key + 'ulna'], 1)) / 2,
        extension: columnDot(radius, 2, hand, 1),
        lift: Math.min(1, Math.max(0, 1 - columnDot(frames.chest, 1, humerus, 1))),
        thumb: thumb ? columnDot(hand, 2, thumb.frame, 1) : 0,
      });
      poseDigits(digits, frames, key, Object.assign(shape, overrides?.[side.side]));
      const thigh = anchor(orient('femur', side.thigh), hip, transform(frames[key + 'pelvis'], hip));
      const shin = anchor(orient('tibia', side.shin), knee, transform(thigh, knee));
      frames[key + 'thigh'] = frames[key + 'patella'] = thigh;
      frames[key + 'shin'] = shin;
      frames[key + 'foot'] = anchor(orient('foot', side.leg), ankle, transform(shin, ankle));
    }
    return frames;
  };
}
