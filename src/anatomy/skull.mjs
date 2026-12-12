function plate(mesh, start, end, lower, upper) {
  const rows = 9, columns = 14;
  const layer = (rows + 1) * (columns + 1);
  function face(first, second, third, fourth) {
    mesh.indices.push(first, second, third, first, third, fourth);
  }
  for (let shell = 0; shell < 2; shell++) {
    const inset = shell * 5;
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++) {
        const yaw = (start + (end - start) * column / columns) * Math.PI / 180;
        const edge = lower + (start < 0 ? 2 * Math.sin(yaw * 3.4) ** 2 : 0);
        const elevation = (edge + (upper - edge) * row / rows) * Math.PI / 180;
        const index = mesh.vertex([(75 - inset) * Math.cos(elevation) * Math.sin(yaw),
          1666 + (94 - inset) * Math.sin(elevation), -10 + (91 - inset) * Math.cos(elevation) * Math.cos(yaw)]);
        const previous = index - columns - 1;
        if (row && column) {
          if (shell) face(previous - 1, index - 1, index, previous);
          else face(previous - 1, previous, index, index - 1);
        }
        if (!shell) continue;
        if (!row && column) face(index - 1, index, index - layer, index - 1 - layer);
        if (row === rows && column) face(index, index - 1, index - 1 - layer, index - layer);
        if (!column && row) face(index, previous, previous - layer, index - layer);
        if (column === columns && row) face(previous, index, index - layer, previous - layer);
      }
    }
  }
}

export function skullBones(region) {
  const central = region('Skull', 'head');
  const paired = region('Skull', 'head', true);
  const forehead = central('frontal', 'Frontal', [['Glabella', [0, 1674, 80]]]);
  plate(forehead, -53, 53, 5, 89.9);
  for (const sign of [-1, 1]) {
    forehead.sweep([[0, 1673, 78], [sign * 12, 1673, 78], [sign * 25, 1676, 74], [sign * 39, 1676, 66],
      [sign * 50, 1671, 56], [sign * 56, 1669, 47]], [7, 9, 10, 9, 7, 4], 14);
  }
  plate(paired('parietal', 'Parietal', [['Eminence', [67, 1705, -12]]]), 53.4, 135, 5, 89.9);
  const occipital = central('occipital', 'Occipital', [['Inion', [0, 1638, -97]]]);
  plate(occipital, 135.4, 224.6, -62, 89.9);
  occipital.oval([0, 1605, -34], 45, 15, 33, 18);
  const temporal = paired('temporal', 'Temporal', [['Mastoid', [60, 1605, -16]]]);
  plate(temporal, 53.4, 135, -35, 4.5);
  temporal.oval([59, 1614, -16], 7, 13, 9);
  temporal.sweep([[68, 1624, 3], [69, 1630, 24], [65, 1630, 41]], [6, 4, 4]);
  const base = central('sphenoid', 'Sphenoid', [['Body', [0, 1624, 11]]]);
  base.oval([0, 1624, 11], 52, 12, 24, 16);
  central('ethmoid', 'Ethmoid', [['Midline', [0, 1651, 55]]]).oval([0, 1651, 55], 9, 17, 15);
  central('vomer', 'Vomer', [['Septum', [0, 1622, 60]]]).oval([0, 1622, 60], 2, 11, 17);
  const jaw = central('mandible', 'Mandible', [['Chin', [0, 1554, 79]], ['Condyle', [51, 1611, 5]]], 'jaw');
  jaw.sweep([[-51, 1611, 5], [-49, 1579, 13], [-44, 1571, 32], [-31, 1562, 56], [-16, 1559, 69],
    [0, 1558, 73], [16, 1559, 69], [31, 1562, 56], [44, 1571, 32], [49, 1579, 13], [51, 1611, 5]],
    [6, 10, 9, 10, 11, 12, 11, 10, 9, 10, 6], 14);
  for (const sign of [-1, 1]) {
    jaw.sweep([[sign * 47, 1577, 20], [sign * 46, 1594, 25], [sign * 46, 1610, 28]], [11, 8, 3], 12);
    jaw.oval([sign * 51, 1610, 5], 7, 5, 6);
  }
  const maxilla = paired('maxilla', 'Maxilla', [['Alveolar arch', [17, 1591, 77]]]);
  maxilla.sweep([[8, 1637, 79], [13, 1626, 75], [26, 1622, 70], [38, 1624, 63]], [4, 6, 9, 6]);
  maxilla.profile([[26, 1624, 64, 10, 9], [23, 1615, 64, 15, 13], [18, 1604, 66, 17.5, 16],
    [15, 1593, 65, 14.8, 17], [14, 1588, 68, 13.8, 15]]);
  for (const [across, depth] of [[4, 78], [12, 76], [19, 72], [25, 65], [28, 57], [29, 49]]) {
    maxilla.profile([[across, 1594, depth, 3, 4], [across, 1582, depth, 3.9, 5], [across, 1578, depth, 3.1, 4]], 10);
    for (const sign of [-1, 1]) {
      jaw.profile([[sign * across, 1576, depth - 3, 3.2, 4], [sign * across, 1572, depth - 3, 3.9, 5],
        [sign * across, 1561, depth - 3, 3, 4]], 10);
    }
  }
  const cheek = paired('zygomatic', 'Zygomatic', [['Malar point', [56, 1621, 59]]]);
  cheek.sweep([[50, 1659, 58], [55, 1652, 53], [58, 1633, 52], [54, 1622, 57], [44, 1622, 60]], [5, 6, 10, 12, 6], 12);
  cheek.sweep([[60, 1631, 51], [65, 1630, 44]], 5);
  paired('nasal', 'Nasal', [['Bridge', [4, 1654, 84]]]).sweep([[4, 1663, 79], [5, 1655, 84], [6, 1642, 92]], [3.8, 4.5, 5]);
  paired('lacrimal', 'Lacrimal', [['Fossa', [12, 1645, 70]]]).oval([12, 1645, 70], 3, 9, 6);
  paired('palatine', 'Palatine', [['Palate', [13, 1601, 39]]]).oval([13, 1601, 39], 12, 3, 9);
  paired('concha', 'Inferior nasal concha', [['Crest', [7, 1624, 58]]]).oval([7, 1624, 58], 3, 5, 9);
  const ear = region('Middle ear', 'head', true);
  ear('malleus', 'Malleus', [['Head', [60, 1632, -2]]]).shaft([60, 1632, -2], [59, 1625, -1], 0.9);
  ear('incus', 'Incus', [['Body', [57, 1632, -2]]]).sweep([[58, 1632, -2], [55, 1632, -4], [55, 1628, -3]], [1, 1.5, 0.6]);
  const stirrup = ear('stapes', 'Stapes', [['Footplate', [51, 1628, -3]]]);
  stirrup.sweep([[51, 1627, -3], [54, 1628, -3], [51, 1629, -3], [51, 1627, -3]], 0.34);
  region('Neck', 'neck')('hyoid', 'Hyoid', [['Body', [0, 1510, 32]]])
    .sweep([[-20, 1517, 7], [-17, 1511, 26], [0, 1510, 32], [17, 1511, 26], [20, 1517, 7]], [2, 3, 5, 3, 2]);
}
