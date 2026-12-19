import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { corridor, initialBypass, navigateEpisode, trainedBypass as policy } from '../src/training/corridor.mjs';
import { navigator } from '../src/training/navigation.mjs';
import { qualifyRoutes } from '../src/training/qualification.mjs';

const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);
for (const gait of ['walk', 'run']) {
  for (const seed of [11, 748]) {
    const scene = corridor(seed, gait);
    const trial = navigateEpisode(body, scene, policy, seed === 748 ? 480 : 240);
    const turn = trial.actions.find(a => a.type === 'bypass');
    assert(trial.passed && trial.error < .05 && trial.peak > .85);
    assert.equal(turn.side, scene.side);
    assert(turn.time > 2 && turn.progress > .25);
    assert.equal(trial.actions.some(a => a.type === 'brake'), gait === 'run');
  }
}
const wait = navigateEpisode(body, corridor(901, 'walk', 'wait'), policy);
assert(wait.passed);
assert.deepEqual(wait.actions.map(a => a.type), ['wait', 'resume']);
assert(wait.actions[1].time > 8 && wait.actions[1].progress > wait.actions[0].progress + .2);
const sealed = navigateEpisode(body, corridor(901, 'walk', 'sealed'), policy);
assert(!sealed.passed && sealed.status === 'timeout' && sealed.error > 5);
const empty = navigateEpisode(body, corridor(901, 'run', 'empty'), policy);
assert(empty.passed && !empty.actions.length);
const blocked = navigateEpisode(body, corridor(748), initialBypass);
assert.equal(blocked.status, 'timeout');

// Turning must come from external floor impulses, including at the peak
// of the detour. The local +X sidestep maps to world -Z after a quarter turn.
const scene = corridor(11), { world, lane } = scene;
const rotated = { height: () => 0, blocked: (x, y, z, r) => world.blocked(-z, y, x, r) };
const agent = navigator(body, rotated, { ...lane, yaw: Math.PI / 2 }, policy);
const { model } = agent.state;
let impulse = 0, peak = 0;
for (let i = 0; agent.result.status === 'moving'; i++) {
  if (i % 8 === 0) scene.tick(agent.result.time);
  agent.advance();
  peak = Math.max(peak, -agent.result.z);
  for (const p of model.probes) impulse += p.impulse[0];
  assert(Math.abs(impulse - model.com.kg * model.com.velocity[0]) < 1e-6);
}
assert(peak > .85 && Math.abs(agent.result.x - lane.distance) < .05 && Math.abs(agent.result.z) < .05);
assert.equal(agent.result.status, 'stopped');
const pair = (before, after) => ({ scene: lane, before, after });
const missing = { status: 'no-start', passed: false };
const faster = { ...wait, cost: wait.cost - 1 };
assert(qualifyRoutes([pair(wait, faster)]).eligible);
assert(!qualifyRoutes([pair(faster, wait)]).eligible);
assert(!qualifyRoutes([pair(wait, blocked), pair(blocked, wait), pair(blocked, wait)]).eligible);
assert(!qualifyRoutes([pair(missing, missing)]).eligible);
assert(!qualifyRoutes([pair(wait, faster), pair(missing, wait)]).eligible);
assert(!qualifyRoutes([pair(wait, faster), pair(blocked, { status: 'fell', passed: false })]).eligible);
console.log('Left and right detours, braking, waiting, timeouts, rotation and lateral momentum passed');
