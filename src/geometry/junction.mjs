export function opening(rows, start, count) {
  const at = (row, column) => row[(start + column + row.length) % row.length];
  const edge = (row, offset, step) => Array.from({ length: count }, (_, index) => at(row, offset + step * index));
  return [...edge(rows[0], 0, 1), ...rows.slice(0, -1).map(row => at(row, count)),
    ...edge(rows.at(-1), count, -1), ...rows.slice(1).reverse().map(row => at(row, 0))];
}

export function bridge(mesh, top, bottom, mirrored = false, blend) {
  const points = mesh.positions;
  const distance = (first, second) => {
    let sum = 0;
    for (let axis = 0; axis < 3; axis++) sum += (points[first * 3 + axis] - points[second * 3 + axis]) ** 2;
    return sum;
  };
  let start = 0;
  for (let index = 1; index < bottom.length; index++) {
    if (distance(top[0], bottom[index]) < distance(top[0], bottom[start])) start = index;
  }
  const upper = index => top[index % top.length];
  const lower = index => bottom[(index + start) % bottom.length];
  const stride = bottom.length + 1, costs = new Float64Array((top.length + 1) * stride);
  for (let row = 0; row <= top.length; row++) {
    for (let column = 0; column <= bottom.length; column++) {
      const index = row * stride + column;
      if (!index) continue;
      costs[index] = distance(upper(row), lower(column)) +
        Math.min(row ? costs[index - stride] : Infinity, column ? costs[index - 1] : Infinity);
    }
  }
  const triangle = (first, second, third) => {
    if (mirrored) mesh.indices.push(second, first, third);
    else mesh.indices.push(first, second, third);
  };
  let row = top.length, column = bottom.length;
  const startVertex = blend?.(upper(0), lower(0));
  let middle = startVertex;
  while (row || column) {
    const index = row * stride + column, first = upper(row), second = lower(column);
    const advance = !column || (row && costs[index - stride] < costs[index - 1]);
    const third = advance ? upper(--row) : lower(--column);
    if (!blend) {
      triangle(first, second, third);
      continue;
    }
    const next = row || column ? blend(upper(row), lower(column)) : startVertex;
    if (advance) {
      triangle(first, middle, third);
      triangle(middle, next, third);
      triangle(middle, second, next);
    } else {
      triangle(first, middle, next);
      triangle(next, middle, second);
      triangle(next, second, third);
    }
    middle = next;
  }
}

export function soften(mesh, vertices, passes) {
  const apply = junctionFilter(mesh, vertices);
  apply(mesh.positions, passes);
  apply(mesh.colors, passes);
}

// Compile the local adjacency once for junctions that move with the pose.
export function junctionFilter(mesh, vertices) {
  const neighbors = new Map(vertices.map(vertex => [vertex, []]));
  for (let index = 0; index < mesh.indices.length; index += 3) {
    for (let corner = 0; corner < 3; corner++) {
      const adjacent = neighbors.get(mesh.indices[index + corner]);
      if (adjacent) adjacent.push(mesh.indices[index + (corner + 1) % 3]);
    }
  }
  const scratch = new Float64Array(vertices.length);
  return (values, passes, strength = 0.4) => {
    for (let pass = 0; pass < passes; pass++) for (let axis = 0; axis < 3; axis++) {
      for (const [slot, vertex] of vertices.entries()) {
        const adjacent = neighbors.get(vertex);
        let sum = 0;
        for (const other of adjacent) sum += values[3 * other + axis];
        scratch[slot] = (1-strength) * values[3 * vertex + axis] + strength * sum / adjacent.length;
      }
      for (const [slot, vertex] of vertices.entries()) values[3 * vertex + axis] = scratch[slot];
    }
  };
}

export function webbing(mesh, rim, roots, mirrored, sample) {
  const rows = Array.from({ length: 5 }, (_, row) => Array.from({ length: roots.length * 4 + 1 }, (_, column) => {
    if (row && row < 4 && column % 4) return -1;
    return sample(column / 4, row / 2 - 1);
  }));
  const perimeter = opening(rows, 0, roots.length * 4);
  bridge(mesh, rim, perimeter, mirrored);
  for (const [index, root] of roots.entries()) bridge(mesh, opening(rows, 4 * index, 4), root, mirrored);
}
