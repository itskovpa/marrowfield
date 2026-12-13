import { fingers } from '../anatomy/digits.mjs';

const clamp = value => Math.max(0, Math.min(1, value));
const ease = value => clamp(value) ** 2 * (3 - 2 * clamp(value));

export function handShape(curl, fan = 0, thumb = 0) {
  const grip = clamp(curl);
  const shape = {
    ringCup: grip * 0.075, littleCup: grip * 0.16,
    thumbOppose: 0.18 + 0.72 * grip + 0.14 * thumb, thumbBase: 0.13 * grip,
    thumbSpread: 0.21 * fan - 0.11 * grip, thumbMcp: 0.33 * grip, thumbIp: 0.38 * grip,
  };
  for (const [index, name] of fingers.entries()) {
    const bend = grip * (0.82 + 0.06 * index);
    shape[name + 'Mcp'] = 1.05 * bend;
    shape[name + 'Pip'] = 1.32 * bend;
    shape[name + 'Dip'] = 0.78 * bend * (0.6 + 0.4 * bend);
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
