// One shared definition of the physical and visible hands. Emit wrist-local
// landmarks in metres, ranges in degrees (MJCF) and motor targets in radians.
import { readFileSync } from 'node:fs';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { handShape } from '../src/motion/gesture.mjs';
import { controls } from '../examples/pose.mjs';

const body = buildBody(JSON.parse(readFileSync(new URL('../examples/lift.json', import.meta.url))).body);
const { digits, arm } = buildRig(body);
const ranges = new Map(Object.values(controls).flat().map(([name,,lo,hi]) => [name,[lo,hi]]));
const relative = ([x,y,z]) => [x,y+body.forearmM,z];
const chains = digits.map(chain => chain.filter(link => link.controls.length).map(link => ({
  id: link.id, start: relative(link.pivot),
  end: relative(arm.parts.find(part => part.id === link.id).landmarks[1].point),
  axes: link.controls.map(([name,axis]) => ({ name,axis,range: ranges.get(name) })),
})));
const names = chains.flatMap(chain => chain.flatMap(link => link.axes.map(a => a.name)));
const targets = Array.from({ length: 101 }, (_,i) => {
  const pose = handShape(i/100, 0, 0, { stretch: body.handM/.176 });
  return names.map(name => pose[name]);
});
console.log(JSON.stringify({ chains, targets }));
