import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readSession } from '../examples/arm.mjs';
import { legChains, refreshShot } from '../examples/contraction.mjs';
import { recordLeg } from '../examples/kick.mjs';
import { createTarget } from '../examples/target.mjs';
import { buildChains } from '../src/anatomy/chains.mjs';
import { regionAuthority } from '../src/motion/authority.mjs';

const decide = regionAuthority(0.06, 0.12, 3);
assert.deepEqual([0.07, 0.06, 0.08, 0.12, 0.13, 0.08, 0.12, 0.12, 0.12, 0.07, 0.04].map(gap => decide(gap, true)),
  [false, true, true, true, true, true, true, true, false, false, true]);
for (let frame = 0; frame < 60; frame++) assert(decide(1, false));
assert.throws(() => regionAuthority(0.2, 0.1, 3), RangeError);
assert.throws(() => decide(NaN, true), RangeError);

const input = JSON.parse(await readFile(new URL('../examples/muscle.json', import.meta.url), 'utf8'));
const rate = 960;
const worst = { angle: 0, speed: 0, length: 0, activity: 0, force: 0 };
let cases = 0, retained = 0, maximumSteps = 0;
function checkTrack(actual, reference, key, entry, exit) {
  for (let frame = 0; frame < actual[key].length; frame++) {
    const error = Math.abs(actual[key][frame] - reference[key][frame]);
    if (frame < exit) assert.equal(error, 0, `${key} diverged at ${frame}, entry ${entry}, exit ${exit}`);
    worst[key] = Math.max(worst[key], error);
  }
}

function experiment(heightM, drive, loadSide) {
  const scale = heightM / 1.76;
  const body = { heightM, forearmM: 0.265 * scale, shoulderWidthM: 0.38 * scale };
  const session = readSession({ ...input, body, workbench: { ...input.workbench, take: 'target', drive, loadSide } });
  const { workbench } = session.recipe;
  const frames = session.lift.times.length;
  const active = legChains(session.contraction.chains, loadSide);
  const control = legChains(buildChains(session.rig, workbench.release), loadSide);
  const untouched = session.contraction.chains.filter(chain => !active.includes(chain)).map(chain => chain.angle);
  function continuous() {
    const { shot, interact } = createTarget(session.rig.body, control, workbench.target, frames, rate);
    recordLeg(control, frames, rate, drive, true, interact);
    return shot;
  }
  function regional() {
    refreshShot(session);
    return session.contraction.shot;
  }
  for (const [massKg, gustN, seed] of [[0.43, 0, 8], [0.2, 0.6, 65535], [1, -0.6, 0], [2, 0, 11], [0.43, 0.2, 8]]) {
    Object.assign(workbench.target, { massKg, gustN, seed });
    const shot = regional(), full = continuous();
    for (const key of ['hitTime', 'forward', 'up', 'speed', 'impulse', 'wind']) assert.deepEqual(shot[key], full[key], key);
    const entry = shot.dynamic.indexOf(1), last = shot.dynamic.lastIndexOf(1);
    const exit = entry < 0 ? frames : last + 1;
    if (full.hitTime !== null) assert(entry >= 0 && entry <= full.hitTime * 60);
    if (!drive) assert.equal(shot.evaluations, 0);
    if (exit === frames && entry >= 0) retained++;
    maximumSteps = Math.max(maximumSteps, shot.evaluations);
    const other = session.contraction.chains.filter(chain => !active.includes(chain));
    for (const [index, track] of untouched.entries()) assert.equal(other[index].angle, track);
    for (const [axis, chain] of active.entries()) {
      for (const key of ['angle', 'speed']) checkTrack(chain, control[axis], key, entry, exit);
      for (const [index, unit] of chain.muscles.entries()) {
        for (const key of ['length', 'activity', 'force']) checkTrack(unit, control[axis].muscles[index], key, entry, exit);
      }
    }
    if (cases === 0) {
      assert(entry > 0 && exit < frames && shot.evaluations < rate * 3);
      console.log(`Default: live frames ${entry}–${last}, ${shot.evaluations} of ${(frames - 1) * rate / 60 + 1} evaluations`);
    }
    cases++;
  }
  if (!process.argv.includes('--profile') || heightM !== 1.76 || drive !== 1) return;
  const costs = [[], []], methods = [continuous, regional];
  for (let run = -6; run < 40; run++) {
    workbench.target.massKg = 0.43 + (run & 1) * 0.2;
    for (const index of run % 2 ? [0, 1] : [1, 0]) {
      const start = performance.now();
      methods[index]();
      if (run >= 0) costs[index].push(performance.now() - start);
    }
  }
  for (const [index, times] of costs.entries()) {
    times.sort((first, second) => first - second);
    console.log(`${methods[index].name} re-record: median ${((times[19] + times[20]) / 2).toFixed(2)} ms, p95 ${times[37].toFixed(2)} ms`);
  }
}

for (const setup of [[1.76, 1, 'left'], [1.76, 0, 'left'], [1.4, 1, 'right'], [2.2, 1, 'left'], [1.76, 0.6, 'right']]) {
  experiment(...setup);
}
console.log(`${cases} exact ball trajectories, ${retained} live to end, maximum ${maximumSteps} evaluations. Largest differences:`, worst);
assert(worst.angle < 1e-4 && worst.speed < 1e-3 && worst.length < 1e-5 && worst.activity < 1e-4 && worst.force < 0.1);
