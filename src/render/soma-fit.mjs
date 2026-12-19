const chains = [[2,1,0,18,20,6,7,8], [19,5,4,3,9,10,11,21]];
const mid = (a,b) => [(a[0]+b[0])/2, (a[1]+b[1])/2];

export function drawFit(ctx, project, joints, selected, mode) {
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  function stroke(points, color, width) {
    ctx.beginPath();
    for (const point of points) ctx.lineTo(...point);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function draw(key, color, radius) {
    const points = joints.map(j => project(...j[key]));
    const lines = chains.map(chain => chain.map(i => points[i]));
    lines.push([mid(points[3], points[9]), ...points.slice(12,18)]);
    for (const line of lines) {
      stroke(line, '#09181acc', 4);
      stroke(line, color, 2);
    }
    for (const [i, p] of points.entries()) {
      ctx.beginPath();
      ctx.arc(...p, radius + (i === selected ? 2 : 0), 0, Math.PI*2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#0a2528';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
  }
  if (mode !== 'rig') draw('soma', '#ffad51', 5);
  if (mode !== 'soma') draw('rig', '#68f1dc', 3.4);
  if (mode === 'both' && selected >= 0) {
    const joint = joints[selected];
    const a = project(...joint.rig), b = project(...joint.soma);
    stroke([a,b], '#ffffff', 1.5);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(...mid(a,b), Math.hypot(a[0]-b[0], a[1]-b[1])/2 + 11, 0, 2*Math.PI);
    ctx.stroke();
  }
  ctx.restore();
}
