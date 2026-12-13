export const skullForwardMm = 18;

export function cervicalDepthMm(number) {
  return -26 - number * 2 + skullForwardMm * (7 - number) / 6;
}

export function spinePivot(region, number, unit) {
  return region === 'L' ? [0, (1196 - number * 33) * unit, -30 * unit] :
    [0, (1589 - number * 15) * unit, cervicalDepthMm(number) * unit];
}
