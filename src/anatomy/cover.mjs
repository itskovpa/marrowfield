import { transform } from '../geometry/frame.mjs';
import { Surface } from '../geometry/surface.mjs';
import { springSheet } from '../physics/sheet.mjs';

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

export function fitCover({ source, owners }, rig, chains, rest) {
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
  const sheet = springSheet(source, [...regions.values()].flat());
  const shift = sheet.solve(support, 1, 0, 0.18);
  for (let index = 0; index < positions.length; index++) positions[index] += shift[index];
  Surface.updateNormals(source);
}
