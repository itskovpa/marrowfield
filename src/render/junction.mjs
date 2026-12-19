import { walkingView } from './walking.mjs';
import { worldFrames } from './shared.mjs';

export const routeColors = ['#89e7cf', '#ffb578', '#b9afff'];

export function replayPose(rig, actor, sample) {
  const links = actor.links.map(({ name, bind }, i) => ({
    name, bind, frame: sample.pose.subarray(12 * i, 12 * i + 12),
  }));
  return worldFrames(rig, { ...actor, state: { model: { links } } });
}

export function junctionView(canvas, rig) {
  const view = walkingView(canvas, rig);
  let sphere;
  view.camera.guides = false;
  function draw(record, index, width, height, { overview = false, yaw = -.74, density = 1 } = {}) {
    const { frames, cast } = record;
    const { people, prop, boxes } = frames[index];
    const fit = [];
    let x = 0, z = 0;
    for (const [i, p] of people.entries()) {
      x += p.x / people.length;
      z += p.z / people.length;
      // Use recent centers for a steadier camera through a footfall.
      const prev = frames[Math.max(0, index - 6)].people[i];
      const u = (p.x + prev.x) / 2, v = (p.z + prev.z) / 2;
      fit.push([[u, 0, v], .48], [[u, 1.75, v], .38]);
      if (overview) {
        const { lane, fx, fz } = cast[i];
        fit.push([[lane.x, 0, lane.z], .48], [[lane.x + fx * lane.distance, 0, lane.z + fz * lane.distance], .48]);
      }
    }
    // Keep a stable render object so all saved ball poses reuse one mesh.
    if (prop) {
      fit.push([prop.position, prop.radius + .12]);
      if (sphere?.radius !== prop.radius) sphere = {};
      Object.assign(sphere, prop);
    }
    for (const b of boxes) {
      for (const side of [-1, 1]) fit.push([[b.x + side * b.width / 2, b.height / 2, b.z], .48]);
    }
    Object.assign(view.camera, { yaw, tilt: overview ? 1.03 : .4, zoom: .91 });
    function ground(ctx, project, scale) {
      ctx.save();
      ctx.lineCap = ctx.lineJoin = 'round';
      const weight = Math.max(1.6, scale * .014);
      const at = p => project(p.x, .002, p.z);
      for (const [i, p] of people.entries()) {
        const { lane, fx, fz } = cast[i], color = routeColors[i % routeColors.length];
        const goal = { x: lane.x + fx * lane.distance, z: lane.z + fz * lane.distance };
        ctx.strokeStyle = color + '88';
        ctx.lineWidth = weight;
        ctx.setLineDash([weight * 2.4, weight * 3.2]);
        ctx.beginPath();
        ctx.moveTo(...at(lane));
        ctx.lineTo(...at(goal));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = color;
        ctx.lineWidth = weight * 1.5;
        ctx.beginPath();
        ctx.moveTo(...project(goal.x - .38 * fz, .005, goal.z + .38 * fx));
        ctx.lineTo(...project(goal.x + .38 * fz, .005, goal.z - .38 * fx));
        ctx.stroke();
        ctx.beginPath();
        for (let j = Math.max(0, index - 105); j <= index; j += 3) ctx.lineTo(...at(frames[j].people[i]));
        ctx.lineTo(...at(p));
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(...at(p), scale * .36, scale * .36 * Math.sin(view.camera.tilt), 0, 0, Math.PI * 2);
        ctx.fillStyle = color + (p.heldBy ? '52' : '1e');
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
    view.render({ mass: { x, y: .9, z }, prop: prop && sphere, fit, drawGround: ground, feet: [], control: { field: { boxes } },
      cast: cast.map((actor, i) => replayPose(rig, actor, people[i])) }, width, height, density);
  }
  return { draw };
}
