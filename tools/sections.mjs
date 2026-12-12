const span = values => Math.max(...values) - Math.min(...values);

function slice(points, indices, height) {
  const section = [];
  for (let index = 0; index < indices.length; index++) {
    const first = points[indices[index]], second = points[indices[index % 3 === 2 ? index - 2 : index + 1]];
    if ((first[1] < height) === (second[1] < height)) continue;
    const fraction = (height - first[1]) / (second[1] - first[1]);
    section.push([first[0] + fraction * (second[0] - first[0]), first[2] + fraction * (second[2] - first[2])]);
  }
  if (!section.length) throw new Error('Empty shaft section');
  return section;
}

function station(points) {
  const heights = points.map(point => point[1]);
  const low = Math.min(...heights), extent = span(heights);
  return fraction => low + fraction * extent;
}

export function centers(points, indices, fractions) {
  const height = station(points);
  return fractions.map(fraction => {
    const level = height(fraction);
    const section = slice(points, indices, level);
    const [across, forward] = [0, 1].map(axis => {
      const values = section.map(point => point[axis]);
      return (Math.max(...values) + Math.min(...values)) / 2;
    });
    return [across, level, forward];
  });
}

export function diameters(points, indices, fractions) {
  const [lower, upper] = centers(points, indices, [0.2, 0.8]);
  const across = upper[0] - lower[0], up = upper[1] - lower[1], forward = upper[2] - lower[2];
  const plane = Math.hypot(across, up), length = Math.hypot(plane, forward);
  const aligned = points.map(([lateral, vertical, depth]) => {
    const axial = (across * lateral + up * vertical) / plane;
    return [(up * lateral - across * vertical) / plane, (plane * axial + forward * depth) / length,
      (plane * depth - forward * axial) / length];
  });
  const level = station(aligned);
  return fractions.map(fraction => {
    const section = slice(aligned, indices, level(fraction));
    let total = 0;
    for (let index = 0; index < 32; index++) {
      const angle = Math.PI * index / 32;
      total += span(section.map(([lateral, depth]) => lateral * Math.cos(angle) + depth * Math.sin(angle)));
    }
    return total / 32;
  });
}
