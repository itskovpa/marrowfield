import { columnDot, compose, identity, rotate, transform } from '../geometry/frame.mjs';
import { rigidPart, skinTransform } from '../geometry/binding.mjs';
import { poseDigits, poseCarpus } from '../anatomy/digits.mjs';
import { spinePivot } from '../anatomy/spine.mjs';

// SOMA +X forward, +Y left, +Z up. Marrowfield +Z forward, +X left, +Y up.
const point = ([x,y,z]) => [y,z,x];
const minus = (a,b) => a.map((v,i) => v-b[i]);
const mirror = [-1,0,0,0, 0,1,0,0, 0,0,1,0];
const forward = [0,0,1], zero = [0,0,0];
const sole = .045; // Pinned MJCF heel depth below the ankle, metres.

function orientation([, , , w, z, x, y]) {
  const scale = 2 / (x*x + y*y + z*z + w*w);
  return [
    1-scale*(y*y+z*z), scale*(x*y-z*w), scale*(x*z+y*w), 0,
    scale*(y*x+z*w), 1-scale*(x*x+z*z), scale*(y*z-x*w), 0,
    scale*(z*x-y*w), scale*(z*y+x*w), 1-scale*(x*x+y*y), 0,
  ];
}

export function somaFrame(pose) {
  return attach(orientation(pose), zero, point(pose));
}

function attach(frame, local, world) {
  const delta = transform(frame, local, 0);
  for (let k = 0; k < 3; k++) frame[4*k+3] = world[k] - delta[k];
  return frame;
}

// Calibrate once in neutral body coordinates. The rank-one correction maps
// the authored bone vector to its physical offset, preserving cross sections.
// Every frame then uses only rigid motion of that fixed shape.
function link(basis, from, to, offset) {
  const span = minus(to, from), squared = span.reduce((s,v) => s+v*v, 0);
  const delta = minus(offset, transform(basis, span, 0));
  const shape = basis.slice();
  for (let i=0; i<3; i++) for (let j=0; j<3; j++) shape[i*4+j] += delta[i]*span[j]/squared;
  return { basis, shape, from };
}

export function toePivot(body, offset) {
  return [body.ankle[0], body.ankle[1] * (1 + offset[1]/sole), offset[2]];
}

// Keep the general-purpose rig reusable by other controllers. Each SOMA toe
// hinge carries all phalanges on its side, leaving metatarsals on the foot.
export function somaRig(rig) {
  const parts = rig.parts.map(part => /^toe-\d-[123]$/.test(part.bone)
    ? { ...part, frame: part.side+':toes' } : part);
  return { ...rig, parts, relaxCollar: true };
}

export function somaBinding(rig, bodies, rest, axes) {
  const { body, digits } = rig;
  if (rest?.length !== bodies.length) throw new Error('Rebuild SOMA data with neutral joint positions');
  const index = new Map(bodies.map((name,i) => [name,i]));
  const neutral = name => point(rest[index.get(name)]);
  const offset = (a,b) => minus(neutral(b),neutral(a));
  const { scale, shoulder, elbow, hip, knee, ankle } = body;
  const wrist = [0,-body.forearmM,0], socket = minus(shoulder,elbow);
  const armBind = rotate(forward, Math.atan2(socket[1],-socket[0]));
  const lowerBind = rotate(forward, Math.PI/2);
  const clavicle = [.024*scale, 1.444*scale, .077*scale];
  const unit = scale/1000;
  const spine = [
    ['Spine1',['L5','L4']], ['Spine2',['L3','L2']], ['Chest',['L1','chest']],
    ['Neck1',['C7','C6','C5','neck']], ['Neck2',['C4','C3']], ['Head',['C2','C1','head','jaw']],
  ].map(([name,keys]) => ({ name, keys, pivot: spinePivot(keys[0][0], +keys[0][1], unit) }));
  for (const [i,s] of spine.entries()) {
    const next = spine[i+1];
    if (next) s.link = link(identity, s.pivot, next.pivot, offset(s.name,next.name));
  }
  const sides = ['Left','Right'].map(side => {
    const prefix = side.toLowerCase()+':', reflect = side === 'Left' ? identity : mirror;
    const span = (a,b) => offset(side+a, side+b);
    const foot = reflect.slice();
    foot[5] = sole/ankle[1];
    const toeOffset = span('Foot','ToeBase');
    const toe = toePivot(body, toeOffset);
    // Keep the entire foot surface at its authored thickness. The MJCF
    // ankle sits lower inside it. Share that offset with the shin surface.
    const heel = [ankle[0],sole,ankle[2]];
    const toeline = heel.map((v,i) => v+toeOffset[i]);
    if (side === 'Right') toeline[0] = heel[0]-toeOffset[0];
    const shinSurface = span('Shin','Foot');
    shinSurface[1] += ankle[1]-sole;
    const controls = digits.flatMap(chain => chain.flatMap(link => link.controls.map(([name]) =>
      [name, axes.indexOf(side+':'+name)])));
    if (controls.some(([,i]) => i < 0)) throw new Error('Rebuild SOMA replay with physical fingers');
    return { side, prefix, reflect, controls, angles: {}, hipOffset: offset('Hips',side+'Leg'),
      shinSurface: link(reflect, knee, ankle, shinSurface),
      footSurface: { basis: reflect, shape: reflect, from: heel },
      toeSurface: { basis: reflect, shape: reflect, from: toeline },
      foot: { basis: reflect, shape: foot, from: ankle },
      toes: { basis: reflect, shape: foot, from: toe },
      girdle: link(reflect, clavicle, shoulder, span('Shoulder','Arm')),
      arm: link(compose(reflect,armBind), socket, zero, span('Arm','ForeArm')),
      lower: link(compose(reflect,lowerBind), zero, wrist, span('ForeArm','Hand')),
      thigh: link(reflect, hip, knee, span('Leg','Shin')),
      shin: link(reflect, knee, ankle, span('Shin','Foot')) };
  });
  const hipCenter = sides[0].hipOffset.map((v,i) => (v+sides[1].hipOffset[i])/2);
  const pelvis = link(identity,[0,hip[1],0],spine[0].pivot,minus(offset('Hips','Spine1'),hipCenter));

  return function bind({ pose, angle, palm, leftPalm }) {
    const source = name => pose[index.get(name)];
    const frame = name => orientation(source(name));
    const joint = name => point(source(name));
    function placed(name, { basis, shape, from }, pivot = joint(name)) {
      const rotation = frame(name);
      const result = attach(compose(rotation,shape), from, pivot);
      result[rigidPart] = attach(compose(rotation,basis), from, pivot);
      return result;
    }
    const root = attach(frame('Hips'),zero,joint('Hips'));
    const center = transform(root,hipCenter);
    const frames = { pelvis: placed('Hips',pelvis,center) };
    for (const s of spine) {
      const part = s.link ? placed(s.name,s.link) : attach(frame(s.name),s.pivot,joint(s.name));
      for (const key of s.keys) frames[key] = part;
    }
    // The tracker divides the neck at different heights from the authored
    // vertebrae. Skin follows rigid sections between the rib cage and skull.
    const rib = frames.chest;
    const chest = rib.map((v,i) => .6*v+.4*rib[rigidPart][i]);
    chest[rigidPart] = rib[rigidPart];
    rib[skinTransform] = chest;
    for (const [key, number, weight] of [['C5',5,.35],['C3',3,.7]]) {
      const pivot = spinePivot('C',number,unit);
      const base = transform(chest,pivot), top = transform(frames.head,pivot);
      const center = base.map((v,i) => v+weight*(top[i]-v));
      frames[key][skinTransform] = attach(frames[key][rigidPart].slice(),pivot,center);
    }
    for (const s of sides) {
      const { side, prefix, reflect } = s;
      for (const name of ['head','chest']) frames[prefix+name] = compose(frames[name],reflect);
      frames[prefix+'pelvis'] = attach(compose(root,reflect),hip,transform(root,s.hipOffset));
      frames[prefix+'girdle'] = placed(side+'Shoulder',s.girdle);
      // The inner deltoid joins the rib cage. Its outer bands already
      // blend progressively toward the upper arm in the skin weights.
      const shoulderSkin = compose(chest,reflect);
      shoulderSkin[rigidPart] = compose(chest[rigidPart],reflect);
      frames[prefix+'girdle'][skinTransform] = shoulderSkin;
      frames[prefix+'humerus'] = frames[prefix+'hinge'] = placed(side+'Arm',s.arm);
      frames[prefix+'ulna'] = placed(side+'ForeArm',s.lower);
      const hand = side+'Hand';
      const mount = side === 'Right' ? palm : leftPalm;
      const handRotation = mount ? orientation(mount) : frame(hand);
      const handFrame = attach(compose(compose(handRotation,reflect),lowerBind),wrist,joint(hand));
      frames[prefix+'hand'] = handFrame;
      // Resolve longitudinal rotation from the actual palm about the solved
      // forearm. Spread that turn along the radius, leaving the ulna and
      // both wrist endpoints in place. Flexion and deviation stay distal.
      const ulna = frames[prefix+'ulna'], rigid = ulna[rigidPart];
      const turn = Math.atan2(columnDot(rigid,0,handFrame,2), columnDot(rigid,2,handFrame,2));
      const twist = rotate([0,1,0],turn);
      const radius = compose(ulna,twist);
      radius[rigidPart] = compose(rigid,twist);
      frames[prefix+'radius'] = radius;
      poseCarpus(frames,prefix,wrist);
      for (const [name,i] of s.controls) s.angles[name] = angle[i];
      poseDigits(digits,frames,prefix,s.angles);
      frames[prefix+'thigh'] = placed(side+'Leg',s.thigh);
      frames[prefix+'shin'] = frames[prefix+'patella'] = placed(side+'Shin',s.shin);
      frames[prefix+'foot'] = placed(side+'Foot',s.foot);
      frames[prefix+'toes'] = placed(side+'ToeBase',s.toes);
      frames[prefix+'shin'][skinTransform] = placed(side+'Shin',s.shinSurface);
      frames[prefix+'foot'][skinTransform] = placed(side+'Foot',s.footSurface);
      frames[prefix+'toes'][skinTransform] = placed(side+'ToeBase',s.toeSurface);
    }
    return { segmentFrames: frames, mass: { x: center[0], y: center[1], z: center[2] },
      trail: [], feet: [], support: { hull: [], points: [] } };
  };
}
