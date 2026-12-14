import { transform } from '../geometry/frame.mjs';
import { Surface } from '../geometry/surface.mjs';
import { springSheet } from '../physics/sheet.mjs';
import { measurePath } from './musculature.mjs';

export const strandRadius = scale => 0.0038 * scale;
export const bellyProfile = fraction => 0.12 + 0.88 * Math.sin(Math.PI * fraction);

export function restBelly(rest, chain, unit) {
  const { path } = unit, route = path.belly;
  const frame = rest[route ? route.start.frame : chain.parent];
  const start = transform(frame, route ? route.start.point : path.fixed);
  const tip = route ? route.end.point : path.moving;
  const end = transform(route ? rest[route.end.frame] : frame, tip);
  const delta = end.map((value, axis) => value - start[axis]);
  const length = Math.hypot(...delta), nominal = unit.bellyM ?? unit.restM;
  const along = delta.map(value => value / length);
  const inset = route ? (length - nominal) * 0.5 : Math.min(0.06 * length, length - nominal);
  return { frame, start, tip, length, nominal, along, inset };
}

function bindPaths(paths, binding, rig, support, rest) {
  const { positions, normals } = binding.source, scale = rig.body.scale;
  const bins = new Map(), weights = new Float32Array(binding.owners.length);
  const cell = value => Math.floor(value / (0.05 * scale));
  const key = (across, height, depth) => across + 256 * height + 65536 * depth;
  for (let vertex = 0; vertex < binding.owners.length; vertex++) {
    const offset = 3 * vertex;
    const id = key(cell(positions[offset]), cell(positions[offset + 1]), cell(positions[offset + 2]));
    if (!bins.has(id)) bins.set(id, []);
    bins.get(id).push(vertex);
  }
  const sites = new Set(), groups = [];
  for (const path of paths) {
    measurePath(path, rest);
    const links = [];
    for (const { center, radiusM, owner } of path.nodes.slice(1, -1)) {
      if (radiusM < 0.003 * scale) continue;
      const { area } = rig.parts[owner - 1];
      const [across, height, depth] = center;
      const range = Math.min(0.05 * scale, radiusM * 2.7 + 0.006 * scale);
      for (let column = cell(across - range); column <= cell(across + range); column++) {
        for (let row = cell(height - range); row <= cell(height + range); row++) {
          for (let layer = cell(depth - range); layer <= cell(depth + range); layer++) {
            const vertices = bins.get(key(column, row, layer));
            if (!vertices) continue;
            for (const vertex of vertices) {
              const part = rig.parts[binding.owners[vertex] - 1];
              if (area !== part.area || (part.side && part.side !== path.side)) continue;
              const offset = 3 * vertex;
              const lateral = positions[offset] - across, up = positions[offset + 1] - height, forward = positions[offset + 2] - depth;
              const squared = lateral ** 2 + up ** 2 + forward ** 2;
              if (squared >= range * range || lateral * normals[offset] + up * normals[offset + 1] + forward * normals[offset + 2] <= 0) continue;
              const weight = (1 - squared / (range * range)) ** 2;
              const lift = weight * Math.max(0, 1.5 * radiusM - Math.sqrt(squared));
              for (let axis = offset; axis < offset + 3; axis++) {
                const delta = normals[axis] * lift;
                if (Math.abs(delta) > Math.abs(support[axis])) support[axis] = delta;
              }
              weights[vertex] += weight;
              sites.add(vertex);
              links.push({ offset, gain: weight * (radiusM - path.tendonM) });
            }
          }
        }
      }
    }
    if (links.length) groups.push({ path, links });
  }
  for (const { links } of groups) for (const link of links) link.gain /= Math.max(1, weights[link.offset / 3]);
  function apply(frames, output) {
    let active = false;
    for (const { path, links } of groups) {
      measurePath(path, frames);
      const strain = path.thickness - 1;
      if (Math.abs(strain) < 1e-8) continue;
      active = true;
      for (const { offset, gain } of links) {
        const lift = gain * strain;
        for (let axis = offset; axis < offset + 3; axis++) output[axis] += normals[axis] * lift;
      }
    }
    return active;
  }
  return { apply, sites };
}

export function fitCover(binding, rig, chains, rest, paths) {
  const { source, owners } = binding;
  const { positions, normals } = source, { scale } = rig.body;
  const regions = new Map(), support = new Float32Array(positions.length);
  for (const chain of chains) for (const id of chain.owners) regions.set(id, []);
  for (let vertex = 0; vertex < owners.length; vertex++) regions.get(rig.parts[owners[vertex] - 1].id)?.push(vertex);
  const padding = 0.008 * scale, falloff = 0.012 * scale;
  for (const chain of chains) {
    const guides = chain.muscles.map(unit => ({ ...restBelly(rest, chain, unit), radius: unit.radiusM, tapered: true }));
    for (const fiber of chain.fibers) {
      const start = transform(rest[chain.parent], fiber.fixed), end = transform(rest[chain.parent], fiber.moving);
      const delta = end.map((value, axis) => value - start[axis]), nominal = Math.hypot(...delta);
      if (nominal) guides.push({ start, along: delta.map(value => value / nominal), nominal, inset: 0, radius: strandRadius(scale) });
    }
    for (const id of chain.owners) for (const vertex of regions.get(id)) {
      const offset = 3 * vertex;
      let lift = 0;
      for (const { start, along, nominal, inset, radius, tapered } of guides) {
        const across = positions[offset] - start[0], up = positions[offset + 1] - start[1], depth = positions[offset + 2] - start[2];
        const axial = across * along[0] + up * along[1] + depth * along[2];
        const length = Math.min(nominal, Math.max(0, axial - inset));
        const nearest = inset + length;
        const squared = (across - along[0] * nearest) ** 2 + (up - along[1] * nearest) ** 2 + (depth - along[2] * nearest) ** 2;
        if (squared >= (radius + padding + falloff) ** 2) continue;
        const extent = tapered ? radius * bellyProfile(length / nominal) : radius;
        const gap = extent + padding - Math.sqrt(squared);
        const pressure = gap >= falloff ? gap : Math.max(0, gap + falloff) ** 2 / (4 * falloff);
        lift = Math.max(lift, pressure);
      }
      if (!lift) continue;
      for (let axis = offset; axis < offset + 3; axis++) {
        const displacement = normals[axis] * lift;
        if (Math.abs(displacement) > Math.abs(support[axis])) support[axis] = displacement;
      }
    }
  }
  const response = bindPaths(paths, binding, rig, support, rest);
  const sheet = springSheet(source, new Set([...regions.values()].flat().concat([...response.sites])));
  const shift = sheet.solve(support, 1, 0, 0.18);
  for (let index = 0; index < positions.length; index++) positions[index] += shift[index];
  Surface.updateNormals(source);
  return response;
}
