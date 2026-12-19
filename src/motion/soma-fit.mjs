import { transform } from '../geometry/frame.mjs';
import { spinePivot } from '../anatomy/spine.mjs';

// Compare homologous pivots in world metres. Do not realign either rig or
// subtract the difference in sole height. Multi-axis carriers count once.
export function somaFit(body, bodies) {
  const { shoulder, elbow, forearmM, hip, knee, ankle } = body;
  const sites = [
    ['shoulder', 'Arm', 'humerus', shoulder.map((x, i) => x - elbow[i])],
    ['elbow', 'ForeArm', 'ulna', [0, 0, 0]],
    ['wrist', 'Hand', 'hand', [0, -forearmM, 0]],
    ['hip', 'Leg', 'thigh', hip],
    ['knee', 'Shin', 'shin', knee],
    ['ankle', 'Foot', 'foot', ankle],
  ];
  const joints = ['Left', 'Right'].flatMap(side => sites.map(([label, bone, key, local]) => ({
    name: side + ' ' + label, index: bodies.indexOf(side + bone), key: side.toLowerCase() + ':' + key, local,
  })));
  // First Marrowfield pivot driven by each of the six SOMA axial bodies.
  for (const [name, bone, key] of [
    ['Lumbar · L5', 'Spine1', 'L5'], ['Lumbar · L3', 'Spine2', 'L3'], ['Chest · L1', 'Chest', 'L1'],
    ['Neck · C7', 'Neck1', 'C7'], ['Neck · C4', 'Neck2', 'C4'], ['Head · C2', 'Head', 'C2'],
  ]) {
    joints.push({ name, index: bodies.indexOf(bone), key, local: spinePivot(key[0], +key[1], body.scale/1000) });
  }
  if (joints.some(j => j.index < 0)) throw new Error('Missing SOMA landmark');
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
