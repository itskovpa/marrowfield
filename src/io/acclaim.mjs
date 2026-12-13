import { compose, identity, rotate, transform } from '../geometry/frame.mjs';

const axes = { rx: [1, 0, 0], ry: [0, 1, 0], rz: [0, 0, 1] };
const xyz = Object.keys(axes);
const metres = 0.056444;

function rotation(channels, angles) {
  return channels.reduce((frame, channel, index) =>
    compose(rotate(axes[channel], angles[index] * Math.PI / 180), frame), identity);
}

function numbers(values, count) {
  const result = values.map(Number);
  if (result.length !== count || !result.every(Number.isFinite)) throw new Error('Invalid Acclaim channel values');
  return result;
}

export function readCmu(asf, amc) {
  const [header, definitions, hierarchy] = asf.split(/:bonedata|:hierarchy/);
  if (!hierarchy || !/length\s+0\.45\s/.test(header) || !/angle\s+deg\s/.test(header) ||
      !/order\s+TX TY TZ RX RY RZ\s+axis XYZ\s+position 0 0 0\s+orientation 0 0 0\s/.test(header) ||
      !amc.includes(':FULLY-SPECIFIED') || !amc.includes(':DEGREES')) throw new Error('Expected CMU ASF and full degree AMC');
  const bones = new Map();
  for (const [, block] of definitions.matchAll(/\bbegin\b([\s\S]*?)\bend\b/g)) {
    const fields = Object.fromEntries(block.trim().split(/\r?\n/).map(line => {
      const [key, ...values] = line.trim().split(/\s+/);
      return [key, values];
    }));
    const { name: [name], direction, axis, dof = [] } = fields;
    if (axis.pop() !== 'XYZ' || dof.some(channel => !xyz.includes(channel)) || bones.has(name)) throw new Error('Unsupported bone');
    const angles = numbers(axis, 3);
    const length = numbers(fields.length, 1)[0] * metres;
    bones.set(name, { name, dof, length, offset: numbers(direction, 3).map(value => value * length),
      basis: rotation(xyz, angles), inverse: rotation([...xyz].reverse(), angles.reverse().map(value => -value)) });
  }
  const ordered = [], seen = new Set(['root']);
  for (const line of hierarchy.trim().split(/\r?\n/)) {
    const [parent, ...children] = line.trim().split(/\s+/);
    for (const name of children) {
      if (!seen.has(parent) || seen.has(name) || !bones.has(name)) throw new Error('Invalid or unordered hierarchy');
      bones.get(name).parent = parent;
      ordered.push(bones.get(name));
      seen.add(name);
    }
  }
  if (ordered.length !== bones.size) throw new Error('Incomplete skeleton');
  const samples = [];
  const required = ordered.filter(bone => bone.dof.length).length + 1;
  for (const line of amc.split(/\r?\n/)) {
    const [key, ...values] = line.trim().split(/\s+/);
    if (!key || key.startsWith('#') || key.startsWith(':')) continue;
    if (/^\d+$/.test(key)) {
      if (+key !== samples.length + 1) throw new Error('Nonconsecutive AMC frames');
      samples.push(new Map());
    } else {
      const count = key === 'root' ? 6 : bones.get(key)?.dof.length;
      if (!count || !samples.length || samples.at(-1).has(key)) throw new Error('Unexpected AMC channel');
      samples.at(-1).set(key, numbers(values, count));
    }
  }
  if (!samples.length || samples.some(sample => sample.size !== required)) throw new Error('Incomplete AMC');
  function rootAt(index) {
    return samples[index].get('root').slice(0, 3).map(value => value * metres);
  }
  function pose(index) {
    const sample = samples[index], root = sample.get('root');
    const world = Object.create(null);
    world.root = { frame: rotation(xyz, root.slice(3)), end: rootAt(index), index };
    for (const { name, parent, dof, basis, inverse, offset } of ordered) {
      const { frame: prior, end: start } = world[parent];
      const frame = dof.length ? compose(prior, compose(basis, compose(rotation(dof, sample.get(name)), inverse))) : prior;
      const end = transform(frame, offset).map((value, axis) => value + start[axis]);
      world[name] = { start, end, frame };
    }
    return world;
  }
  return { bones, count: samples.length, rootAt, pose };
}
