export function springSheet(mesh, sites) {
  const { indices, positions, normals } = mesh;
  const count = positions.length / 3;
  const offsets = new Uint32Array(count + 1);
  for (const vertex of indices) offsets[vertex + 1]++;
  for (let index = 0; index < count; index++) offsets[index + 1] += offsets[index];
  const cursor = offsets.slice(), adjacent = new Uint32Array(indices.length);
  for (let index = 0; index < indices.length; index++) {
    adjacent[cursor[indices[index]]++] = 3 * indices[index % 3 === 2 ? index - 2 : index + 1];
  }
  const target = new Float32Array(positions.length), displacement = new Float32Array(positions.length);

  function solve(support, normalGain, shearGain, lateral, iterations = 6) {
    for (const vertex of sites) {
      const start = 3 * vertex;
      const projection = support[start] * normals[start] + support[start + 1] * normals[start + 1] +
        support[start + 2] * normals[start + 2];
      for (let axis = start; axis < start + 3; axis++) {
        displacement[axis] = target[axis] = support[axis] * shearGain + normals[axis] * projection * (normalGain - shearGain);
      }
    }
    for (let pass = 0; pass < iterations; pass++) {
      for (const vertex of sites) {
        const begin = offsets[vertex], end = offsets[vertex + 1];
        const inverse = 1 / (1 + lateral * (end - begin));
        for (let axis = 0; axis < 3; axis++) {
          let sum = 0;
          for (let edge = begin; edge < end; edge++) sum += displacement[adjacent[edge] + axis];
          const index = 3 * vertex + axis;
          displacement[index] = (target[index] + lateral * sum) * inverse;
        }
      }
    }
    return displacement;
  }
  return { solve, displacement };
}
