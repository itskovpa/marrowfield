export function createBall(massKg, radiusM, forward, up) {
  if (![massKg, radiusM, forward, up].every(Number.isFinite) || massKg <= 0 || radiusM <= 0) {
    throw new RangeError('Invalid ball dimensions or position');
  }
  return { massKg, radiusM, forward, up, speed: 0, rise: 0, contact: { normalZ: 0, normalY: 0 } };
}

function penetration(ball, lane) {
  const { step } = lane;
  const first = Math.floor((ball.forward - ball.radiusM) / step);
  const last = Math.floor((ball.forward + ball.radiusM) / step);
  let deepest = -Infinity;
  let start = lane.height(first);
  for (let index = first; index <= last; index++) {
    const end = lane.height(index + 1), delta = end - start;
    const along = ball.forward - index * step, above = ball.up - start;
    const fraction = Math.min(1, Math.max(0, (along * step + above * delta) / (step * step + delta * delta)));
    const gapZ = along - step * fraction, gapY = above - delta * fraction;
    const distance = Math.hypot(gapZ, gapY);
    if (distance > 0 && ball.radiusM - distance > deepest) {
      deepest = ball.radiusM - distance;
      ball.contact.normalZ = gapZ / distance;
      ball.contact.normalY = gapY / distance;
    }
    start = end;
  }
  return deepest;
}

export function advanceBall(ball, lane, material, forceN, dt) {
  const acceleration = forceN / ball.massKg, gravity = 9.81;
  if (Math.abs(ball.speed) + Math.abs(ball.rise) < 1e-10 && Math.abs(penetration(ball, lane)) < 1e-10) {
    const { normalZ, normalY } = ball.contact;
    const support = gravity * normalY - acceleration * normalZ;
    const tangent = acceleration * normalY + gravity * normalZ;
    if (support > 0 && Math.abs(tangent) <= material.friction * support) {
      ball.speed = ball.rise = 0;
      return;
    }
  }
  ball.speed += dt * acceleration;
  ball.rise -= gravity * dt;
  ball.forward += dt * ball.speed;
  ball.up += dt * ball.rise;
  const deepest = penetration(ball, lane);
  if (deepest <= 0) return;
  const { normalZ, normalY } = ball.contact;
  ball.forward += normalZ * deepest;
  ball.up += normalY * deepest;
  const closing = -(normalZ * ball.speed + normalY * ball.rise);
  if (closing <= 0) return;
  const change = closing * (closing > 0.18 ? 1 + material.restitution : 1);
  const along = ball.speed * normalY - ball.rise * normalZ;
  const drag = Math.sign(along) * Math.min(Math.abs(along), material.friction * change);
  ball.speed += change * normalZ - drag * normalY;
  ball.rise += change * normalY + drag * normalZ;
}
