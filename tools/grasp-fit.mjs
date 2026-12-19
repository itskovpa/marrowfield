// A coincident pivot doesn't rule out a twisted hand or a stretched armpit.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { buildSkin } from '../src/anatomy/skin.mjs';
import { poseRig } from '../src/anatomy/pose.mjs';
import { columnDot, transform } from '../src/geometry/frame.mjs';
import { somaBinding, somaRig } from '../src/motion/soma.mjs';
import { somaFit } from '../src/motion/soma-fit.mjs';

const { bodies, rest, axes, frames } = JSON.parse(readFileSync(0,'utf8'));
const rig = somaRig(buildRig(buildBody(JSON.parse(readFileSync(new URL('../examples/lift.json', import.meta.url))).body)));
const bind = somaBinding(rig,bodies,rest,axes), fit = somaFit(rig.body,bodies,rest);
const sites = new Map(rig.parts.map(part => [part.id,part.landmarks[0].point]));
const skin = buildSkin(rig);
const { indices, owners, positions } = skin.deform(poseRig(rig));
const original = positions.slice();
const distance = (p,a,b) => Math.hypot(p[a]-p[b], p[a+1]-p[b+1], p[a+2]-p[b+2]);
const edges = [], thumbEdges = [];
for (let i=0; i<indices.length; i++) {
  const a = indices[i], b = indices[i%3 === 2 ? i-2 : i+1];
  if (a >= b || a >= skin.shellEnd || b >= skin.shellEnd) continue;
  const first = rig.parts[owners[a]-1], second = rig.parts[owners[b]-1];
  if (first.id === 'right:thumb-0' || second.id === 'right:thumb-0' ||
      (first.id === 'right:capitate' && second.id === 'right:capitate')) {
    thumbEdges.push([3*a,3*b,distance(original,3*a,3*b)]);
  }
  const key = first.frame;
  if (key !== 'chest' && key !== 'C5' && !key.endsWith(':humerus')) continue;
  if (original[a*3+1] < 1.28) continue;
  edges.push([3*a,3*b,distance(original,3*a,3*b)]);
}
assert(edges.length > 1000 && frames.length >= 20);
assert(thumbEdges.length > 100);
let stretch = 0, web = 0, gap = 0;
for (const frame of frames) {
  const state = bind(frame), { segmentFrames } = state;
  const { joints, worst } = fit.measure(frame,state);
  gap = Math.max(gap, joints[worst].distance);
  const ulna = segmentFrames['right:ulna'], radius = segmentFrames['right:radius'];
  const turn = Math.atan2(-columnDot(ulna,0,radius,2), columnDot(ulna,2,radius,2));
  assert(Math.abs(turn*180/Math.PI-frame.wrist[0]) < .001);
  assert.equal(Object.keys(frame.sites).length,34);
  for (const [name,[z,x,y]] of Object.entries(frame.sites)) {
    const [a,b,c] = transform(segmentFrames[name],sites.get(name));
    gap = Math.max(gap, Math.hypot(a-x,b-y,c-z));
  }
  const p = skin.deform(segmentFrames).positions;
  for (const [a,b,length] of edges) stretch = Math.max(stretch,distance(p,a,b)-length);
  for (const [a,b,length] of thumbEdges) web = Math.max(web,distance(p,a,b)-length);
}
console.log('Maximum shoulder / neck edge extension', (stretch*1000).toFixed(2), 'mm, pivot gap', (gap*1e6).toFixed(2), 'µm');
assert(gap < 4e-6);
assert(stretch < .035);
console.log('Maximum thumb base / palm edge extension', (web*1000).toFixed(2), 'mm');
assert(web < .012);
