import { compose, rotate } from '../geometry/frame.mjs';

const cache = new WeakMap();

// Flat-shaded faces share the character depth buffer. Bands mark the
// physical top and bottom of the collision box.
export function boxGeometry(box) {
  const mesh = { positions: [], normals: [], indices: [], colors: [] };
  const extent = [box.width / 2, box.height / 2, box.depth / 2];
  const amber = [255, 164, 71], dark = [61, 77, 80], white = [255, 236, 195];
  function face(i, sign, lo, hi, color) {
    const j = (i + 1) % 3, k = (i + 2) % 3, p = [0, 0, 0], n = [0, 0, 0];
    const start = mesh.positions.length / 3;
    n[i] = sign;
    p[i] = sign * extent[i];
    for (const [a, b] of [[-1,-1], [1,-1], [1,1], [-1,1]]) {
      p[j] = (j === 1 ? a < 0 ? lo : hi : a) * extent[j];
      p[k] = (k === 1 ? b < 0 ? lo : hi : b) * extent[k];
      mesh.positions.push(...p);
      mesh.normals.push(...n);
      mesh.colors.push(...color);
    }
    const order = sign > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const index of order) mesh.indices.push(index + start);
  }
  for (const sign of [-1, 1]) {
    face(1, sign, -1, 1, amber);
    for (const axis of [0, 2]) {
      face(axis, sign, -1, -.83, dark);
      face(axis, sign, -.83, .55, box.kind === 'hurdle' ? amber : [164, 84, 55]);
      face(axis, sign, .55, .74, white);
      face(axis, sign, .74, 1, amber);
    }
  }
  cache.set(box, mesh);
  return mesh;
}

export function drawObstacle(raster, view, scale, box) {
  if (box.mesh) {
    raster.draw(box.mesh, compose(view, box.frame), scale, box.color, 2);
    return;
  }
  const matrix = rotate([0, 1, 0], box.yaw);
  matrix[3] = box.x;
  matrix[7] = box.height / 2;
  matrix[11] = box.z;
  raster.draw(cache.get(box) ?? boxGeometry(box), compose(view, matrix), scale, null, 2);
}
