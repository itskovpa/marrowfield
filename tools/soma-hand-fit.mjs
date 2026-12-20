import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { transform } from '../src/geometry/frame.mjs';
import { somaBinding, somaRig } from '../src/motion/soma.mjs';
import { checkFist } from './check-fist.mjs';

const { bodies, rest, axes, frames } = JSON.parse(readFileSync(0,'utf8'));
const rig = somaRig(buildRig(buildBody(JSON.parse(readFileSync(new URL('../examples/lift.json', import.meta.url))).body)));
const skin = buildSkin(rig), bind = somaBinding(rig,bodies,rest,axes);
const checks = ['left','right'].map(side => checkFist(rig,skin,side));
const parts = new Map(rig.parts.map(part => [part.id,part]));
let peak = 0;
for (const [i,frame] of frames.entries()) {
  const { segmentFrames } = bind(frame);
  for (const [id,[z,x,y]] of Object.entries(frame.sites)) {
    const [a,b,c] = transform(segmentFrames[id],parts.get(id).landmarks[0].point);
    peak = Math.max(peak, Math.hypot(a-x,b-y,c-z));
  }
  for (const check of checks) check(segmentFrames,frame.time,frame.closed ?? i === 50,frame.pinch);
}
assert(peak < 4e-6, peak);
console.log('Thumb clearance, fist order and 34 moving finger links passed. Max pivot gap',peak,'m');
