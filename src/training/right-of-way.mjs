import { intersection } from './crossing.mjs';

// Each observation is in world metres and seconds. Use current centers,
// not the intersection of two routes fixed at the start of the episode.
export const defaultTraffic = Object.freeze({ margin: 1.05, headway: 1.7, lookahead: 1.4 });

export function yieldTo(self, peers, policy = defaultTraffic) {
  const { margin, headway, lookahead, paceWeight = 0, following = .65 } = policy;
  const horizon = margin + lookahead * self.pace;
  for (const peer of peers) {
    const dx = peer.x - self.x, dz = peer.z - self.z;
    const det = self.fx * peer.fz - self.fz * peer.fx, turn = Math.abs(det);
    if (turn < .1) {
      // A slower, stopped or restarting leader occupies the same lane.
      const along = dx * self.fx + dz * self.fz;
      if (self.fx * peer.fx + self.fz * peer.fz > 0 && along > 0 && along < horizon &&
          Math.abs(dx * self.fz - dz * self.fx) < margin && along < self.remaining + margin &&
          (along < margin + following || self.pace > peer.speed + .25)) return peer.id;
      continue;
    }
    const { ours, theirs } = intersection(dx, dz, self.fx, self.fz, peer.fx, peer.fz);
    const clear = margin / turn;
    // Returning to the original lane shifts the intersection by
    // -peer.across / det along our route. Reserve only the nearer part
    // of that shift and ignore the first 5 cm of ordinary gait sway.
    const reserve = policy.returnBuffer ?
      policy.returnBuffer * Math.max(0, Math.sign(det) * peer.across - .05) / turn : 0;
    if (ours <= 0 || ours > horizon + clear - margin + reserve || ours > self.remaining + clear ||
        theirs < -clear || theirs > peer.remaining + clear) continue;
    // Occupancy overrides priority. An upstream actor waiting far from
    // the crossing does not reserve it indefinitely.
    if (theirs <= clear && ours > clear) return peer.id;
    if (peer.rank > self.rank || (peer.waiting && theirs > clear)) continue;
    // Cruise pace can damp the variation over a single footfall.
    const eta = ours / estimate(self, paceWeight);
    const arrival = theirs / estimate(peer, paceWeight);
    // Keep an existing yield through brief changes in speed or sway.
    if (self.heldBy === peer.id || arrival <= eta + headway) return peer.id;
  }
  return null;
}

function estimate(actor, weight) {
  const measured = Math.max(actor.speed, actor.pace * .75);
  return measured + (actor.pace - measured) * weight;
}
