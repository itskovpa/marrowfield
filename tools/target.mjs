import assert from 'node:assert/strict';
import { cpus } from 'node:os';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { readSession } from '../examples/arm.mjs';
import { framesAt } from '../examples/pose.mjs';
import { legChains, recordContraction, refreshShot } from '../examples/contraction.mjs';
import { scoreShot } from '../examples/target.mjs';
import { createLane } from '../src/world/lane.mjs';
import { footContact } from '../src/physics/foot.mjs';
import { advanceBall, createBall } from '../src/physics/ball.mjs';
import { bakeAction, createReplay } from '../src/motion/replay.mjs';
import { bakeDeformation, deformationPlayer } from '../src/motion/deformation.mjs';
import { poseRig } from '../src/anatomy/pose.mjs';
import { buildTissue } from '../src/anatomy/tissue.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { Surface } from '../src/geometry/surface.mjs';

const input = JSON.parse(await readFile(new URL('../examples/muscle.json', import.meta.url), 'utf8'));
const launch = (target, options) => readSession({ ...input, workbench: { ...input.workbench, take: 'target', target, ...options } });
const session = launch({ seed: 8 });
const { rig, contraction, recipe } = session;
const { shot, chains } = contraction;
const frames = shot.forward.length;
const assisted = launch({ gustN: 0.2 });
const goal = assisted.contraction.shot;
assert.equal(scoreShot(shot, frames - 1), 'Short');
assert.equal(scoreShot(goal, frames - 1), 'On target');
const edited = launch({ massKg: 2 });
const originalArm = edited.contraction.focus.angle;
edited.recipe.workbench.target.massKg = 0.43;
refreshShot(edited);
assert.equal(edited.contraction.focus.angle, originalArm);
assert.deepEqual(edited.contraction.shot.forward, shot.forward);
for (const [index, chain] of edited.contraction.chains.entries()) assert.deepEqual(chain.angle, chains[index].angle);
assert.equal(launch({}, { drive: 0 }).contraction.shot.hitTime, null);
assert.deepEqual(launch({}, { loadSide: 'right' }).contraction.shot.forward, shot.forward);
assert(launch({ massKg: 2 }).contraction.shot.forward.at(-1) < shot.forward.at(-1));
assert(shot.hitTime > 2 && shot.hitTime < 2.5 && shot.impulse.at(-1) > 0);
assert.deepEqual(readSession(JSON.parse(JSON.stringify(recipe))).contraction.shot.forward, shot.forward);
for (const target of [null, [], '8', { seed: -1 }, { seed: 1.5 }, { massKg: 0 }, { gustN: 1 }, { edits: { 3: 0.02 } }]) {
  assert.throws(() => launch(target), RangeError);
}
const lane = createLane(8), changed = createLane(8, { 8: -0.02 });
const ramp = { step: 0.25, height: index => 0.025 * index };
const held = createBall(1, 0.1, 0, 0.1 * Math.hypot(1, 0.1));
const turf = { friction: 0.15, restitution: 0.42 };
for (let tick = 0; tick < 960; tick++) advanceBall(held, ramp, turf, 0, 1 / 960);
assert.equal(held.forward, 0);
advanceBall(held, ramp, turf, -1, 1 / 960);
assert(held.speed < 0 && held.forward < 0);
for (const take of [shot, goal]) {
  const stopped = take.speed.findIndex((value, frame) => take.impulse[frame] > 0 && value <= 1e-10);
  assert(stopped > 0 && stopped < frames - 60);
  assert(take.forward.slice(stopped).every(value => value === take.forward[stopped]));
}
assert.notEqual(lane.height(7), createLane(9).height(7));
for (let index = 0; index < 36; index += 4) {
  assert.deepEqual(changed.chunk(index, 4).at(-1), changed.chunk(index + 4, 4)[0]);
  for (const row of changed.chunk(index, 4)) assert.equal(changed.sample(row.forward, {}).height, row.height);
  if (index !== 8) assert.equal(changed.height(index), lane.height(index));
}
assert.equal(changed.height(8), lane.height(8) - 0.02);
const bounce = createBall(1, 0.1, 0, 0.1);
bounce.rise = -2;
advanceBall(bounce, lane, { friction: 0.2, restitution: 0.5 }, 0, 0.001);
assert(Math.abs(bounce.up - 0.1) < 1e-12 && Math.abs(bounce.rise - 1.004905) < 1e-12);
const leg = legChains(chains, 'left'), hinges = leg.map(chain => chain.hinge);
const foot = footContact(rig.body, hinges);
const states = hinges.map(() => ({ angle: 0, speed: 0 }));
states[0].speed = 2;
states[0].angle = 0.3;
states[1].angle = 0.3;
states[2].angle = 0.01;
const toe = foot.locate(states);
const ball = createBall(0.43, shot.radius, toe.forward + toe.radius + shot.radius - 0.0001, toe.up);
const initial = states.map(state => state.speed);
const impulse = foot.step(states, ball, 0.52, 1 / 960);
assert(impulse > 0 && Math.abs(impulse - ball.speed * ball.massKg) < 1e-12);
for (let axis = 0; axis < 3; axis++) {
  const reaction = (states[axis].speed - initial[axis]) * hinges[axis].inertiaKgM2;
  assert(Math.abs(reaction + impulse * toe.lever[axis]) < 1e-12);
}
const firstWind = goal.wind.findIndex(value => !!value);
assert(firstWind > 0);
assert.deepEqual(shot.forward.slice(0, firstWind), goal.forward.slice(0, firstWind));
for (const frame of shot.forward.keys()) {
  const time = frame / 60;
  if (goal.wind[frame]) assert(time >= 2 && time < 3.75 && goal.forward[frame] >= goal.gustStart && goal.forward[frame] < goal.gustEnd);
  assert(shot.up[frame] >= shot.radius + lane.sample(shot.forward[frame], {}).height - 1e-5);
  for (const [axis, chain] of leg.entries()) states[axis].angle = chain.angle[frame];
  const actual = foot.locate(states);
  const posed = transform(framesAt(session, frame)['left:foot'], [rig.body.ankle[0], toe.radius, 0.71 * rig.body.footM]);
  assert(Math.hypot(posed[1] - actual.up, posed[2] - actual.forward) < 1e-9);
  assert(actual.up > actual.radius - 0.0001);
}
const refined = recordContraction(session, 1920).shot;
const refinedGoal = recordContraction(assisted, 1920).shot;
assert.equal(scoreShot(refined, frames - 1), 'Short');
assert.equal(scoreShot(refinedGoal, frames - 1), 'On target');
assert(Math.abs(refinedGoal.forward.at(-1) - goal.forward.at(-1)) < 0.04);
const error = Math.abs(refined.forward.at(-1) - shot.forward.at(-1));
assert(error < 0.04 && Math.abs(refined.hitTime - shot.hitTime) < 0.002);
console.log(`Impact at ${shot.hitTime.toFixed(3)} s, accumulated ${shot.impulse.at(-1).toFixed(3)} N·s. Rest: ${shot.forward.at(-1).toFixed(3)} m, +0.2 N gust: ${goal.forward.at(-1).toFixed(3)} m. Rest refinement: ${(error * 1000).toFixed(1)} mm`);

const entry = shot.dynamic.indexOf(1), exit = shot.dynamic.lastIndexOf(1) + 1;
assert(entry > 0 && entry < shot.hitTime * 60 && exit > shot.hitTime * 60 && exit < frames);
assert(shot.dynamic.subarray(entry, exit).every(value => value === 1));
const action = bakeAction(chains, 60, [
  { name: 'leg-simulation', time: entry / 60 }, { name: 'contact', time: shot.hitTime },
  { name: 'leg-playback', time: exit / 60 },
]);
const polynomial = createReplay(bakeAction([{ key: 'lean', angle: [0, 0.125], speed: [0, 0.75] }], 2));
assert.equal(polynomial.sample(0.25).lean, 0.25 ** 3);
assert.equal(polynomial.speed.lean, 3 * 0.25 ** 2);
assert.equal(polynomial.sample(-1).lean, 0);
assert.equal(polynomial.sample(2).lean, 0.125);
const replay = createReplay(action);
assert.throws(() => createReplay({ ...action, version: 2 }), RangeError);
assert.throws(() => createReplay({ ...action, samples: action.samples.subarray(2) }), RangeError);
assert.throws(() => createReplay({ ...action, tracks: ['__proto__'] }), RangeError);
const skin = buildSkin(rig, chains), tissue = buildTissue(rig, chains);
const cache = bakeDeformation(skin.source, tissue, frames, action.rateHz);
const displace = deformationPlayer(skin.source, cache);
assert.throws(() => deformationPlayer(skin.source, { ...cache, shape: cache.shape + 1 }), RangeError);
let maxError = 0, squared = 0, vertices = 0, cacheError = 0, cacheSquared = 0;
for (const frame of shot.forward.keys()) {
  const pose = replay.sample(frame / 60);
  for (const { side, key, angle, speed } of chains) {
    assert(Math.abs(((side ? pose[side] : pose)[key] ?? 0) - angle[frame]) < 1e-7);
    assert(Math.abs(((side ? replay.speed[side] : replay.speed)[key] ?? 0) - speed[frame]) < 1e-6);
  }
  if (frame % 15 && !process.argv.includes('--full')) continue;
  const matrices = poseRig(rig, pose);
  const fast = skin.deform(matrices).positions;
  const detailed = tissue.deform(framesAt(session, frame), frame).positions;
  for (let index = 0; index < fast.length; index += 3) {
    const distance = Math.hypot(fast[index] - detailed[index], fast[index + 1] - detailed[index + 1], fast[index + 2] - detailed[index + 2]);
    squared += distance ** 2;
    vertices++;
    maxError = Math.max(distance, maxError);
  }
  const near = skin.deform(matrices, displace(frame / 60)).positions;
  for (let index = 0; index < near.length; index += 3) {
    const distance = Math.hypot(near[index] - detailed[index], near[index + 1] - detailed[index + 1], near[index + 2] - detailed[index + 2]);
    cacheSquared += distance ** 2;
    cacheError = Math.max(distance, cacheError);
  }
}
console.log(`Cached: ${cache.channels.length} coordinates at ${cache.rateHz} Hz, ${cache.values.byteLength} bytes. ${(1000 * Math.sqrt(cacheSquared / vertices)).toFixed(3)} mm RMS, ${(1000 * cacheError).toFixed(3)} mm worst`);
assert(cacheSquared < squared && cacheError < 0.001);
if (process.argv.includes('--profile')) {
  console.log(`${cpus()[0].model}, Node ${process.version}; per-frame CPU, excluding setup, drawing and file I/O`);
  const replaySkin = frame => Surface.updateNormals(skin.deform(poseRig(rig, replay.sample(frame / 60)), displace(frame / 60)));
  const solveSkin = frame => tissue.deform(poseRig(rig, replay.sample(frame / 60)), frame);
  const crowd = frame => {
    for (let actor = 0; actor < 16; actor++) skin.deform(poseRig(rig, replay.sample(((frame + actor * 17) % frames) / 60)));
  };
  for (const [label, update] of [['1 coupled', solveSkin], ['1 cached', replaySkin], ['16 pose only', crowd]]) {
    const costs = [];
    for (let frame = -30; frame < frames; frame++) {
      const start = performance.now();
      update(Math.abs(frame));
      if (frame >= 0) costs.push(performance.now() - start);
    }
    costs.sort((first, second) => first - second);
    console.log(`${label}: p50 ${costs[180].toFixed(3)} ms, p95 ${costs[342].toFixed(3)} ms`);
  }
}
const { samples, ...metadata } = action;
const { values, ...details } = cache;
const output = new URL('../out/', import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL('target-action.json', output), JSON.stringify(metadata));
await writeFile(new URL('target-action.f32', output), samples);
await writeFile(new URL('target-skin.json', output), JSON.stringify(details));
await writeFile(new URL('target-skin.i8', output), values);
console.log(`Replay: ${metadata.tracks.length} moving tracks, ${samples.byteLength} bytes. Pose-only skin over ${vertices} vertices: ${(1000 * Math.sqrt(squared / vertices)).toFixed(2)} mm RMS, ${(1000 * maxError).toFixed(2)} mm worst`);
