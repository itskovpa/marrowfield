import { jointResponse } from './joint-response.mjs';
import { postureControl } from './posture-control.mjs';
import { obstacleField } from '../physics/obstacles.mjs';
import { bounded } from '../physics/centroid.mjs';

// The goal survives temporary braking. Only the supervisor changes the
// requested gait. Balance and joint responses run on the physics clock.
export function movementControl(state, body) {
  const { mass, dt, scale, momentum, steer, push } = state;
  const joints = jointResponse(state), field = obstacleField(state, body);
  const parts = new Map(momentum.parts.map(p => [p.name, p]));
  const balance = postureControl(state);
  const control = { joints, field, balance, anticipate: true, blocked: false, last: null, contacts: 0, task: '' };
  let goal, low, sequence, clock = 0;
  function command(...args) {
    goal = args;
    control.blocked = false;
    steer(...args);
  }
  function report(part, type, x, z) {
    control.last = { name: part.name, type, x, z, time: state.time };
  }
  function impulse(part, x, z, obstacle) {
    const [a, b, c] = part.position, [cx, cy, cz] = momentum.center;
    if (state.fallen) state.dynamics.push(x, z, b - cy, a - cx, c - cz, momentum.inertia);
    else push(x, z, b - cy, a - cx, c - cz);
    const s = Math.sin(mass.yaw), co = Math.cos(mass.yaw);
    const localX = x * co - z * s, localZ = z * co + x * s;
    if (obstacle) control.contacts++;
    if (obstacle && Math.hypot(x, z) < .35) return;
    if (!state.fallen) {
      const divisor = Math.max(6 + 1.25 * part.kg, Math.hypot(x, z));
      joints.excite(part, localX / divisor, localZ / divisor, .13);
    }
    report(part, obstacle ? 'Contact' : 'Push', localX, localZ);
  }
  function disturb(name, type, x, z) {
    const part = parts.get(name), strength = Math.hypot(x, z);
    if (!part || !['move', 'push'].includes(type) || !Number.isFinite(strength) ||
        strength > (type === 'move' ? 1 : 100) + 1e-8) throw new RangeError('Invalid disturbance');
    if (state.fallen || state.actionFrames || !strength) return false;
    if (type === 'move') {
      joints.excite(part, x, z, .24);
      report(part, 'Move', x, z);
    } else {
      const s = Math.sin(mass.yaw), c = Math.cos(mass.yaw);
      impulse(part, x * c + z * s, z * c - x * s);
    }
    return true;
  }
  function randomize(seed, intensity = .75) {
    if (!Number.isInteger(seed) || !(intensity > 0 && intensity <= 1)) throw new RangeError('Invalid sequence');
    let value = seed >>> 0;
    const random = () => ((value = (Math.imul(value, 1664525) + 1013904223) >>> 0) / 4294967296);
    sequence = () => {
      const part = momentum.parts[Math.floor(random() * parts.size)];
      const angle = random() * Math.PI * 2;
      const type = random() < .6 ? 'move' : 'push';
      const size = intensity * (.55 + .45 * random()) * (type === 'move' ? 1 : 21);
      disturb(part.name, type, size * Math.cos(angle), size * Math.sin(angle));
      clock += .68 + random() * 1.15;
    };
    clock = .48 + random() * .6;
  }

  function plan() {
    const s = Math.sin(mass.yaw), c = Math.cos(mass.yaw);
    const speed = Math.max(0, mass.vx * s + mass.vz * c);
    const stop = .72 * scale + speed * .42 + speed * speed / (2 * Math.max(.1, Math.min(3, state.friction * state.gravity)));
    low = null;
    let block = false;
    if (control.anticipate) for (const box of field.boxes) {
      const x = box.x - mass.x, z = box.z - mass.z;
      const ahead = x * s + z * c, lateral = x * c - z * s;
      const cos = Math.abs(c * box.c + s * box.s), sin = Math.abs(s * box.c - c * box.s);
      const width = (box.width * cos + box.depth * sin) * .5;
      const depth = (box.depth * cos + box.width * sin) * .5;
      if (Math.abs(lateral) > width + .21 * scale || ahead < -depth - .7 * scale) continue;
      if (box.kind === 'hurdle') {
        if (!low || ahead < low.distance) low = { box, distance: ahead };
      } else if (ahead > 0 && ahead - depth < (control.blocked ? Math.max(stop, control.brakingRange) : stop)) {
        block = true;
        if (!control.blocked) control.brakingRange = stop;
      }
    }
    block = block && goal?.[0] > 0 && !goal[1] && !goal[2];
    if (!!block !== control.blocked) {
      control.blocked = !!block;
      if (block) steer(0);
      else if (goal) steer(...goal);
    }
    control.task = block ? (speed > .06 ? 'Braking' : 'Waiting for clearance') :
      low ? (state.running?.jumping ? 'Jumping' : 'Hurdle ahead') : '';
  }
  function leap(speed) {
    if (!low || !state.runRequested || speed < 1.4 * scale || state.friction <= 0) return false;
    const stance = Math.min(.275, .8 * scale / speed);
    const flightDistance = low.distance - speed * stance;
    return flightDistance > .05 * scale && flightDistance < .43 * speed;
  }
  function lift(foot, fraction) {
    if (!low || foot.planted) return;
    const { box } = low;
    const gap = Math.abs((foot.x - box.x) * box.s + (foot.z - box.z) * box.c);
    const proximity = bounded((.48 * scale - gap) / (.21 * scale), 0, 1);
    const arc = Math.sin(Math.PI * fraction);
    foot.y += proximity * proximity * (3 - 2 * proximity) * (box.height + .038 * scale) * arc * arc;
  }
  function advance(enabled) {
    if (!enabled || state.fallen) {
      field.advance(state.fallen && !state.actionFrames ? impulse : null);
      joints.reset();
      control.task = '';
      return;
    }
    if (sequence && (clock -= dt) <= 0) sequence();
    if (field.boxes.length || control.blocked || low) {
      field.advance(impulse);
      plan();
    }
    if (joints.drives.size) joints.advance();
  }
  function reset() {
    low = goal = sequence = null;
    field.clear();
    balance.reset();
    joints.reset();
    Object.assign(control, { blocked: false, last: null, contacts: 0, task: '' });
  }
  return Object.assign(control, { command, disturb, randomize, stopRandom() { sequence = null; },
    reset, advance, leap, lift });
}
