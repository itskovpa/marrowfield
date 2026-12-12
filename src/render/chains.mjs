import { compose, rotate, transform } from '../geometry/frame.mjs';
import { Surface } from '../geometry/surface.mjs';
import { fiberTorque } from '../physics/fiber.mjs';
import { bellyRadius } from '../physics/muscle.mjs';

const tendon = [242, 219, 171], slack = [96, 182, 180], taut = [255, 177, 64];

function spindle(rows, sides, taper) {
  const shape = new Surface();
  const points = Array.from({ length: rows + 1 }, (_, index) => [0, index / rows, 0]);
  shape.sweep(points, points.map(([, fraction]) => taper ? 0.12 + 0.88 * Math.sin(Math.PI * fraction) : 1), sides);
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

export function chainRenderer(scale) {
  const strand = spindle(1, 8, false), belly = spindle(14, 16, true);
  return (draw, chain, frames, frame, layer, id) => {
    const { hinge, fibers, muscles } = chain;
    const parent = frames[chain.parent], angle = chain.angle[frame];
    const rotation = rotate(hinge.axis, angle, hinge.pivot);
    fiberTorque(fibers, angle, chain.speed[frame]);
    for (const fiber of fibers) {
      strand(draw, parent, fiber.fixed, transform(rotation, fiber.moving), 0.0038 * scale,
        fiber.tensionN > 0 ? taut : slack, id);
    }
    if (layer === 'ligaments') return;
    for (const unit of muscles) {
      const { path } = unit;
      const start = path.fixed, end = path.tangent ?? transform(rotation, path.moving);
      const axis = end.map((value, index) => value - start[index]);
      const length = Math.hypot(...axis), contractile = unit.length[frame];
      const point = distance => start.map((value, index) => value + distance * axis[index] / length);
      const offset = Math.min(0.06 * length, Math.max(0, length - contractile));
      const activation = unit.activity[frame];
      strand(draw, parent, start, end, 0.0045 * scale, tendon, id);
      belly(draw, parent, point(offset), point(offset + contractile), bellyRadius(unit, contractile),
        [186 + 100 * activation, 63 + 80 * activation, 53 + 22 * activation], id);
      if (path.wrapM) {
        let last = end;
        for (let index = 1; index <= 12; index++) {
          const arc = index / 12 * (path.arcRad + angle);
          const next = [0, -path.wrapM * Math.sin(arc), -path.wrapM * Math.cos(arc)];
          strand(draw, parent, last, next, 0.0045 * scale, tendon, id);
          last = next;
        }
      }
    }
  };
}
