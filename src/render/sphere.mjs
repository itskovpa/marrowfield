import { compose } from '../geometry/frame.mjs';

const meshes = new WeakMap();

// Contrasting seams and unequal caps make the solved spin visible.
function panels(prop) {
  const mesh = { positions: [], normals: [], indices: [], colors: [] };
  const amber = [255, 146, 47], cream = [255, 237, 191], ink = [22, 52, 56], mint = [99, 215, 187];
  const rows = 32, columns = 48;
  for (let row = 0; row <= rows; row++) {
    const latitude = (row / rows - .5) * Math.PI;
    const y = Math.sin(latitude), r = Math.cos(latitude);
    for (let col = 0; col < columns; col++) {
      const longitude = col * 2 * Math.PI / columns;
      const x = r * Math.cos(longitude), z = r * Math.sin(longitude);
      mesh.positions.push(prop.radius * x, prop.radius * y, prop.radius * z);
      mesh.normals.push(x, y, z);
      const seam = row === 16 || col % 12 === 0;
      const color = row <= 4 ? ink : row >= 28 ? mint : seam ? ink : row === 18 || row === 19 ? cream : amber;
      mesh.colors.push(...color);
      if (row === rows) continue;
      const a = row * columns + col, b = row * columns + (col + 1) % columns;
      if (row !== rows - 1) mesh.indices.push(a, a + columns, b + columns);
      if (row) mesh.indices.push(a, b + columns, b);
    }
  }
  meshes.set(prop, mesh);
  return mesh;
}

export function drawSphere(raster, view, scale, prop) {
  const matrix = prop.rotation.slice();
  for (let k = 0; k < 3; k++) matrix[k * 4 + 3] = prop.position[k];
  raster.draw(meshes.get(prop) ?? panels(prop), compose(view, matrix), scale, null, 3);
}
