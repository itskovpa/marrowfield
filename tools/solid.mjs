export function solid({ positions, indices }, limit) {
  const cell = coordinate => Math.floor(coordinate * 100);
  const key = (column, row) => column + row * 4096;
  const bins = new Map(), points = [];
  const project = ([across, height, depth]) => [across + 0.0873 * depth, height - 0.0517 * depth, depth];
  for (let offset = 0; offset < positions.length; offset += 3) points.push(project(positions.subarray(offset, offset + 3)));
  for (let index = 0; index < limit; index += 3) {
    const [left, top, start] = points[indices[index]];
    const [middle, center, next] = points[indices[index + 1]], [right, bottom, end] = points[indices[index + 2]];
    const width = middle - left, height = center - top, run = right - left, rise = bottom - top;
    const area = width * rise - run * height;
    if (!area) continue;
    const face = { left, top, start, width, height, run, rise, area, first: next - start, second: end - start };
    for (let row = cell(Math.min(top, center, bottom)); row <= cell(Math.max(top, center, bottom)); row++) {
      for (let column = cell(Math.min(left, middle, right)); column <= cell(Math.max(left, middle, right)); column++) {
        const id = key(column, row);
        if (!bins.has(id)) bins.set(id, []);
        bins.get(id).push(face);
      }
    }
  }
  return point => {
    const [across, height, depth] = project(point);
    let winding = 0;
    for (const face of bins.get(key(cell(across), cell(height))) ?? []) {
      const horizontal = across - face.left, vertical = height - face.top;
      const along = (horizontal * face.rise - vertical * face.run) / face.area;
      if (along < 0 || along > 1) continue;
      const side = (vertical * face.width - horizontal * face.height) / face.area;
      if (side < 0 || side + along > 1) continue;
      if (face.start + along * face.first + side * face.second > depth) winding += Math.sign(face.area);
    }
    return winding !== 0;
  };
}
