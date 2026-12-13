import { fingers } from '../anatomy/digits.mjs';

const clamp = value => Math.max(0, Math.min(1, value));
const ease = value => clamp(value) ** 2 * (3 - 2 * clamp(value));
const mix = (start, end, amount) => start + (end - start) * amount;

export function handShape(curl, fan = 0, thumb = 0, { release = 0, stretch = 1 } = {}) {
  const grip = clamp(curl);
  const shorter = Math.max(0, 1 - stretch), longer = Math.max(0, stretch - 1);
  const clear = ease((grip - 0.53) / 0.23);
  const tuck = ease((grip - 0.7) / 0.17);
  const wrap = ease((grip - 0.84) / 0.16) * (1 - clamp(release));
  const arc = (rest, lifted, folded) => mix(mix(rest, lifted, clear), folded, wrap);
  const shape = {
    ringCup: grip * 0.075, littleCup: grip * 0.16,
    thumbOppose: arc(0.18 + 0.72 * grip + 0.14 * thumb, 0.2, 0.47),
    thumbBase: arc(0.13 * grip, 0.57, 0.56 + 0.08 * shorter + 0.14 * longer),
    thumbSpread: arc(0.21 * fan - 0.11 * grip, 0.42, 0.33 + 0.5 * shorter + 0.28 * longer),
    thumbMcp: arc(0.33 * grip, 0.13, 0.63 + 0.6 * shorter - 0.15 * longer),
    thumbIp: arc(0.38 * grip, 0.18, 0.78 + 5.2 * shorter ** 2 - 0.2 * longer),
  };
  for (const [index, name] of fingers.entries()) {
    const bend = grip * (0.82 + 0.06 * index);
    const indexFit = index === 0 ? 4 * shorter ** 2 : 0;
    shape[name + 'Mcp'] = mix(1.05 * bend, 1.34 + 0.02 * index - 0.5 * shorter + 0.28 * longer + indexFit, tuck);
    shape[name + 'Pip'] = mix(1.32 * bend, 1.62 - 0.54 * shorter + 0.32 * longer, tuck);
    shape[name + 'Dip'] = mix(0.78 * bend * (0.6 + 0.4 * bend), 0.95 + 0.54 * shorter, tuck);
    shape[name + 'Spread'] = (1 - grip) * (1.3 - index) * fan * 0.09;
  }
  return shape;
}

export function gesture(action, side, index, { bend, extension, lift, thumb }) {
  let curl = 0.16 + 0.26 * bend + 0.105 * extension;
  let fan = 0.12 + 0.22 * lift;
  if (action === 'wave' || action === 'reach' || action === 'dribble') {
    curl *= 1 - 0.85 * lift;
    fan += 0.54 * lift;
  } else if (action === 'support') {
    curl *= 0.16;
    fan += 0.55;
  } else if (action === 'carry') {
    const pickup = side === 'right' ? 312 : 425;
    const open = ease((index - pickup + 68) / 45), close = ease((index - pickup) / 32);
    curl = curl * (1 - open) + 0.045 * open + 0.69 * close;
    fan += 0.48 * (open - close);
  }
  return handShape(curl, fan, thumb);
}
