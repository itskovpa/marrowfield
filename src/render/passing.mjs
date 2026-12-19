import { articulatedFrames } from '../anatomy/articulation.mjs';
import { walkingView } from './walking.mjs';

// The trail records samples from the solver. It is never read by the
// controller. Sample at 30 Hz even if a display skips frames.
export function passView(canvas, rig) {
  const view = walkingView(canvas, rig);
  const trail = [];
  let trial, fit;
  Object.assign(view.camera, { guides: false, yaw: 2.45, tilt: .62, zoom: .96 });
  function attach(scene) {
    trial = scene;
    trail.length = 0;
    const { ball, goal } = scene;
    fit = [[[0, 0, -.2], .32], [[0, 1.7, 0], .32], [[0, 1.7, 1.45], .26],
      [[-1.1, 0, goal.z], .21], [[1.1, 0, goal.z], .21], [ball.position, .25]];
  }
  function advance(ticks) {
    const { result, state, ball } = trial;
    const interval = Math.round(1 / (30 * state.dt));
    while (ticks > 0 && result.status === 'moving') {
      const n = Math.min(ticks, interval - result.tick % interval);
      trial.advance(n);
      ticks -= n;
      if (result.contact && result.tick % interval === 0) trail.push(ball.position.slice());
    }
  }
  function drawGround(ctx, project, scale) {
    const { start, goal, ball, result } = trial;
    const { x, z, width } = goal, half = width / 2;
    const at = (u, v) => project(u, .002, v);
    const mint = '#85e4cd', amber = '#ffae66';
    function line(points, color, size, fill) {
      ctx.beginPath();
      for (const p of points) ctx.lineTo(...p);
      if (fill) {
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = size;
      ctx.stroke();
    }
    function disk(p, radius, color) {
      ctx.beginPath();
      ctx.arc(...p, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    const weight = Math.max(1.6, scale * .012);
    line([at(-1.16, z), at(1.16, z)], '#bfd6d36b', weight);
    for (let i = -10; i <= 10; i++) {
      const length = i % 5 ? .03 : .075;
      line([at(i / 10, z), at(i / 10, z + length)], '#cee6e180', weight * .6);
    }
    const a = x - half, b = x + half;
    line([at(a, z - .12), at(b, z - .12), at(b, z + .12), at(a, z + .12)], mint, weight, '#85e4cd3b');
    for (const edge of [a, b]) line([at(edge, z - .15), at(edge, z + .15)], mint, weight * 2.6);
    ctx.setLineDash([weight * 2.5, weight * 2.8]);
    line([at(start[0], start[2]), at(x, z)], mint, weight);
    ctx.setLineDash([]);
    disk(at(x, z), weight * 2, mint);
    if (result.contact) {
      const points = [at(start[0], start[2]), ...trail.map(p => at(p[0], p[2])), at(ball.position[0], ball.position[2])];
      line(points, '#0f1d22', weight * 2.5);
      line(points, amber, weight * 1.3);
      disk(points[0], weight * 1.7, amber);
    }
    if (result.crossing) {
      const hit = at(result.crossing.x, z);
      disk(hit, weight * 3, '#0f1d22');
      disk(hit, weight * 2, result.crossing.inside ? amber : '#ff8276');
    }
    ctx.restore();
  }
  function draw(width, height, density = 1, focus = null) {
    const { state, ball } = trial;
    const mass = focus ?? { x: 0, y: .9, z: 1.35 };
    fit.length = 6;
    if (state.bracing) for (const link of state.model.links) fit.push([link.site.position, .26]);
    view.render({ mass, prop: ball, feet: [], drawGround, fit: focus ? null : fit,
      segmentFrames: articulatedFrames(rig, state.model) }, width, height, density);
  }
  return { camera: view.camera, attach, advance, draw };
}
