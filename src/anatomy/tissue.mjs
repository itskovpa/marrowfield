import { rotate, transform } from '../geometry/frame.mjs';
import { Surface } from '../geometry/surface.mjs';
import { springSheet } from '../physics/sheet.mjs';
import { bellyLength } from '../physics/muscle.mjs';
import { poseRig } from './pose.mjs';
import { buildSkin } from './skin.mjs';

function bindBelly(source, candidates, unit, rest, chain) {
  const { path } = unit;
  const route = path.belly;
  const frame = rest[route ? route.start.frame : chain.parent];
  const start = transform(frame, route ? route.start.point : path.fixed);
  const tip = route ? route.end.point : path.moving;
  const end = transform(frame, tip);
  const delta = end.map((value, axis) => value - start[axis]);
  const length = Math.hypot(...delta);
  const along = delta.map(value => value / length);
  const anchors = [], nominal = unit.bellyM ?? unit.restM;
  const spread = unit.radiusM * (route ? 1.5 : 1);
  for (const vertex of candidates) {
    const index = 3 * vertex;
    const offset = start.map((value, axis) => source.positions[index + axis] - value);
    const axial = offset[0] * along[0] + offset[1] * along[1] + offset[2] * along[2];
    const fraction = (axial - (route ? (length - nominal) * 0.5 : 0.06 * length)) / nominal;
    if (fraction <= 0 || fraction >= 1) continue;
    const radial = offset.map((value, axis) => value - along[axis] * axial);
    const distance = Math.hypot(...radial);
    if (!distance || distance > spread * 3.3) continue;
    const belly = Math.sin(Math.PI * fraction);
    const gap = Math.max(0, distance - (0.12 + 0.88 * belly) * unit.radiusM);
    const weight = belly * Math.exp(-0.5 * (gap / spread) ** 2);
    anchors.push({ index, weight, fraction, radial: radial.map(value => value / distance) });
  }
  const { hinge, angle } = chain;
  const sweep = new Float32Array(angle.length * 3);
  const spans = new Float64Array(angle.length);
  for (const [sample, bend] of angle.entries()) {
    if (route && route.start.frame === route.end.frame) {
      spans[sample] = length;
      continue;
    }
    const guide = path.wrap && bend > path.wrap.onset ? path.wrap.contact(bend, 0) :
      transform(rotate(hinge.axis, bend, hinge.pivot), tip);
    const moved = transform(frame, guide).map((value, axis) => value - start[axis]);
    const span = Math.hypot(...moved);
    spans[sample] = span;
    for (let axis = 0; axis < 3; axis++) sweep[sample * 3 + axis] = moved[axis] / span - along[axis];
  }
  return { unit, along, anchors, sweep, spans, nominal };
}

export function buildTissue(rig, chains, skin = buildSkin(rig)) {
  const rest = poseRig(rig);
  const { source, owners } = skin;
  const regions = new Map(), bindings = [];
  for (const chain of chains) for (const id of chain.owners) regions.set(id, []);
  for (let index = 0; index < owners.length; index++) regions.get(rig.parts[owners[index] - 1].id)?.push(index);
  for (const chain of chains) {
    const candidates = chain.owners.flatMap(id => regions.get(id));
    for (const unit of chain.muscles) bindings.push(bindBelly(source, candidates, unit, rest, chain));
  }
  const sites = Uint32Array.from([...regions.values()].flat());
  const fascia = springSheet(source, sites), dermis = springSheet(source, sites);
  const support = new Float32Array(source.positions.length), inner = new Float32Array(source.positions.length);
  const colors = new Uint8ClampedArray(source.positions.length);
  const covered = new Uint8Array(owners.length);
  for (const vertex of sites) {
    if (source.positions[vertex * 3 + 1] < 1.56 * rig.body.scale) covered[vertex] = 1;
  }
  const panels = source.indices.filter((_, index, indices) => {
    const start = index - index % 3;
    return covered[indices[start]] && covered[indices[start + 1]] && covered[indices[start + 2]];
  });
  function solve(frame, coupling = 1, transfer = 1) {
    support.fill(0);
    for (const { unit, along, anchors, sweep, nominal, spans } of bindings) {
      const length = unit.bellyM ? Math.min(spans[frame], bellyLength(unit, frame)) : unit.length[frame];
      const bulge = unit.radiusM * (Math.sqrt(nominal / length) - 1);
      const travel = length - nominal;
      for (const { index, weight, fraction, radial } of anchors) {
        for (let axis = 0; axis < 3; axis++) {
          const drift = sweep[frame * 3 + axis] * length;
          support[index + axis] += weight * (radial[axis] * bulge + (along[axis] * travel * 0.28 + drift) * fraction);
        }
      }
    }
    fascia.solve(support, coupling, coupling, 0.14);
    return dermis.solve(fascia.displacement, transfer * 0.9, transfer * 0.23, 0.09);
  }
  function deform(frames, frame, layer = 'skin') {
    const outer = solve(frame);
    if (layer === 'skin') return Surface.updateNormals(skin.deform(frames, outer));
    if (layer !== 'fascia') throw new RangeError('Expected skin or fascia');
    const shift = fascia.displacement;
    for (const vertex of sites) {
      const index = vertex * 3;
      const intensity = Math.min(1, Math.hypot(shift[index], shift[index + 1], shift[index + 2]) / (0.005 * rig.body.scale));
      colors[index] = 76 + 165 * intensity;
      colors[index + 1] = 149 + 67 * intensity;
      colors[index + 2] = 154 - 33 * intensity;
      for (let axis = index; axis < index + 3; axis++) inner[axis] = shift[axis] - source.normals[axis] * 0.005 * rig.body.scale;
    }
    return { ...Surface.updateNormals(skin.deform(frames, inner)), indices: panels, colors, name: 'Fascia' };
  }
  return { deform, solve, bindings, sites, fascia, dermis };
}
