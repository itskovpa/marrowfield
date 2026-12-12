export function footContact(body, hinges) {
  const thigh = body.hip[1] - body.knee[1], shin = body.knee[1] - body.ankle[1];
  const radius = 0.023 * body.scale, drop = body.ankle[1] - radius;
  const pivotsZ = new Float64Array(3), pivotsY = new Float64Array(3), lever = new Float64Array(3);
  const foot = { forward: 0, up: 0, radius, lever };
  function locate(states, distance = 0.71 * body.footM) {
    const flex = states[0].angle, shank = flex - states[1].angle, pitch = shank + states[2].angle;
    pivotsY[0] = body.hip[1];
    pivotsZ[1] = thigh * Math.sin(flex);
    pivotsY[1] = pivotsY[0] - thigh * Math.cos(flex);
    pivotsZ[2] = pivotsZ[1] + shin * Math.sin(shank);
    pivotsY[2] = pivotsY[1] - shin * Math.cos(shank);
    foot.forward = pivotsZ[2] + drop * Math.sin(pitch) + distance * Math.cos(pitch);
    foot.up = pivotsY[2] - drop * Math.cos(pitch) + distance * Math.sin(pitch);
    return foot;
  }
  function collide(states, normalZ, normalY, ball, bounce, gapRate = 0) {
    let inverseMass = ball ? 1 / ball.massKg : 0;
    let closing = ball ? -ball.speed * normalZ - ball.rise * normalY : -gapRate;
    for (let axis = 0; axis < 3; axis++) {
      lever[axis] = hinges[axis].axis[0] * ((foot.up - pivotsY[axis]) * normalZ - (foot.forward - pivotsZ[axis]) * normalY);
      closing += lever[axis] * states[axis].speed;
      inverseMass += lever[axis] ** 2 / hinges[axis].inertiaKgM2;
    }
    if (closing <= 0 || !inverseMass) return 0;
    const impulse = (1 + bounce) * closing / inverseMass;
    for (let axis = 0; axis < 3; axis++) states[axis].speed -= impulse * lever[axis] / hinges[axis].inertiaKgM2;
    if (ball) {
      ball.speed += impulse * normalZ / ball.massKg;
      ball.rise += impulse * normalY / ball.massKg;
    }
    return impulse;
  }
  function step(states, ball, restitution, dt) {
    locate(states, -0.15 * body.footM);
    collide(states, 0, -1, null, 0, (foot.up - radius) / dt);
    locate(states);
    collide(states, 0, -1, null, 0, (foot.up - radius) / dt);
    if (!ball) return 0;
    const gapZ = ball.forward - foot.forward, gapY = ball.up - foot.up;
    const distance = Math.hypot(gapZ, gapY);
    if (!distance || distance >= ball.radiusM + radius) return 0;
    return collide(states, gapZ / distance, gapY / distance, ball, restitution);
  }
  return { locate, step };
}
