export function createRaster(canvas) {
  const context = canvas.getContext('2d');
  let width, height, image, depth, ids;
  let screen = new Float32Array(0);

  function begin(pixelWidth, pixelHeight) {
    if (width !== pixelWidth || height !== pixelHeight) {
      width = canvas.width = pixelWidth;
      height = canvas.height = pixelHeight;
      image = context.createImageData(width, height);
      depth = new Float32Array(width * height);
      ids = new Uint16Array(width * height);
    } else {
      image.data.fill(0);
      ids.fill(0);
    }
    depth.fill(-Infinity);
  }

  function draw(mesh, frame, scale, color, id, opacity = 255) {
    const { positions, normals, indices, colors, owners } = mesh;
    const pixels = image.data;
    if (screen.length < positions.length * 4 / 3) screen = new Float32Array(positions.length * 4 / 3);
    for (let offset = 0, dest = 0; offset < positions.length; offset += 3, dest += 4) {
      const posX = positions[offset], posY = positions[offset + 1], posZ = positions[offset + 2];
      screen[dest] = width / 2 + scale * (frame[0] * posX + frame[1] * posY + frame[2] * posZ + frame[3]);
      screen[dest + 1] = height / 2 - scale * (frame[4] * posX + frame[5] * posY + frame[6] * posZ + frame[7]);
      screen[dest + 2] = frame[8] * posX + frame[9] * posY + frame[10] * posZ + frame[11];
      const normX = normals[offset], normY = normals[offset + 1], normZ = normals[offset + 2];
      const facing = frame[8] * normX + frame[9] * normY + frame[10] * normZ;
      const right = frame[0] * normX + frame[1] * normY + frame[2] * normZ;
      const up = frame[4] * normX + frame[5] * normY + frame[6] * normZ;
      const key = Math.max(0, -0.5 * right + 0.67 * up + 0.55 * facing);
      const rim = Math.max(0, 0.9 * right + 0.27 * up - 0.35 * facing);
      screen[dest + 3] = colors ? 0.5 + 0.55 * key + 0.36 * rim ** 2 + 0.06 * key ** 10 :
        0.29 + 0.69 * key + 0.38 * rim ** 2 + 0.13 * key ** 10;
    }
    const mirrored = frame[0] * (frame[5] * frame[10] - frame[6] * frame[9]) +
      frame[1] * (frame[6] * frame[8] - frame[4] * frame[10]) + frame[2] * (frame[4] * frame[9] - frame[5] * frame[8]) < 0;
    for (let index = 0; index < indices.length; index += 3) {
      const first = indices[index] * 4, second = indices[index + 1] * 4, third = indices[index + 2] * 4;
      const startX = screen[first], startY = screen[first + 1];
      const edgeX = screen[second] - startX, edgeY = screen[second + 1] - startY;
      const sideX = screen[third] - startX, sideY = screen[third + 1] - startY;
      const area = edgeX * sideY - edgeY * sideX;
      if (mirrored ? area <= 0 : area >= 0) continue;
      const left = Math.max(0, Math.ceil(Math.min(startX, screen[second], screen[third])));
      const right = Math.min(width - 1, Math.floor(Math.max(startX, screen[second], screen[third])));
      const low = Math.max(0, Math.ceil(Math.min(startY, screen[second + 1], screen[third + 1])));
      const high = Math.min(height - 1, Math.floor(Math.max(startY, screen[second + 1], screen[third + 1])));
      for (let row = low; row <= high; row++) {
        for (let column = left; column <= right; column++) {
          const along = ((column - startX) * sideY - (row - startY) * sideX) / area;
          const across = ((row - startY) * edgeX - (column - startX) * edgeY) / area;
          const rest = 1 - along - across;
          if (along < 0 || across < 0 || rest < 0) continue;
          const location = row * width + column;
          const distance = rest * screen[first + 2] + along * screen[second + 2] + across * screen[third + 2];
          if (distance <= depth[location]) continue;
          depth[location] = distance;
          ids[location] = owners ? owners[first / 4] : id;
          const intensity = rest * screen[first + 3] + along * screen[second + 3] + across * screen[third + 3];
          const address = location * 4;
          if (colors) {
            for (let channel = 0; channel < 3; channel++) {
              pixels[address + channel] = intensity * (rest * colors[first * 0.75 + channel] +
                along * colors[second * 0.75 + channel] + across * colors[third * 0.75 + channel]);
            }
          } else {
            pixels[address] = intensity * color[0];
            pixels[address + 1] = intensity * color[1];
            pixels[address + 2] = intensity * color[2];
          }
          pixels[address + 3] = opacity;
        }
      }
    }
  }

  function pick(horizontal, vertical) {
    const column = Math.floor(horizontal * width / canvas.clientWidth);
    const row = Math.floor(vertical * height / canvas.clientHeight);
    return ids?.[row * width + column] ?? 0;
  }

  return { begin, draw, pick, clearDepth: () => depth.fill(-Infinity), finish: () => context.putImageData(image, 0, 0) };
}
