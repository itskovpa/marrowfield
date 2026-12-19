import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { passingTrial } from '../src/training/passing.mjs';

const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);
const near = (a, b, tol = 1e-8) => assert(Math.abs(a - b) < tol, a + ' expected near ' + b);

// Measure body reaction from link velocities and ground impulses.
// A scorer that moved the sphere directly would also fail the position check.
function audit(hz, options) {
  const trial = passingTrial(body, { hz, ...options });
  const { state, ball, result, goal } = trial;
  const { model, contacts } = state;
  const momentum = k => model.links.reduce((sum, l) => sum + l.kg * l.site.velocity[k], 0);
  const reaction = [0, 0, 0], received = [0, 0, 0];
  let maxDepth = 0;
  while (result.status === 'moving') {
    const before = reaction.map((_, k) => momentum(k));
    const position = ball.position.slice(), velocity = ball.velocity.slice();
    trial.advance();
    assert(!state.bracing && !state.fallen);
    assert(model.probes.some(p => p.side != null && p.impulse[1] > 0));
    for (let k = 0; k < 3; k++) {
      const floor = model.probes.reduce((sum, p) => sum + p.impulse[k], 0);
      const gravity = k === 1 ? -state.gravity / hz : 0;
      reaction[k] += momentum(k) - before[k] - floor - model.com.kg * gravity;
      received[k] += ball.kg * (ball.velocity[k] - velocity[k] - gravity) - contacts.fromFloor[k];
      near(reaction[k], -received[k]);
      near(received[k], result.impulse[k]);
      near(ball.position[k], position[k] + ball.velocity[k] / hz);
    }
    for (const p of model.probes) {
      const distance = Math.hypot(...ball.position.map((x, k) => x - p.position[k]));
      maxDepth = Math.max(maxDepth, p.radius + ball.radius - distance);
    }
    if (!result.contact) assert.deepEqual(ball.position, trial.start);
  }
  assert(maxDepth < .001);
  assert(result.settled && result.contact.time > result.committedAt);
  assert.equal(result.contact.link, (options.x < 0 ? 'right' : 'left') + ':foot');
  assert.equal(result.status, options.aimed === false ? 'wide' : 'passed');
  const { x, inside } = result.crossing;
  assert.equal(inside, Math.abs(x - goal.x) <= goal.width / 2 - ball.radius);
  assert(!trial.retarget(.4));
  return result;
}

for (const hz of [240, 480]) {
  const walk = audit(hz, { aimed: false }), pass = audit(hz, {});
  const mirror = audit(hz, { x: -.14, aim: .6 });
  const heavy = audit(hz, { kg: 12 }), slick = audit(hz, { surface: 0 });
  assert(Math.abs(walk.crossing.error) > 1 && Math.abs(pass.crossing.error) < .1);
  near(pass.crossing.error, -mirror.crossing.error, .001);
  assert(heavy.peakSpeed < pass.peakSpeed && heavy.impulse[2] > pass.impulse[2]);
  assert(heavy.crossing.time > pass.crossing.time + .5);
  assert(Math.abs(slick.crossing.error - pass.crossing.error) > .1);

  const ice = passingTrial(body, { hz, friction: 0 });
  ice.advance(6 * hz);
  assert.equal(ice.result.status, 'fell');
  assert.equal(ice.result.contact, null);
  assert.deepEqual(ice.ball.position, ice.start);
  const drop = passingTrial(body, { hz });
  drop.advance(2.4 * hz);
  drop.state.friction = 0;
  drop.advance(4 * hz);
  assert.equal(drop.result.status, 'fell');
  assert(drop.state.bracing);

  const detached = passingTrial(body, { hz });
  detached.state.contacts = null;
  detached.advance(6 * hz);
  assert.equal(detached.result.status, 'no contact');
  assert.deepEqual(detached.start, detached.ball.position);

  const change = passingTrial(body, { hz });
  change.advance(hz * 1.75);
  assert(change.retarget(0));
  change.advance(hz * 1.125);
  assert(!change.retarget(.6));
  change.advance(4 * hz);
  assert.equal(change.result.status, 'passed');
  near(change.result.crossing.error, 0, .04);
  // Reverse the full target while the first foot is still airborne.
  // Its landing must not jump, even though future supports change.
  for (const sign of [-1, 1]) {
    const reverse = passingTrial(body, { hz, x: sign * .075, aim: -sign * .6, kg: 12 });
    reverse.advance(1.75 * hz);
    const { travel, model } = reverse.state;
    const landing = () => travel.lateral(travel.forward(1), 1);
    const before = landing();
    assert(reverse.retarget(sign * .6));
    near(landing(), before);
    while (reverse.result.status === 'moving') {
      reverse.advance();
      const [left, right] = model.feet;
      if (Math.abs(left.site.position[2] - right.site.position[2]) < .24) {
        assert(left.site.position[0] - right.site.position[0] > .11);
      }
    }
    assert.equal(reverse.result.status, 'passed');
  }
  const late = passingTrial(body, { hz, kg: 12, aim: .6 });
  late.advance(1.9 * hz);
  const plan = late.result.request.approach;
  assert(late.result.request.approachLocked && late.retarget(-.6));
  near(late.result.request.approach, plan);
  late.advance(4 * hz);
  assert(late.result.settled && !late.state.bracing);
  assert.equal(late.result.status, 'wide');
  console.log(hz, 'Hz, straight / aimed / heavy error (m)',
    ...[walk, pass, heavy].map(r => r.crossing.error.toFixed(3)), 'mirroring, braking, late aim, slip and detachment passed');
}

if (process.argv.includes('--sweep')) {
  for (const hz of [240, 480]) {
    let seed = 5173, straight = 0, passed = 0, error = 0, baseline = 0;
    const sample = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    for (let i = 0; i < 96; i++) {
      const x = (i % 2 ? 1 : -1) * (.075 + .11 * sample());
      const aim = 1.2 * sample() - .6, kg = .45 + 11.55 * sample();
      const run = aimed => passingTrial(body, { hz, x, aim, kg, aimed }).advance(hz * 6);
      const a = run(false), b = run(true);
      assert(a.crossing && b.crossing);
      if (a.status === 'passed') straight++;
      if (b.status === 'passed') passed++;
      baseline += Math.abs(a.crossing.error);
      error += Math.abs(b.crossing.error);
      assert.equal(b.status, 'passed', JSON.stringify({ hz, x, aim, kg }));
    }
    console.log(hz, 'Hz, straight / aimed out of 96', straight, passed,
      'mean absolute error (m)', (baseline / 96).toFixed(4), (error / 96).toFixed(4));
    assert(error < baseline / 5 && passed > straight);
  }
}
