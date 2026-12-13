import { cervicalDepthMm } from './spine.mjs';

function vertebrae(region, section, prefix, count, top, pitch, radius, depth) {
  for (let index = 0; index < count; index++) {
    const name = `${prefix}${index + 1}`;
    const height = top - pitch * index, back = depth(index);
    const size = radius + 0.32 * index;
    const frame = prefix === 'T' ? 'chest' : name;
    const mesh = region(section, frame)(name, name === 'C1' ? 'C1 · Atlas' : name === 'C2' ? 'C2 · Axis' : name,
      [['Body', [0, height, back]], ['Spinous tip', [0, height - pitch * 0.29, back - 2.8 * size]]]);
    if (name !== 'C1') {
      mesh.profile([[0, height + pitch * 0.44, back, size, size * 0.8], [0, height, back, size * 0.91, size * 0.73],
        [0, height - pitch * 0.44, back, size, size * 0.8]], 12);
    } else mesh.sweep([[-size, height, back], [0, height, back + 6], [size, height, back]], 3);
    if (name === 'C2') mesh.oval([0, height + 10, back], 4, 9, 4);
    for (const sign of [-1, 1]) {
      const side = sign * size;
      mesh.sweep([[side * 0.6, height, back], [side, height, back - size], [0, height, back - size * 1.65]], size * 0.29);
      mesh.sweep([[side, height, back - size], [side * 1.82, height + 2, back - size * 1.08]], [size * 0.29, size * 0.21]);
    }
    mesh.sweep([[0, height, back - size * 1.55], [0, height - pitch * 0.29, back - size * 2.8]], [size * 0.38, size * 0.21]);
  }
}

const thoracicDepth = index => -42 - 23 * Math.sin(Math.PI * index / 12);

export function trunkBones(region, halfSpan) {
  vertebrae(region, 'Cervical spine', 'C', 7, 1581, 15, 11, index => cervicalDepthMm(index + 1));
  vertebrae(region, 'Thoracic spine', 'T', 12, 1472, 24, 14, thoracicDepth);
  vertebrae(region, 'Lumbar spine', 'L', 5, 1180, 33, 22, index => -36 + 17 * Math.sin(Math.PI * index / 4));
  const midline = region('Pelvis', 'pelvis');
  const sacrum = midline('sacrum', 'Sacrum', [['Promontory', [0, 1028, -24]], ['Apex', [0, 925, -78]]]);
  sacrum.profile([[0, 1028, -44, 32, 20], [0, 1010, -55, 53, 23], [0, 987, -68, 50, 18],
    [0, 955, -81, 24, 13], [0, 925, -78, 10, 9]]);
  midline('coccyx', 'Coccyx', [['Tip', [0, 892, -63]]]).sweep([[0, 923, -78], [0, 905, -74], [0, 892, -63]], [9, 6, 3]);
  const hip = region('Pelvis', 'pelvis', true)('hip', 'Hip bone',
    [['Iliac crest', [107, 1072, -44]], ['Acetabulum', [84, 914, 0]], ['Ischial tuberosity', [58, 844, -27]]]);
  hip.profile([[96, 1074, -51, 15, 5, 0.55], [97, 1061, -48, 34, 9, 0.8],
    [96, 1031, -27, 44, 12, 1.16], [94, 1002, -22, 43, 14, 1.12], [89, 970, -21, 33, 14, 1.08],
    [81, 938, -10, 22, 23, 0.72], [75, 918, -5, 11, 24, 0.42]], 24);
  hip.sweep([[78, 931, -15], [72, 905, -23], [60, 857, -29], [54, 845, -17], [30, 855, 31], [8, 869, 61]],
    [14, 14, 17, 13, 8, 9], 12);
  hip.sweep([[74, 925, 3], [65, 903, 19], [40, 894, 49], [12, 889, 62], [10, 868, 62]], [10, 13, 9, 11, 8], 12);

  const chest = region('Rib cage', 'chest');
  chest('sternum', 'Sternum', [['Jugular notch', [0, 1449, 86]], ['Xiphoid', [0, 1253, 119]]])
    .profile([[0, 1449, 80, 19, 6], [0, 1421, 91, 23, 8], [0, 1394, 103, 13, 6],
      [0, 1307, 117, 18, 7], [0, 1285, 120, 10, 5], [0, 1253, 119, 3, 3]]);
  const rib = region('Rib cage', 'chest', true);
  const widths = [66, 91, 107, 120, 129, 137, 141, 143, 143, 139, 131, 118];
  for (const [index, width] of widths.entries()) {
    const height = 1472 - 24 * index, back = thoracicDepth(index);
    const front = [68, 84, 92, 102, 110, 115, 116, 113, 109, 103, 90, 75][index];
    const stop = [20, 20, 21, 22, 24, 26, 30, 39, 49, 60, 88, 112][index];
    const points = [[20 + index * 0.32, height - 2, back], [30, height - 11, back - 12]];
    if (width > 90) points.push([width * 0.4, height - 13, back - 18]);
    for (let step = 0; step <= 16; step++) {
      const progress = step / 16;
      const angle = (151 + (stop - 151) * progress) * Math.PI / 180;
      points.push([width * Math.sin(angle), height - 14 - (43 + index * 4) * Math.sin(progress * (index < 10 ? 1.91 : 1.46)),
        (front + back - 27 + (front - back + 27) * Math.cos(angle)) / 2]);
    }
    rib(`rib-${index + 1}`, `Rib ${index + 1}`, [['Head', points[0]], ['Anterior tip', points.at(-1)]])
      .sweep(points, index < 2 ? 5 : 6, 10);
  }

  const shoulder = region('Shoulder girdle', 'girdle', true);
  const collar = [[24, 1444, 77], [halfSpan * 0.36, 1448, 82], [halfSpan * 0.6, 1459, 62],
    [halfSpan * 0.81, 1474, 28], [halfSpan - 7, 1479, 14]];
  shoulder('clavicle', 'Clavicle', [['Sternal end', collar[0]], ['Acromial end', collar.at(-1)]])
    .sweep(collar, [10, 7, 6, 8, 9], 12);
  const blade = shoulder('scapula', 'Scapula', [['Acromion', [halfSpan, 1479, -3]],
    ['Glenoid', [halfSpan - 29, 1435, -8]], ['Inferior angle', [86, 1286, -99]]]);
  const span = (halfSpan - 68) / 2;
  blade.profile([[74, 1464, -82, 6, 4], [62 + span * 0.77, 1441, -74, span * 0.77, 7, 0.42],
    [59 + span * 0.8, 1414, -73, span * 0.8, 7, 0.55], [88, 1356, -92, 24, 5, 0.52], [86, 1286, -99, 5, 4]]);
  blade.sweep([[65, 1419, -94], [halfSpan - 61, 1439, -73], [halfSpan - 23, 1465, -42],
    [halfSpan, 1479, -18], [halfSpan, 1479, 0]], [4, 9, 7, 9, 8], 12);
  blade.sweep([[halfSpan - 59, 1416, -51], [halfSpan - 41, 1433, -23], [halfSpan - 36, 1436, -5],
    [halfSpan - 46, 1452, 14], [halfSpan - 42, 1447, 29]], [10, 12, 8, 7, 6], 12);
}
