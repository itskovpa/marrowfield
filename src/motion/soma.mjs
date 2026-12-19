import { compose, identity, rotate, transform } from '../geometry/frame.mjs';
import { poseDigits, poseCarpus } from '../anatomy/digits.mjs';
import { spinePivot } from '../anatomy/spine.mjs';
import { handShape } from './gesture.mjs';

// SOMA +X forward, +Y left, +Z up. Marrowfield +Z forward, +X left, +Y up.
// A cyclic basis change preserves handedness. Quaternions are MuJoCo wxyz.
function orientation([, , , w, z, x, y]) {
  const scale = 2 / (x*x + y*y + z*z + w*w);
  return [
    1-scale*(y*y+z*z), scale*(x*y-z*w), scale*(x*z+y*w), 0,
    scale*(y*x+z*w), 1-scale*(x*x+z*z), scale*(y*z-x*w), 0,
    scale*(z*x-y*w), scale*(z*y+x*w), 1-scale*(x*x+y*y), 0,
  ];
}

function attach(frame, local, world) {
  const delta = transform(frame, local, 0);
  for (let k = 0; k < 3; k++) frame[4*k+3] = world[k] - delta[k];
  return frame;
}

const mirror = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const forward = [0, 0, 1];
const relaxed = handShape(.24);

export function somaBinding({ body, digits }, bodies) {
  const index = new Map(bodies.map((name, i) => [name, i]));
  const { scale, shoulder, elbow, hip, knee, ankle } = body;
  const wrist = [0, -body.forearmM, 0], zero = [0, 0, 0];
  const armBind = rotate(forward, Math.atan2(shoulder[1] - elbow[1], elbow[0] - shoulder[0]));
  const lowerBind = rotate(forward, Math.PI / 2);
  // Match limb lengths without stretching bones. Preserve root travel in metres.
  const length = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  // Sagittal offsets from the pinned MJCF. Both segments slope backward at rest.
  const upper = [.4322, .008], lowerLeg = [.4216, .0348];
  const legScale = (length(hip, knee) + length(knee, ankle)) / (Math.hypot(...upper) + Math.hypot(...lowerLeg));
  const thighBind = rotate(forward, Math.atan2(hip[0] - knee[0], hip[1] - knee[1]));
  const shinBind = rotate(forward, Math.atan2(knee[0] - ankle[0], knee[1] - ankle[1]));
  const upperRest = compose(rotate([1,0,0], Math.atan2(upper[1], upper[0])), thighBind);
  const lowerRest = compose(rotate([1,0,0], Math.atan2(lowerLeg[1], lowerLeg[0])), shinBind);
  const unit = scale / 1000;
  return function bind({ pose }) {
    const source = name => pose[index.get(name)];
    const frame = name => orientation(source(name));
    const a = source('LeftLeg'), b = source('RightLeg');
    const center = [(a[1]+b[1])/2, (a[2]+b[2])/2 * legScale + ankle[1] - .045 * legScale, (a[0]+b[0])/2];
    const frames = { pelvis: attach(frame('Hips'), [0, hip[1], 0], center) };
    let parent = frames.pelvis;
    for (const [region, chain] of [['L', ['Spine1','Spine1','Spine2','Spine2','Chest']],
      ['C', ['Neck1','Neck1','Neck1','Neck2','Neck2','Head','Head']]]) {
      for (let j = 0; j < chain.length; j++) {
        const n = chain.length - j, pivot = spinePivot(region, n, unit);
        parent = frames[region + n] = attach(frame(chain[j]), pivot, transform(parent, pivot));
      }
    }
    frames.chest = frames.L1;
    frames.neck = frames.C5;
    frames.head = frames.jaw = frames.C1;
    for (const side of ['Left', 'Right']) {
      const prefix = side.toLowerCase() + ':', reflect = side === 'Left' ? identity : mirror;
      const limb = name => compose(frame(side + name), reflect);
      for (const name of ['head','chest','pelvis']) frames[prefix + name] = compose(frames[name], reflect);
      const clavicle = [.024*scale, 1.444*scale, .077*scale];
      const girdle = frames[prefix+'girdle'] = attach(limb('Shoulder'), clavicle, transform(frames[prefix+'chest'], clavicle));
      const arm = compose(limb('Arm'), armBind);
      // Marrowfield's entire arm mesh uses the elbow as its bind origin.
      attach(arm, shoulder, transform(girdle, shoulder));
      const joint = transform(arm, elbow);
      frames[prefix+'humerus'] = frames[prefix+'hinge'] = attach(arm, zero, joint);
      const lower = attach(compose(limb('ForeArm'), lowerBind), zero, joint);
      frames[prefix+'ulna'] = frames[prefix+'radius'] = lower;
      frames[prefix+'hand'] = attach(compose(limb('Hand'), lowerBind), wrist, transform(lower, wrist));
      poseCarpus(frames, prefix, wrist);
      poseDigits(digits, frames, prefix, relaxed);
      const thigh = compose(limb('Leg'), upperRest);
      frames[prefix+'thigh'] = attach(thigh, hip, transform(frames[prefix+'pelvis'], hip));
      const shin = compose(limb('Shin'), lowerRest);
      frames[prefix+'shin'] = frames[prefix+'patella'] = attach(shin, knee, transform(thigh, knee));
      frames[prefix+'foot'] = attach(limb('Foot'), ankle, transform(shin, ankle));
    }
    return { segmentFrames: frames, mass: { x: center[0], y: center[1], z: center[2] },
      trail: [], feet: [], support: { hull: [], points: [] } };
  };
}
