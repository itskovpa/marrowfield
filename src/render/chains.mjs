import { compose, identity, rotate, transform } from '../geometry/frame.mjs';
import { Surface } from '../geometry/surface.mjs';
import { fiberTorque } from '../physics/fiber.mjs';
import { bellyLength, bellyRadius } from '../physics/muscle.mjs';
import { bellyProfile, strandRadius } from '../anatomy/cover.mjs';

const tendon = [242, 219, 171], slack = [96, 182, 180], taut = [255, 177, 64];

function spindle(rows, sides, taper) {
  const shape = new Surface();
  const points = Array.from({ length: rows + 1 }, (_, index) => [0, index / rows, 0]);
  shape.sweep(points, points.map(([, fraction]) => taper ? bellyProfile(fraction) : 1), sides);
  const source = shape.compile();
  const mesh = { ...source, name: taper ? 'Belly' : 'Strand', positions: source.positions.slice(), normals: source.normals.slice() };
  return (draw, parent, start, end, radius, color, id) => {
    const [across, up, depth] = end.map((value, axis) => value - start[axis]);
    const length = Math.hypot(across, up, depth);
    if (length < 1e-8) return;
    const plane = Math.hypot(across, up);
    const cosine = plane ? up / plane : 1, sine = plane ? across / plane : 0;
    const frame = [cosine, across / length, -sine * depth / length, start[0],
      -sine, up / length, -cosine * depth / length, start[1], 0, depth / length, plane / length, start[2]];
    for (let index = 0; index < source.positions.length; index += 3) {
      const normalY = source.normals[index + 1] * radius / length;
      const inverse = 1 / Math.sqrt(source.normals[index] ** 2 + normalY ** 2 + source.normals[index + 2] ** 2);
      mesh.positions[index] = source.positions[index] * radius;
      mesh.positions[index + 1] = source.positions[index + 1] * length;
      mesh.positions[index + 2] = source.positions[index + 2] * radius;
      mesh.normals[index] = source.normals[index] * inverse;
      mesh.normals[index + 1] = normalY * inverse;
      mesh.normals[index + 2] = source.normals[index + 2] * inverse;
    }
    draw(mesh, compose(parent, frame), color, id);
  };
}

export function chainRenderer(scale, elbow) {
  const strand = spindle(1, 8, false), belly = spindle(14, 16, true);
  return (draw, chain, frames, frame, layer, id) => {
    const { hinge, fibers, muscles } = chain;
    const parent = frames[chain.parent], angle = chain.angle?.[frame];
    const rotation = angle === undefined ? null : rotate(hinge.axis, angle, hinge.pivot);
    if (rotation) {
      fiberTorque(fibers, angle, chain.speed[frame]);
      for (const fiber of fibers) {
        strand(draw, parent, fiber.fixed, transform(rotation, fiber.moving), strandRadius(scale),
          fiber.tensionN > 0 ? taut : slack, id);
      }
    }
    if (layer === 'ligaments') return;
    for (const unit of muscles) {
      const { path } = unit;
      const activation = unit.activity?.[frame] ?? 0;
      const color = [186 + 100 * activation, 63 + 80 * activation, 53 + 22 * activation];
      const radius = Math.min(0.003 * scale, 0.2 * unit.radiusM);
      if (path.spans) {
        for (const span of path.spans) {
          const start = transform(frames[span.start.frame], span.start.point);
          const end = transform(frames[span.end.frame], span.end.point);
          strand(draw, identity, start, end, radius, tendon, id);
          if (span !== path.belly) continue;
          const delta = end.map((value, axis) => value - start[axis]);
          const length = Math.hypot(...delta);
          const fraction = Math.min(1, (rotation ? bellyLength(unit, frame) : unit.bellyM) / length);
          const tip = sign => start.map((value, axis) => value + 0.5 * (1 + sign * fraction) * delta[axis]);
          const width = unit.radiusM * Math.sqrt(unit.bellyM / (fraction * length));
          belly(draw, identity, tip(-1), tip(1), width, color, id);
        }
        continue;
      }
      if (!rotation) {
        const distal = chain.key === 'lean' ? 'chest' : chain.key === 'nod' ? 'head' :
          `${chain.side}:${chain.key === 'wrist' ? 'hand' : unit.insertion.bone}`;
        const local = point => chain.key === 'reach' ? point.map((value, axis) => value - elbow[axis]) : point;
        const start = transform(parent, path.fixed), end = transform(frames[distal], local(path.moving));
        const delta = end.map((value, axis) => value - start[axis]);
        const length = Math.hypot(...delta), tip = start.map((value, axis) => value + 0.72 * delta[axis]);
        strand(draw, parent, unit.origin.point, path.fixed, radius, tendon, id);
        belly(draw, identity, start, tip, bellyRadius(unit, Math.max(unit.restM * 0.6, length * 0.72)), color, id);
        strand(draw, identity, tip, transform(frames[distal], local(unit.insertion.point)), radius, tendon, id);
        continue;
      }
      const start = path.fixed, insertion = transform(rotation, path.moving);
      const wrapped = path.wrap && angle > path.wrap.onset;
      const end = wrapped ? path.wrap.contact(angle, 0) : insertion;
      const axis = end.map((value, index) => value - start[index]);
      const length = Math.hypot(...axis), contractile = unit.length[frame];
      const point = distance => start.map((value, index) => value + distance * axis[index] / length);
      const offset = Math.min(0.06 * length, Math.max(0, length - contractile));
      strand(draw, parent, unit.origin.point, start, radius, tendon, id);
      strand(draw, parent, start, end, radius, tendon, id);
      if (path.moving !== unit.insertion.point) {
        strand(draw, parent, end, transform(rotation, unit.insertion.point), radius, tendon, id);
      }
      belly(draw, parent, point(offset), point(offset + contractile), bellyRadius(unit, contractile), color, id);
      if (wrapped) {
        let last = end;
        const segments = Math.ceil(8 * (angle - path.wrap.onset));
        for (let index = 1; index <= segments; index++) {
          const next = path.wrap.contact(angle, index / segments);
          strand(draw, parent, last, next, radius, tendon, id);
          last = next;
        }
        strand(draw, parent, last, insertion, radius, tendon, id);
      }
    }
  };
}
