export const fiberColors = ['#85e4cd', '#ceb2ff'];

export function drawFiber(context, start, end, color, tensionN, size = 1) {
  const pulling = tensionN > 0;
  context.save();
  context.lineCap = 'round';
  if (!pulling) context.setLineDash([3 * size, 6 * size]);
  context.beginPath();
  context.moveTo(...start);
  context.lineTo(...end);
  const width = (pulling ? 3 + Math.min(3, tensionN / 50) : 2) * size;
  context.lineWidth = width + 3 * size;
  context.strokeStyle = '#0b1618';
  context.stroke();
  context.lineWidth = width;
  context.strokeStyle = color;
  context.stroke();
  context.setLineDash([]);
  context.lineWidth = 2 * size;
  context.fillStyle = '#0b1618';
  for (const point of [start, end]) {
    context.beginPath();
    context.arc(...point, 4 * size, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  }
  context.restore();
}
