import { fingers } from './digits.mjs';

export function upperMuscles(add, { span, rise, wrist, hand, landmark }) {
  const shoulder = add('shoulder'), arm = add('arm'), forearm = add('forearm'), palm = add('hand');
  const upper = (fraction, across, depth, width) => ['humerus', -74 * fraction + across, fraction * rise, depth, width];
  const lower = (bone, across, fraction, depth, width) => [bone, across, -fraction * wrist, depth, width];
  const carpal = (bone, across, down, depth, width) => [bone, across, -wrist - down * hand, depth, width];
  for (const [origin, across, depth, offset] of [['clavicle', 54, 41, 5], ['clavicle', 26, 22, 23],
    ['scapula', 4, -6, 40], ['scapula', 25, -44, 23], ['scapula', 58, -72, 5]]) {
    shoulder('Deltoid', [origin, span - across, 1478, depth], upper(0.98, offset, depth * 0.72, 14),
      upper(0.84, offset, depth * 0.74, 19), upper(0.56, 16, depth * 0.2));
  }
  for (const [name, height, depth, distal] of [['Supraspinatus', 1450, -66, -4], ['Infraspinatus', 1405, -97, -21],
    ['Teres minor', 1376, -84, -23], ['Teres major', 1317, -78, 13], ['Subscapularis', 1390, -50, 20]]) {
    shoulder(name, ['scapula', 84, height, depth], ['scapula', span - 59, (height + 1430) / 2, depth * 0.67, 13],
      upper(name === 'Teres major' ? 0.8 : 0.96, -12, distal));
  }
  arm('Coracobrachialis', ['scapula', span - 42, 1447, 29], upper(0.73, -22, 13, 12), upper(0.49, -10, 6));
  arm('Triceps lateral head', upper(0.78, 13, -12), upper(0.57, 18, -24, 16), upper(0.26, 16, -24, 15),
    upper(0.09, 4, -27, 6), ['ulna', -11, 7, -23]);
  arm('Triceps medial head', upper(0.56, -13, -12), upper(0.35, -20, -23, 13), upper(0.1, -18, -23, 7), ['ulna', -13, 7, -23]);
  arm('Biceps short head', ['scapula', span - 45, 1447, 26], upper(0.77, -10, 28, 10), upper(0.40, -13, 30, 14),
    upper(0.12, -9, 24, 5), ['radius', 8, -49, 12]);
  arm('Anconeus', upper(0.05, 29, -11), lower('ulna', 9, 0.07, -22, 8), lower('ulna', -5, 0.2, -15));
  arm('Brachioradialis', upper(0.26, 19, 3), upper(0.06, 26, 10, 7), lower('radius', 30, 0.26, 12, 10),
    lower('radius', 26, 0.61, 8, 4), lower('radius', 24, 0.96, 5));
  forearm('Pronator teres', upper(0.042, -30, 5), lower('ulna', -5, 0.18, 26, 9), lower('radius', 22, 0.48, 9));
  forearm('Pronator quadratus', lower('ulna', -14, 0.88, 8), lower('radius', 2, 0.88, 11, 7), lower('radius', 18, 0.89, 8));
  forearm('Supinator', upper(0.05, 27, -16), lower('ulna', 16, 0.16, -16, 9), lower('radius', 15, 0.29, 6));
  for (const [name, lateral, depth, end] of [['Flexor carpi radialis', 14, 22, 'index-0'],
    ['Flexor carpi ulnaris', -23, 15, 'pisiform'], ['Extensor carpi radialis longus', 25, -15, 'index-0'],
    ['Extensor carpi radialis brevis', 14, -24, 'middle-0'], ['Extensor carpi ulnaris', -21, -16, 'little-0']]) {
    const sign = Math.sign(depth);
    forearm(name, upper(0.05, -sign * 25, sign * 7), lower('ulna', lateral, 0.29, depth, 10),
      lower('radius', lateral * 0.86, 0.64, depth * 0.76, 6), lower('radius', lateral * 0.72, 1, sign * 11, 2),
      carpal(end, lateral, 35, sign * 8));
  }
  for (const [index, digit] of fingers.entries()) {
    const base = digit + '-0', proximal = digit + '-1', middle = digit + '-2', tip = digit + '-3';
    const lateral = (1.5 - index) * 9;
    for (const [name, origin, depth, end] of [['Flexor digitorum profundus', 'ulna', 16, tip],
      ['Flexor digitorum superficialis', 'humerus', 27, middle], ['Extensor digitorum', 'humerus', -26, tip]]) {
      const sign = Math.sign(depth);
      const start = origin === 'ulna' ? lower('ulna', -10, 0.21, 8) : upper(0.04, -sign * 26, sign * 5);
      const guide = (bone, offset) => {
        const [across, height, forward] = landmark(bone, 0);
        return [bone, across, height, forward + sign * offset, 1];
      };
      forearm(name, start, lower('ulna', lateral, 0.34, depth, 6), lower('radius', lateral, 0.62, depth * 0.72, 4),
        lower('radius', lateral, 0.99, sign * (Math.abs(depth) < 20 ? 10 : 14), 1.5),
        carpal(base, lateral * 1.45, 54, 4 + sign * 10, 1.3), guide(proximal, sign > 0 ? 5 : 3.5),
        ...(end === tip ? [guide(middle, 4)] : []), guide(end, 4));
    }
    const [across, height, forward] = landmark(proximal, 0);
    palm('Dorsal interossei', [base, across * 0.71, -wrist - 37 * hand, 0],
      carpal(base, across * 0.87 + (index < 2 ? 6 : -6), 62, 1, 4), [proximal, across, height - 5, forward]);
    if (digit !== 'middle') palm('Palmar interossei', carpal(base, across * 0.71, 37, 7),
      carpal(base, across * 0.65, 60, 8, 4), [proximal, across, height - 5, forward + 3]);
    palm('Lumbricals', carpal(base, across * 0.73, 42, 11), carpal(base, across * 0.85 + 2, 60, 10, 3.3),
      [base, across + 1, height + 10, forward + 3, 1.4], [proximal, across + 3, height - 5, forward + 2]);
  }
  for (const [name, origin, across, depth, end] of [['Flexor pollicis longus', 'radius', 14, 15, 'thumb-3'],
    ['Extensor pollicis longus', 'ulna', 9, -17, 'thumb-3'], ['Extensor pollicis brevis', 'radius', 22, -9, 'thumb-1'],
    ['Abductor pollicis longus', 'ulna', 25, -5, 'thumb-0']]) {
    const sign = Math.sign(depth);
    forearm(name, lower(origin, 6, 0.34, depth), lower('radius', across, 0.61, depth, 6),
      lower('radius', 20, 1, sign * 10, 1.7), carpal('thumb-0', 31, 35, 11 + sign * 4, 1.4),
      ...(end === 'thumb-3' ? [carpal('thumb-1', 49, 59, 21 + sign * 5, 1.3)] : []), [end, ...landmark(end, 0)]);
  }
  for (const [name, origin, across, depth, end] of [['Abductor pollicis brevis', 'scaphoid', 28, 16, 'thumb-1'],
    ['Flexor pollicis brevis', 'trapezium', 20, 15, 'thumb-1'], ['Opponens pollicis', 'trapezium', 29, 10, 'thumb-0'],
    ['Adductor pollicis', 'middle-0', 19, 10, 'thumb-1'], ['Abductor digiti minimi', 'pisiform', -27, 8, 'little-1'],
    ['Flexor digiti minimi brevis', 'hamate', -19, 12, 'little-1'], ['Opponens digiti minimi', 'hamate', -23, 4, 'little-0']]) {
    palm(name, carpal(origin, across * 0.5, origin === 'middle-0' ? 66 : 22, 9),
      carpal('capitate', across, across < 0 ? 53 : 39, depth, 5.2),
      ...(end === 'thumb-1' ? [carpal('thumb-0', 37, 45, 17, 3)] : []), [end, ...landmark(end, end.endsWith('0') ? 1 : 0)]);
  }
}

export function lowerMuscles(add, { knee, foot, landmark }) {
  const hip = add('hip'), thigh = add('thigh'), shin = add('shin'), arch = add('foot');
  const femur = (across, fraction, depth, width) => ['femur', across, knee + (905 - knee) * fraction, depth, width];
  const calf = (bone, across, fraction, depth, width) => [bone, across, 76 + (knee - 76) * fraction, depth, width];
  hip('Psoas major', ['L1', 16, 1176, -30], ['L4', 42, 1070, -1, 20], ['hip', 79, 939, 41, 17], femur(119, 0.85, -9));
  for (const depth of [-47, -16, 21]) {
    hip('Gluteus medius', ['hip', 130, 1039, depth], ['hip', 140, 964, depth, 18], femur(160, 0.96, -6));
  }
  hip('Gluteus minimus', ['hip', 110, 986, -13], ['hip', 135, 940, 12, 13], femur(155, 0.95, 4));
  for (let strip = 0; strip < 4; strip++) {
    hip('Gluteus maximus', strip < 2 ? ['sacrum', 25, 979 - strip * 47, -77] : ['hip', 55 + 15 * strip, 1030, -59],
      ['hip', 51 + 17 * strip, 930 + strip * 17, -84 + strip * 5, 21], ['hip', 79 + 16 * strip, 863 + strip * 17, -82 + 8 * strip, 22],
      femur(120 + strip * 8, 0.74 + strip * 0.04, -47, 16), femur(136, 0.66 + strip * 0.06, -17));
  }
  hip('Obturator externus', ['hip', 52, 859, 16], femur(92, 0.91, -16, 11), femur(144, 0.94, -13));
  hip('Superior gemellus', ['hip', 65, 891, -41], ['hip', 102, 896, -40, 6], femur(140, 0.96, -14));
  hip('Inferior gemellus', ['hip', 66, 850, -44], ['hip', 101, 859, -40, 6], femur(140, 0.93, -20));
  hip('Piriformis', ['sacrum', 26, 967, -37], ['hip', 82, 920, -51, 15], femur(146, 0.97, -19));
  hip('Obturator internus', ['hip', 61, 854, -6], ['hip', 82, 874, -47, 11], femur(142, 0.95, -19));
  hip('Quadratus femoris', ['hip', 69, 844, -35], femur(102, 0.88, -39, 13), femur(138, 0.87, -22));
  hip('Tensor fasciae latae', ['hip', 119, 992, 26], ['hip', 138, 902, 19, 10], femur(145, 0.77, 8, 11), femur(165, 0.56, 5, 6),
    femur(145, 0.09, 3, 4), ['tibia', 122, knee - 39, 10]);
  for (const [name, across, depth, level] of [['Adductor longus', 73, 28, 0.45], ['Adductor brevis', 89, 9, 0.68],
    ['Adductor magnus', 67, -16, 0.11], ['Adductor magnus', 95, -31, 0.49], ['Pectineus', 100, 19, 0.78]]) {
    thigh(name, ['hip', 46, 865, depth], femur(across, 0.51 + 0.41 * level, depth, 20), femur(108, level, -7));
  }
  thigh('Sartorius', ['hip', 123, 983, 37], ['hip', 116, 908, 43, 9], femur(113, 0.72, 39, 11), femur(75, 0.4, 54, 12),
    femur(52, 0.08, 12, 7), ['tibia', 71, knee - 54, 11]);
  thigh('Gracilis', ['hip', 31, 862, 24], femur(50, 0.61, 6, 12), femur(54, 0.12, -9, 8), ['tibia', 74, knee - 55, 13]);
  thigh('Semitendinosus', ['hip', 62, 843, -44], femur(89, 0.54, -56, 16), femur(68, 0.1, -25, 6), ['tibia', 72, knee - 51, 6]);
  thigh('Vastus lateralis', femur(152, 0.93, -5), femur(148, 0.67, 19, 20), femur(145, 0.39, 27, 20),
    femur(130, 0.17, 27, 13), ['patella', 112, knee + 28, 43]);
  thigh('Vastus medialis', femur(121, 0.72, 11), femur(89, 0.41, 28, 20), femur(72, 0.18, 33, 19), ['patella', 78, knee + 13, 42]);
  thigh('Rectus femoris', ['hip', 116, 961, 31], ['hip', 104, 892, 40, 8], femur(105, 0.68, 54, 19),
    femur(105, 0.35, 54, 18), ['patella', 98, knee + 31, 52]);
  thigh('Biceps femoris long head', ['hip', 64, 838, -42], femur(122, 0.57, -52, 19), femur(133, 0.29, -36, 16),
    femur(128, 0.07, -23, 8), ['fibula', 126, knee - 47, -18]);
  thigh('Articularis genus', femur(103, 0.23, 23), femur(98, 0.15, 34, 9), ['patella', 95, knee + 34, 40]);
  shin('Plantaris', femur(117, 0.07, -18), calf('fibula', 124, 0.88, -27, 7), calf('tibia', 103, 0.53, -48, 2),
    ['tibia', 93, 114, -26, 1.5], ['calcaneus', 96, 39, -43 * foot]);
  for (const offset of [-1, 1]) {
    shin('Soleus', calf(offset < 0 ? 'tibia' : 'fibula', 99 + offset * 22, 0.81, -18),
      calf('tibia', 99 + offset * 26, 0.6, -32, 18), calf('tibia', 98 + offset * 18, 0.35, -24, 13),
      ['tibia', 98, 112, -28, 4], ['calcaneus', 98, 32, -40 * foot]);
  }
  shin('Popliteus', femur(120, 0.04, -14), calf('tibia', 93, 0.94, -29, 10), calf('tibia', 80, 0.83, -13));
  for (const [name, origin, across, depth, ankle, end] of [['Fibularis longus', 'fibula', 135, -7, 122, 'toe-1-0'],
    ['Fibularis brevis', 'fibula', 126, 4, 123, 'toe-5-0'], ['Tibialis posterior', 'tibia', 91, -21, 80, 'navicular'],
    ['Flexor hallucis longus', 'fibula', 114, -21, 85, 'toe-1-3'], ['Flexor digitorum longus', 'tibia', 74, -15, 79, 'toe-3-3'],
    ['Extensor hallucis longus', 'fibula', 111, 16, 98, 'toe-1-3'], ['Extensor digitorum longus', 'tibia', 124, 15, 114, 'toe-3-3']]) {
    const plantar = depth < 0 || name.startsWith('Fibularis');
    const [lateral, height, forward] = landmark(end, 0);
    shin(name, calf(origin, across, name === 'Fibularis brevis' ? 0.58 : 0.84, depth),
      calf(origin, across, name === 'Fibularis brevis' ? 0.38 : 0.57, depth, 9), calf(origin, ankle, 0.16, depth, 4),
      ['tibia', ankle, 73, plantar ? -13 : 19, 2.4], ['talus', ankle, plantar ? 25 : 55, 32 * foot, 2.4],
      ...(forward > 100 * foot ? [[end, lateral, plantar ? 9 : 26, 126 * foot, 2]] : []), [end, lateral, height, forward]);
  }
  for (const [name, across, height, toe] of [['Abductor hallucis', 66, 20, 1], ['Flexor digitorum brevis', 99, 14, 3],
    ['Abductor digiti minimi', 131, 17, 5], ['Extensor digitorum brevis', 114, 39, 4], ['Extensor hallucis brevis', 88, 43, 1]]) {
    const end = `toe-${toe}-1`;
    arch(name, ['calcaneus', across, height, 3], ['cuboid', across, height, 67 * foot, 7], [end, ...landmark(end, 0)]);
  }
  for (let toe = 1; toe < 5; toe++) {
    const start = `toe-${toe}-0`, end = `toe-${toe + 1}-1`, point = landmark(end, 0);
    arch('Dorsal interossei', [start, ...landmark(start, 0)], [start, point[0] - 8, 22, 110 * foot, 5], [end, ...point]);
  }
}
