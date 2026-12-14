export function axialMuscles(add, { span, rise }) {
  const face = add('head'), neck = add('neck'), chest = add('chest'), back = add('back'), core = add('abdomen');
  face('Masseter', ['zygomatic', 59, 1617, 57], ['mandible', 54, 1594, 47, 10], ['mandible', 49, 1570, 40]);
  for (const depth of [6, 25, 44]) {
    face('Temporalis', ['parietal', 71, 1689, depth], ['temporal', 68, 1650, depth, 6], ['mandible', 48, 1606, 48]);
  }
  face('Medial pterygoid', ['sphenoid', 28, 1624, 44], ['mandible', 35, 1593, 40, 8], ['mandible', 40, 1575, 37]);
  face('Lateral pterygoid', ['sphenoid', 26, 1625, 46], ['temporal', 39, 1616, 33, 5], ['mandible', 50, 1610, 22]);
  neck('Digastric', ['temporal', 53, 1601, 0], ['hyoid', 25, 1547, 25, 5], ['hyoid', 12, 1510, 33, 2],
    ['mandible', 12, 1539, 60, 6], ['mandible', 9, 1557, 88]);
  neck('Sternohyoid', ['sternum', 12, 1445, 77], ['C7', 10, 1473, 54, 6], ['hyoid', 11, 1508, 34]);
  neck('Omohyoid', ['scapula', 96, 1458, -68], ['clavicle', 67, 1447, 26, 4], ['C7', 30, 1474, 33, 5], ['hyoid', 22, 1510, 27]);
  neck('Mylohyoid', ['mandible', 35, 1563, 69], ['mandible', 21, 1547, 39, 8], ['hyoid', 11, 1509, 28]);
  neck('Geniohyoid', ['mandible', 9, 1558, 87], ['mandible', 7, 1545, 51, 5], ['hyoid', 7, 1511, 34]);
  neck('Longus capitis', ['C5', 15, 1522, -15], ['C2', 12, 1566, 7, 8], ['occipital', 13, 1610, 8]);
  for (const clavicular of [false, true]) {
    neck('Sternocleidomastoid', clavicular ? ['clavicle', 51, 1448, 78] : ['sternum', 14, 1444, 82],
      ['C7', clavicular ? 34 : 21, 1495, 31, 7], ['C3', clavicular ? 34 : 28, 1544, 12, 7], ['temporal', 49, 1605, 1]);
  }
  neck('Splenius capitis', ['T3', 8, 1420, -89], ['C7', 21, 1489, -73, 12], ['C3', 25, 1545, -33, 8], ['temporal', 45, 1607, -2]);
  neck('Semispinalis capitis', ['T5', 21, 1370, -67], ['C7', 15, 1480, -69, 10], ['C2', 13, 1563, -34, 8], ['occipital', 15, 1612, -34]);
  neck('Levator scapulae', ['C1', 18, 1580, -10], ['C5', 37, 1519, -37, 9], ['scapula', 73, 1458, -79]);
  for (const [name, vertebra, rib, depth] of [['Anterior scalene', 'C4', 1, 8], ['Middle scalene', 'C3', 1, -8], ['Posterior scalene', 'C5', 2, -23]]) {
    neck(name, [vertebra, 19, 1540, -18], ['C7', 40, 1484, depth, 7], [`rib-${rib}`, 75, 1415, depth]);
  }
  const arm = (height, across, depth, width) => ['humerus', -74 * height + across, rise * height, depth, width];
  for (let row = 0; row < 7; row++) {
    const height = 1450 - row * 26;
    chest('Pectoralis major', row < 2 ? ['clavicle', 45 + row * 43, 1450, 76] : ['sternum', 15, height, 119],
      ...(row >= 2 ? [['sternum', 36, height, 111 + (row - 2) * 2, 14]] : []),
      ['sternum', 64, height - 12, 85 + 24 * Math.sin(row * 0.46), 16],
      ['clavicle', span * 0.66, 1423 - 15 * row, 63 + 13 * Math.sin(row * 0.46), 15],
      arm(0.87 - 0.014 * row, -19, 39, 9), arm(0.73 + 0.012 * row, 0, 22));
  }
  for (const rib of [3, 4, 5]) chest('Pectoralis minor', [`rib-${rib}`, 55, 1440 - rib * 28, 95],
    ['sternum', 93, 1417 - rib * 7, 54, 8], ['scapula', span - 45, 1449, 23]);
  chest('Subclavius', ['rib-1', 37, 1422, 58], ['clavicle', 73, 1438, 71, 6], ['clavicle', span * 0.63, 1450, 61]);
  for (let rib = 1; rib <= 8; rib++) {
    const height = 1465 - rib * 27, outer = 90 + Math.min(64, 10 * rib);
    chest('Serratus anterior', [`rib-${rib}`, outer - 14, height, 50], [`rib-${rib}`, outer, height + 12, 10, 10],
      [`rib-${rib}`, outer - 13, height + 23, -38, 10], ['scapula', 77, 1460 - rib * 21, -90]);
  }
  for (let rib = 1; rib < 12; rib++) {
    const height = 1447 - rib * 25, outer = [0, 72, 96, 112, 125, 134, 142, 146, 148, 148, 144, 136][rib];
    chest('External intercostals', [`rib-${rib}`, outer, height, -23], [`rib-${rib}`, outer, height - 13, -9, 8],
      [`rib-${rib + 1}`, outer, height - 24, 5]);
    if (rib >= 3 && rib <= 9) {
      const start = 1373 - 27 * (rib - 3);
      const front = 94 - 2 * (rib - 6) ** 2;
      chest('Internal intercostals', [`rib-${rib}`, 80, start, front], [`rib-${rib}`, 103, start - 9, front - 21, 9],
        [`rib-${rib + 1}`, 125, start - 16, front - 45]);
      chest('External intercostals', [`rib-${rib}`, 137, start + 7, front - 55], [`rib-${rib}`, 125, start - 3, front - 47, 10],
        [`rib-${rib + 1}`, 103, start - 21, front - 19]);
    }
  }
  for (const [origin, level, height, depth] of [['occipital', 1614, 1490, -45], ['C6', 1506, 1469, -67],
    ['T2', 1448, 1440, -88], ['T4', 1400, 1412, -100], ['T7', 1328, 1379, -108], ['T10', 1256, 1344, -108], ['T12', 1208, 1314, -100]]) {
    const upper = level > 1450;
    back('Trapezius', [origin, 8, level, origin === 'occipital' ? -36 : -90], ...(origin === 'occipital' ? [['C5', 21, 1527, -43, 8]] : []),
      ['T1', upper ? 73 : 45, height, depth, upper ? 13 : 17],
      ['scapula', upper ? span * 0.72 : 93, upper ? 1474 : (height + 1428) / 2, upper ? -39 : -94, 13],
      upper ? ['clavicle', span - 29, 1470, 12] : ['scapula', span - 76, 1440, -78]);
  }
  for (const [origin, height] of [['T1', 1460], ['T3', 1410], ['T5', 1360]]) {
    back(origin === 'T1' ? 'Rhomboid minor' : 'Rhomboid major', [origin, 5, height, -96],
      ['T3', 41, height - 28, -87, 12], ['scapula', 70, height - 53, -90]);
  }
  for (let strip = 0; strip < 5; strip++) {
    const height = 1038 + 50 * strip;
    back('Latissimus dorsi', [strip < 2 ? 'hip' : ['L3', 'L1', 'T11'][strip - 2], strip < 2 ? 110 : 14, height, -89],
      ['L1', 97 - 10 * strip, 1140 + strip * 33, -50 - 11 * strip, 15],
      ['T7', 127 - 8 * strip, 1260 + strip * 26, -39 - strip * 12, 15],
      ['scapula', span - 39, 1360 + 10 * strip, -33, 12], arm(0.83, -19, 10));
  }
  for (const [name, across] of [['Longissimus thoracis', 33], ['Iliocostalis lumborum', 66]]) {
    back(name, ['hip', 70, 1026, -85], ['L4', across, 1082, -72, 17], ['L1', across, 1182, -74, 19],
      ['T8', across, 1285, -91, 17], ['rib-4', across, 1383, -85]);
  }
  back('Quadratus lumborum', ['hip', 96, 1040, -49], ['L3', 69, 1114, -45, 18], ['rib-12', 79, 1180, -52]);
  for (const [origin, level, end] of [['sacrum', 1014, 'L3'], ['L5', 1050, 'L1'], ['L3', 1110, 'T11'], ['L1', 1180, 'T9']]) {
    back('Multifidus', [origin, 23, level, -66], [origin, 21, level + 53, -89, 11], [end, 9, level + 97, -79]);
  }
  for (const height of [1085, 1124, 1163, 1202]) {
    core('Transversus abdominis', ['rib-12', 90, 1160, -50], ['L2', 104, height, -21, 13],
      ['L2', 110, height, 23, 14], ['L2', 76, height, 62, 14], ['L2', 36, height, 69, 9], ['hip', 18, 917, 54]);
  }
  for (const across of [19, 47]) {
    core('Rectus abdominis', ['hip', 17, 876, 60], ['hip', across * 0.7, 972, 72, 13], ['L4', across, 1076, 81, 14],
      ['L2', across, 1150, 85, 14], ['L1', across, 1214, 98, 14], ['rib-6', across, 1270, 111]);
  }
  for (let strip = 0; strip < 4; strip++) {
    core('External oblique', [`rib-${7 + strip}`, 95 + strip * 14, 1254 - 24 * strip, 77 - strip * 18],
      ['L2', 76 + 15 * strip, 1155 - 21 * strip, 64 - 17 * strip, 14], ['hip', 40 + strip * 27, 951 + 28 * strip, 50]);
    core('Internal oblique', ['hip', 93 + strip * 8, 1022, 18 - 15 * strip], ['L3', 90 + strip * 10, 1100, 27 - 20 * strip, 15],
      [`rib-${9 + strip}`, 85 + strip * 11, 1211 - strip * 19, 51 - strip * 26]);
  }
}
