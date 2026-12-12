export function regionAuthority(enterM, exitM, quietFrames) {
  if (!Number.isFinite(enterM) || enterM < 0 || !Number.isFinite(exitM) || exitM <= enterM ||
      !Number.isSafeInteger(quietFrames) || quietFrames < 1) throw new RangeError('Invalid region thresholds');
  let live = false, quiet = 0;
  return (gapM, matched) => {
    if (!Number.isFinite(gapM)) throw new RangeError('Invalid contact gap');
    if (!live) live = gapM <= enterM;
    else if (matched && gapM >= exitM) {
      if (++quiet >= quietFrames) live = false;
    } else quiet = 0;
    if (!live) quiet = 0;
    return live;
  };
}
