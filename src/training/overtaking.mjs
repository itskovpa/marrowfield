// Observe other bodies in lane coordinates. Speed is measured from position
// samples so a host can supply plain poses, even for kinematic actors.
export function overtaking(lane, scale) {
  const { x, y, z, yaw = 0 } = lane;
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const history = new Map();
  const observation = { shift: 0, departing: Infinity };
  return function observe(actors, self) {
    const { time, progress, across } = self;
    let first = Infinity;
    observation.shift = 0;
    observation.eta = Infinity;
    observation.departing = Infinity;
    for (const actor of actors) {
      if (actor.id == null || Math.abs(actor.y - y) > 1.5 * scale) continue;
      const forward = (actor.x - x) * s + (actor.z - z) * c;
      const lateral = (actor.x - x) * c - (actor.z - z) * s;
      let sample = history.get(actor.id);
      if (!sample) {
        sample = { time, forward, lateral };
        history.set(actor.id, sample);
      }
      const dt = time - sample.time;
      const speed = dt > 0 ? (forward - sample.forward) / dt : 0;
      const sway = dt > 0 ? (lateral - sample.lateral) / dt : 0;
      sample.time = time;
      sample.forward = forward;
      sample.lateral = lateral;
      const behind = progress - forward, separation = lateral - across;
      if (dt <= .2 && speed > 1 && speed < 8 && behind <= .5 && Math.abs(lateral) < .75 * scale) {
        observation.departing = Math.min(observation.departing, forward);
      }
      if (dt > .2 || speed < .4 || speed > 8 || Math.abs(sway) > .35 || behind <= 0 ||
          Math.abs(separation) > .72 * scale) continue;
      const eta = behind / speed;
      if (eta >= first || eta > 3) continue;
      first = eta;
      observation.eta = eta;
      // With less than two seconds the second transfer may still be
      // underway at closest approach. Leave room for weight shift.
      const margin = (eta < 2 ? .82 : .77) * scale - Math.abs(separation);
      observation.shift = (separation >= 0 ? -1 : 1) * Math.min(.6, Math.max(.12, margin));
    }
    for (const [id, sample] of history) if (sample.time !== time) history.delete(id);
    return observation;
  };
}
