import { columnDot, compose, rotate } from '../geometry/frame.mjs';

export const fingers = ['index', 'middle', 'ring', 'little'];
export const carpalFrames = { scaphoid: 'scaphoid', lunate: 'lunate', triquetrum: 'lunate', pisiform: 'lunate' };
const flex = [-1, 0, 0], spread = [0, 0, 1], oppose = [0, -1, 0], across = [0, 0, -1];
const thumb = [
  [['thumbOppose', oppose], ['thumbSpread', spread], ['thumbBase', flex]],
  [['thumbMcp', across]], [['thumbIp', across]],
];

export function digitChains(parts) {
  const bases = new Map(parts.map(part => [part.id, part.landmarks[0].point]));
  return ['thumb', ...fingers].map(name => {
    const axes = name === 'thumb' ? thumb : [
      name === 'ring' || name === 'little' ? [[name + 'Cup', flex]] : [],
      [[name + 'Spread', spread], [name + 'Mcp', flex]], [[name + 'Pip', flex]], [[name + 'Dip', flex]],
    ];
    return axes.map((controls, index) => {
      const id = `${name}-${index === axes.length - 1 ? 3 : index}`;
      return { id, pivot: bases.get(id), controls };
    });
  });
}

export function poseCarpus(frames, prefix, pivot, reduced = false) {
  const radius = frames[prefix + 'radius'], hand = frames[prefix + 'hand'];
  const pitch = Math.atan2(-columnDot(radius, 2, hand, 1), columnDot(radius, 2, hand, 2));
  const follow = fraction => reduced || !pitch ? hand : compose(hand, rotate(flex, (fraction - 1) * pitch, pivot));
  frames[prefix + 'scaphoid'] = follow(pitch > 0 ? 0.73 : 0.99);
  frames[prefix + 'lunate'] = follow(pitch > 0 ? 0.46 : 0.68);
}

export function poseDigits(chains, frames, prefix, angles) {
  for (const chain of chains) {
    let parent = frames[prefix + 'hand'];
    for (const { id, pivot, controls } of chain) {
      for (const [name, axis] of controls) {
        const angle = angles?.[name] ?? 0;
        if (!Number.isFinite(angle)) throw new RangeError(`Invalid ${name} angle`);
        if (angle) parent = compose(parent, rotate(axis, angle, pivot));
      }
      frames[prefix + id] = parent;
    }
  }
}
