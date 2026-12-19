import { transform } from '../geometry/frame.mjs';
import { spinePivot } from '../anatomy/spine.mjs';
import { toePivot } from './soma.mjs';

// Compare homologous pivots in world metres. Do not realign either rig or
// subtract the difference in sole height. Multi-axis carriers count once.
export function somaFit(body, bodies, rest) {
  const { shoulder, forearmM, hip, knee, ankle } = body;
  // Measure from the preceding bone's distal end so a faulty length or
  // orientation is observable even when the child pivot was bound exactly.
  const sites = [
    ['shoulder', 'Arm', 'girdle', shoulder],
    ['elbow', 'ForeArm', 'humerus', [0, 0, 0]],
    ['wrist', 'Hand', 'radius', [0, -forearmM, 0]],
    ['hip', 'Leg', 'pelvis', hip],
    ['knee', 'Shin', 'thigh', knee],
    ['ankle', 'Foot', 'shin', ankle],
  ];
  const joints = ['Left', 'Right'].flatMap(side => sites.map(([label, bone, key, local]) => ({
    name: side + ' ' + label, index: bodies.indexOf(side + bone), key: side.toLowerCase() + ':' + key, local,
  })));
  // First Marrowfield pivot driven by each of the six SOMA axial bodies.
  for (const [name, bone, key, pivot] of [
    ['Lumbar · L5', 'Spine1', 'pelvis', 'L5'], ['Lumbar · L3', 'Spine2', 'L5', 'L3'],
    ['Chest · L1', 'Chest', 'L3', 'L1'], ['Neck · C7', 'Neck1', 'L1', 'C7'],
    ['Neck · C4', 'Neck2', 'C7', 'C4'], ['Head · C2', 'Head', 'C4', 'C2'],
  ]) {
    joints.push({ name, index: bodies.indexOf(bone), key, local: spinePivot(pivot[0], +pivot[1], body.scale/1000) });
  }
  if (joints.some(j => j.index < 0)) throw new Error('Missing SOMA landmark');
  for (const side of ['Left','Right']) {
    const prefix = side.toLowerCase()+':';
    const index = bodies.indexOf(side+'ToeBase'), foot = bodies.indexOf(side+'Foot');
    if (index < 0 || !bodies.includes(side+'Shoulder')) throw new Error('Missing SOMA landmark');
    const [z,x,y] = rest[index].map((v,k) => v-rest[foot][k]);
    joints.push({ name: side+' clavicle', index: bodies.indexOf(side+'Shoulder'), key: prefix+'girdle',
      local: [.024,1.444,.077].map(v => v*body.scale) });
    joints.push({ name: side+' toes', index, key: prefix+'foot', local: toePivot(body,[x,y,z]) });
  }
  function measure({ pose }, { segmentFrames }) {
    let worst = 0, sum = 0;
    for (const [i, joint] of joints.entries()) {
      const [x, y, z] = pose[joint.index];
      joint.soma = [y, z, x];
      joint.rig = transform(segmentFrames[joint.key], joint.local);
      const [a, b, c] = joint.rig;
      joint.distance = Math.hypot(a-y, b-z, c-x);
      if (joint.distance > joints[worst].distance) worst = i;
      sum += joint.distance;
    }
    return { joints, mean: sum / joints.length, worst };
  }
  return { joints, measure };
}
