import { bounded } from '../physics/centroid.mjs';

// Short changes to the gait reference. Commands are unitless fractions of
// the joint excursion below. Local +x points left and +z points forward.
export function jointResponse(state) {
  const { dt, scale } = state;
  const drives = new Map();
  function excite(part, x, z, duration) {
    if (state.running?.airTick >= 0) state.running.replan = true;
    const drive = drives.get(part.name) ?? { x: 0, z: 0, vx: 0, vz: 0 };
    Object.assign(drive, { targetX: x, targetZ: z, time: duration });
    drives.set(part.name, drive);
  }
  function advance(active = drives) {
    for (const [name, d] of active) {
      // Start a requested leg motion when that side is released. During
      // stationary double support the plant has priority over the target.
      if (active === drives && d.time > 0 && !d.x && !d.z && !state.running?.airborne &&
          /:(foot|shin|thigh)$/.test(name) && state.feet[name.startsWith('left') ? 0 : 1].planted) {
        d.wait = (d.wait ?? 0) + dt;
        if (d.wait < .85 && (state.forward || state.lateral || state.turn)) continue;
      }
      // Exact critically damped tracking for a piecewise constant goal.
      const omega = d.time > 0 ? 20 : 13, decay = Math.exp(-omega * dt);
      const tx = d.time > 0 ? d.targetX : 0, tz = d.time > 0 ? d.targetZ : 0;
      const dx = d.x - tx, dz = d.z - tz;
      const ax = d.vx + omega * dx, az = d.vz + omega * dz;
      d.x = tx + (dx + ax * dt) * decay;
      d.z = tz + (dz + az * dt) * decay;
      d.vx = (d.vx - omega * ax * dt) * decay;
      d.vz = (d.vz - omega * az * dt) * decay;
      d.time -= dt;
      if (d.time <= 0 && Math.hypot(d.x, d.z, d.vx, d.vz) < .0001) active.delete(name);
    }
  }

  function poseTargets(pose, legs, root, reflex, active = drives) {
    let sway = 0, lean = 0;
    for (const [name, d] of active) {
      const { x, z } = d;
      if (name === 'head') {
        pose.look += .92 * x;
        pose.nod += .42 * z;
        sway += .025 * x;
      } else if (name === 'chest') {
        pose.sway -= .31 * x;
        pose.lean += .37 * z;
        pose.twist += .33 * x;
        pose.tilt += .2 * x;
        pose.nod -= .2 * z;
      } else if (name === 'pelvis') {
        // Shift the sockets with both planted soles locked by leg IK.
        const yaw = state.mass.yaw, c = Math.cos(yaw), s = Math.sin(yaw);
        root[3] += .083 * scale * (x * c + z * s);
        root[11] += .083 * scale * (z * c - x * s);
        pose.twist -= .34 * x;
      } else {
        const [side, bone] = name.split(':'), i = side === 'left' ? 0 : 1;
        const sign = i ? -1 : 1, arm = pose[side];
        if (bone === 'humerus' || bone === 'ulna' || bone === 'hand') {
          const gain = bone === 'humerus' ? 1 : bone === 'ulna' ? .68 : .52;
          arm.raise = bounded(arm.raise + sign * x * 1.28 * gain, -.12, 1.62);
          arm.reach = bounded(arm.reach + z * 1.35 * gain + .5 * Math.abs(x), -.9, 2.45);
          arm.yaw += .52 * sign * x;
          if (bone !== 'humerus') arm.bend = bounded(arm.bend - .76 * z + .68 * Math.abs(x), .05, 2.45);
          if (bone === 'hand') {
            arm.wrist += .89 * z;
            arm.deviation = .43 * sign * x;
          }
          sway += .11 * gain * x;
          lean -= .085 * gain * z;
        } else {
          const leg = legs[i], { ankle, yaw } = leg;
          // Plant wins over a conflicting command. Fade the correction
          // with clearance at both ends of a swing.
          const free = leg.planted ? 0 : bounded((leg.y - .04 * scale) / (.095 * scale), 0, 1);
          const range = (bone === 'thigh' ? .17 : bone === 'shin' ? .14 : .10) * scale * free;
          const across = sign * Math.max(-.18, sign * x) * range;
          ankle[0] += across * Math.cos(yaw) + z * range * Math.sin(yaw);
          ankle[2] += z * range * Math.cos(yaw) - across * Math.sin(yaw);
          ankle[1] += range * Math.hypot(x, z);
          if (bone === 'foot') leg.pitch -= .48 * z * free;
          sway += .16 * free * x;
          lean -= .13 * free * z;
        }
      }
    }
    if (reflex) {
      pose.sway += bounded(sway, -.19, .19);
      pose.lean += bounded(lean, -.16, .16);
      pose.tilt -= sway * .62;
      pose.nod -= lean * .62;
    }
  }
  function predict() {
    const future = new Map();
    for (const [key, d] of drives) future.set(key, { ...d });
    return () => { advance(future); return future; };
  }
  return { drives, excite, advance, predict, poseTargets, reset: () => drives.clear() };
}
