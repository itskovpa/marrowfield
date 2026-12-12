function footBones(region, stretch) {
  const tarsal = region('Tarsals', 'foot', true);
  const joint = (name, across, height, depth, width, rise, length) => {
    const point = [across, height, depth * stretch];
    const mesh = tarsal(name.toLowerCase().replaceAll(' ', '-'), name, [['Center', point]]);
    mesh.oval(point, width, rise, length * stretch, 16);
    return mesh;
  };
  joint('Talus', 98, 56, 5, 19, 16, 24);
  const heel = joint('Calcaneus', 102, 22, -15, 20, 17, 42);
  heel.oval([101, 23, -35 * stretch], 17, 16, 22 * stretch, 16);
  joint('Navicular', 82, 45, 50, 23, 12, 16);
  joint('Cuboid', 122, 28, 48, 14, 14, 22);
  joint('Medial cuneiform', 67, 37, 80, 11, 13, 16);
  joint('Intermediate cuneiform', 87, 40, 77, 8, 12, 11);
  joint('Lateral cuneiform', 105, 34, 76, 9, 12, 12);
  const digits = ['Great toe', 'Second toe', 'Third toe', 'Fourth toe', 'Little toe'];
  const segments = ['Metatarsal', 'Proximal phalanx', 'Middle phalanx', 'Distal phalanx'];
  for (const [index, digit] of digits.entries()) {
    const head = 57 + 21 * index;
    const distance = [145, 148, 143, 135, 125][index];
    const points = [[[67, 87, 105, 120, 136][index], [34, 38, 32, 27, 21][index], [97, 90, 90, 84, 68][index]],
      [head, 14, distance], [head + 2, 15, distance + (index ? 21 : 27)]];
    if (index) points.push([head + 1, 13, distance + 34]);
    points.push([head - 1, 10, [193, 192, 186, 177, 169][index]]);
    for (const point of points) point[2] *= stretch;
    for (let bone = 0; bone < points.length - 1; bone++) {
      const start = points[bone], end = points[bone + 1];
      const segment = !index && bone === 2 ? 3 : bone;
      const mesh = region(digit, 'foot', true)(`toe-${index + 1}-${segment}`, segments[segment],
        [['Base', start], ['Head', end]]);
      const radius = [5.1, 4.1, 3.3, 3][bone] * (index ? 1 : 1.33);
      mesh.shaft([start[0], start[1], start[2] + 1.6], [end[0], end[1], end[2] - (bone ? 1 : 4)], radius, 12);
    }
  }
}

export function legBones(region, body) {
  const unit = body.scale / 1000;
  const height = body.kneeHeightM / unit;
  const length = 905 - height;
  const leg = region('Leg', 'thigh', true);
  const femur = leg('femur', 'Femur', [['Femoral head', [105, 905, 0]], ['Greater trochanter', [149, 893, -7]],
    ['Medial condyle', [75, height, 0]], ['Lateral condyle', [114, height, 0]]]);
  femur.oval([105, 905, 0], 22, 22, 22, 24);
  femur.sweep([[105, 905, 0], [129, 885, -2], [142, 868, -3]], [15, 14, 19], 16);
  femur.oval([148, 884, -8], 15, 23, 15, 16);
  femur.oval([127, 851, -14], 9, 12, 10, 12);
  femur.profile([[145, 887, -3, 11, 11], [142, 864, -2, 20, 17], [136, 831, 2, 15, 14],
    [125, height + length * 0.66, 8, 14, 14], [114, height + length * 0.45, 11, 13, 14],
    [102, height + length * 0.24, 9, 15, 15], [97, height + 65, 8, 18, 19],
    [94, height + 34, 9, 28, 21], [94, height + 16, 8, 37, 21], [94, height + 2, 12, 30, 17]], 20);
  for (const across of [75, 113]) femur.oval([across, height, 0], 19, 23, 23, 20);
  leg('patella', 'Patella', [['Base', [94, height + 27, 42]], ['Apex', [94, height - 14, 41]]], 'patella')
    .profile([[94, height + 27, 40, 12, 5], [94, height + 17, 41, 20, 10],
      [94, height + 4, 41, 18, 9], [94, height - 14, 41, 4, 3]]);
  const tibia = leg('tibia', 'Tibia', [['Plateau', [94, height - 25, 0]], ['Tibial tuberosity', [93, height - 62, 24]],
    ['Medial malleolus', [78, 65, 0]]], 'shin');
  tibia.profile([[94, height - 25, 4, 34, 20], [94, height - 34, 3, 35, 22], [91, height - 50, 2, 28, 21],
    [88, height - 78, 3, 16, 17], [89, height * 0.69, 3, 12, 15], [90, height * 0.48, 2, 10, 12],
    [94, 135, 0, 12, 12], [95, 98, 0, 18, 17], [95, 82, 0, 19, 16]], 18);
  tibia.oval([93, height - 62, 19], 9, 17, 7);
  tibia.oval([78, 75, 0], 5, 12, 9);
  const fibula = leg('fibula', 'Fibula', [['Head', [128, height - 55, -8]], ['Lateral malleolus', [121, 57, -1]]], 'shin');
  fibula.sweep([[128, height - 48, -8], [128, height - 58, -8], [122, height - 83, -7], [118, height * 0.65, -7],
    [116, height * 0.43, -6], [118, 117, -5], [123, 80, -3], [123, 65, -2], [121, 57, -1]],
  [6, 9, 6, 5, 4.8, 5.8, 7, 8, 4], 14);
  footBones(region, body.footM / (250 * unit));
}
