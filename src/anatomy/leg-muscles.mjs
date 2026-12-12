import { attach } from '../geometry/attachment.mjs';
import { compileRoute } from '../physics/route.mjs';
import { createMuscle } from '../physics/muscle.mjs';

const capacities = {
  iliacus: [1065, 100, 100], glut_max1: [570.82, 142, 125], glut_max2: [819, 147, 127], glut_max3: [549.90, 144, 145],
  bifemsh: [740.09, 173, 89], bifemlh: [896, 109, 326], semimem: [1244.11, 80, 359], rect_fem: [1164.55, 114, 310],
  vas_med: [1289.08, 89, 126], vas_int: [1363.13, 87, 136], vas_lat: [1863.88, 84, 157],
  med_gas: [1489.92, 60, 390], lat_gas: [676.35, 64, 380], soleus: [3216.49, 50, 250], tib_ant: [901.56, 98, 223],
};

export function routeLeg(body, bones, chains) {
  const [hip, knee, ankle] = chains;
  const { side } = hip;
  hip.owners.push('L4');
  const mm = body.scale / 1000, height = body.kneeHeightM / mm;
  const footScale = body.footM / (250 * mm);
  const thigh = fraction => height + (905 - height) * fraction;
  const calf = fraction => 76 + (height - 76) * fraction;
  const joints = new Map();
  function connect(parent, child, index, ratio = 1) {
    joints.set(`${side}:${parent}/${side}:${child}`, { hinge: chains[index].hinge, index, ratio });
  }
  connect('pelvis', 'thigh', 0);
  connect('thigh', 'shin', 1);
  connect('thigh', 'patella', 1, 0.5);
  connect('patella', 'shin', 1, 0.5);
  connect('shin', 'foot', 2);
  const guide = (frame, across, up, forward) => ({ frame: `${side}:${frame}`, point: [across * mm, up * mm, forward * mm] });
  function anchor(id, across, up, forward) {
    const bone = bones.get(id);
    const node = guide(bone.frame, across, up, forward);
    return { ...node, ...attach(bone, node.point) };
  }
  function add(owner, source, name, radius, belly, ...nodes) {
    const path = compileRoute(nodes, joints, belly);
    const [force, fiber, tendon] = capacities[source];
    const muscle = createMuscle(path, force * body.scale ** 2, radius * mm, 0,
      { activationS: 0.01, deactivationS: 0.04, fiberFraction: fiber / (fiber + tendon) });
    const { start, end } = path.belly;
    muscle.bellyM = 0.82 * Math.hypot(...end.point.map((value, axis) => value - start.point[axis]));
    owner.muscles.push({ ...muscle, name, source, origin: nodes[0], insertion: nodes.at(-1), anchors: nodes.filter(node => node.bone) });
  }
  add(hip, 'iliacus', 'Iliacus', 17, 1, anchor('hip', 104, 1010, 29), guide('pelvis', 102, 966, 45),
    guide('thigh', 99, 850, 23), anchor('femur', 114, 847, -12));
  for (const [head, across, up, depth, width, end] of [
    [1, 117, 994, -69, 17, 857], [2, 91, 957, -76, 20, 815], [3, 64, 904, -71, 18, 773],
  ]) {
    add(hip, `glut_max${head}`, `Gluteus maximus ${head}`, width, 1, anchor('hip', across, up, depth),
      guide('pelvis', across, up, depth), guide('thigh', 147, end, -37), anchor('femur', 148, end, -20));
  }
  const lateral = guide('thigh', 119, height + 27, -30);
  const fibular = [guide('shin', 125, height - 31, -27), anchor('fibula', 128, height - 55, -22)];
  add(knee, 'bifemsh', 'Biceps femoris · short', 13, 1, anchor('femur', 134, thigh(0.52), -18),
    guide('thigh', 144, thigh(0.5), -21), lateral, ...fibular);
  add(knee, 'bifemlh', 'Biceps femoris · long', 17, 1, anchor('hip', 69, 846, -52),
    guide('thigh', 103, thigh(0.78), -57), lateral, ...fibular);
  add(knee, 'semimem', 'Semimembranosus', 16, 2, anchor('hip', 53, 843, -52), guide('pelvis', 55, 824, -41),
    guide('thigh', 79, thigh(0.77), -42), guide('thigh', 78, height + 29, -32),
    guide('shin', 73, height - 32, -28), anchor('tibia', 71, height - 51, -28));
  for (const [source, name, across, forward, width, start, patellar] of [
    ['rect_fem', 'Rectus femoris', 109, 37, 16, 0.84, 94], ['vas_med', 'Vastus medialis', 74, 34, 17, 0.52, 86],
    ['vas_int', 'Vastus intermedius', 111, 34, 13, 0.55, 94], ['vas_lat', 'Vastus lateralis', 142, 30, 18, 0.58, 102],
  ]) {
    const origin = source === 'rect_fem' ? anchor('hip', 114, 948, 50) : anchor('femur', across, thigh(start), forward);
    add(knee, source, name, width, 1, origin, guide('thigh', across, thigh(start), forward),
      guide('thigh', patellar + 0.45 * (across - 105), height + 62, 42), anchor('patella', patellar, height + 33, 42),
      { ...anchor('patella', 94, height - 20, 42), bridge: true }, anchor('tibia', 93, height - 62, 32));
  }
  const achilles = [guide('shin', 101, 105, -32), anchor('calcaneus', 101, 38, -51 * footScale)];
  for (const [source, name, across, width] of [['med_gas', 'Medial gastrocnemius', 78, 17], ['lat_gas', 'Lateral gastrocnemius', 118, 15]]) {
    add(ankle, source, name, width, 2, anchor('femur', across, height + 25, -33),
      guide('thigh', across, height + 15, -29), guide('shin', across, height - 40, -34),
      guide('shin', across, calf(0.44), -39), ...achilles);
  }
  add(ankle, 'soleus', 'Soleus', 17, 1, anchor('tibia', 97, calf(0.71), -24),
    guide('shin', 98, calf(0.7), -30), guide('shin', 99, calf(0.25), -29), ...achilles);
  add(ankle, 'tib_ant', 'Tibialis anterior', 9, 1, anchor('tibia', 111, calf(0.72), 18),
    guide('shin', 114, calf(0.71), 18), guide('shin', 106, 120, 20), guide('shin', 90, 82, 22),
    anchor('medial-cuneiform', 68, 51, 79 * footScale));
}
