import { compose, rotate, transform } from '../geometry/frame.mjs';
import { blend as blendRotation, dualQuaternion } from '../geometry/binding.mjs';
import { poseRig } from '../anatomy/pose.mjs';
import { poseCarpus, poseDigits } from '../anatomy/digits.mjs';
import { interpolatePose, posture, reconstruct } from '../anatomy/posture.mjs';
import { footPivot } from '../physics/support.mjs';
import { bodyCenter, freeFlight, tumblePitch } from '../physics/flight.mjs';
import { maneuvers } from './acrobatics.mjs';
import { handShape } from './gesture.mjs';
import { ease } from './brace.mjs';

const radians = Math.PI / 180;
const derivativeStep = .0001;
const pitch = angle => rotate([1, 0, 0], angle);
const minus = (a, b) => a.map((v, i) => v - b[i]);
const plus = (a, b) => a.map((v, i) => v + b[i]);

// Monotone cubic Hermite. Stop at local extrema, keep speed through all
// other keys, including the wrap through 180 degrees during a somersault.
function curve(keys) {
  const slopes = keys.map((key, i) => key.map((v, j) => {
    if (!i || i === keys.length - 1) return 0;
    const a = (v - keys[i - 1][j]) / (key[0] - keys[i - 1][0]);
    const b = (keys[i + 1][j] - v) / (keys[i + 1][0] - key[0]);
    return a * b <= 0 ? 0 : 2 * a * b / (a + b);
  }));
  return time => {
    let i = 0;
    while (i + 2 < keys.length && keys[i + 1][0] < time) i++;
    const a = keys[i], b = keys[i + 1], span = b[0] - a[0];
    const t = Math.max(0, Math.min(1, (time - a[0]) / span));
    return a.map((v, j) => radians * (v + (b[j] - v) * ease(t) +
      span * t * (1 - t) * ((1 - t) * slopes[i][j] - t * slopes[i + 1][j])));
  };
}

function orient(frame, angles, point, sign) {
  const pivot = transform(frame, point);
  for (const i of [0, 4, 8]) {
    frame[i] = angles[i] * sign;
    frame[i + 1] = angles[i + 1];
    frame[i + 2] = angles[i + 2];
    frame[i + 3] = 0;
  }
  const delta = minus(pivot, transform(frame, point));
  for (let j = 0; j < 3; j++) frame[4 * j + 3] = delta[j];
}

function move(frames, offset) {
  for (const frame of new Set(Object.values(frames))) {
    for (let i = 0; i < 3; i++) frame[i * 4 + 3] += offset[i];
  }
}

function poseSampler(rig, profile, neutral) {
  const { body } = rig, { keys, stance, takeoff } = profile;
  const sample = curve(keys), duration = keys.at(-1)[0];
  const inverted = !takeoff, oneFoot = stance && !inverted;
  const wrist = [0, -body.forearmM, 0];
  const flat = compose(pitch(-Math.PI / 2), rotate([0, 1, 0], Math.PI));
  const standing = posture(body, neutral, .24);
  const width = transform(neutral['left:foot'], body.ankle)[0];
  return (t, corrections = [], perturb = -1) => {
    const values = sample(t);
    if (perturb >= 0) values[4 + perturb] += derivativeStep;
    for (const { time, rate } of corrections) {
      const dt = t - time, weight = dt * Math.max(0, 1 - Math.abs(dt) / .084) ** 2;
      for (let j = 0; j < 3; j++) values[j + 4] += rate[j] * weight;
    }
    const [, pelvis, chest, head, thigh, shin, sole, arm, bend, flare, free, calf, toe] = values;
    const split = ease((t - (inverted ? .38 : .15)) / .18) * ease((duration - t - .15) / .18);
    const balance = oneFoot ? ease((t - .15) / .38) * ease((duration - t - .15) / .44) : 0;
    const palms = inverted ? ease((t - .68) / .30) * ease((4.28 - t) / .32) : 0;
    const swing = stance === 'right' ? -balance : balance;
    const tuck = profile.tuck ? ease(1 + Math.min(t - profile.tuck[0], profile.tuck[1] - t) / .12) : 0;
    const curl = (1 - palms) * (.15 + .15 * bend + .09 * tuck);
    const pose = { root: rotate([1, 0, 0], pelvis, [0, body.hip[1], 0]), hingeKnees: true,
      lean: chest - pelvis, nod: head - chest, sway: -.05 * swing, twist: .09 * swing, look: -.07 * swing };
    for (const side of ['left', 'right']) {
      const lifted = stance && side !== stance;
      const upper = lifted ? thigh + (free - thigh) * split : thigh;
      const lower = lifted ? shin + (calf - shin) * split : shin;
      pose[side] = {
        hip: pelvis - upper, knee: lower - upper, ankle: lower - (lifted ? sole + (toe - sole) * split : sole),
        spread: balance * (lifted ? .08 : -.113),
        reach: chest - arm + (lifted ? -.17 : .14) * balance,
        raise: flare, bend: bend + (lifted ? .14 : 0) * balance, yaw: -.34 * tuck,
        turn: 1.15 + palms * (Math.PI - 1.15), wrist: -.09 - palms * 1.48,
        ...handShape(curl, .18 + .78 * palms),
      };
      pose[side].thumbOppose -= .55 * palms;
    }
    let frames = poseRig(rig, pose);
    for (const side of ['left', 'right']) {
      const key = side + ':', sign = side === 'left' ? 1 : -1;
      if (oneFoot && side === stance) orient(frames[key + 'foot'], pitch(sole), body.ankle, sign);
      if (palms > 0) {
        // Swing the whole arm about the shoulder to keep the two wrists
        // the same distance apart as the shoulder girdle rotates.
        const shoulder = transform(frames[key + 'girdle'], body.shoulder);
        const [dx, dy] = minus(transform(frames[key + 'hand'], wrist), shoulder);
        const radius = Math.hypot(dx, dy);
        if (dy < -.25 * body.scale) {
          const target = sign * (body.shoulder[0] + .03 * body.scale) - shoulder[0];
          const turn = Math.asin(target / radius) - Math.atan2(dx, -dy);
          const correction = rotate([0, 0, 1], turn * palms * ease((-dy / body.scale - .25) / .21), shoulder);
          for (const bone of ['humerus', 'hinge', 'ulna', 'radius', 'hand']) {
            frames[key + bone] = compose(correction, frames[key + bone]);
          }
        }
        const hand = frames[key + 'hand'];
        let target = flat;
        if (palms < 1) {
          const a = new Float64Array(8), b = new Float64Array(8), start = hand.slice();
          for (const i of [0, 4, 8]) start[i] *= sign;
          dualQuaternion(start, a);
          dualQuaternion(flat, b);
          target = new Float64Array(12);
          blendRotation(a, b, palms, new Float64Array(8), target);
        }
        orient(hand, target, wrist, sign);
        poseCarpus(frames, key, wrist);
        poseDigits(rig.digits, frames, key, pose[side]);
      }
    }
    const blend = ease(Math.min(t, duration - t) / .22);
    if (blend < 1) frames = reconstruct(rig, interpolatePose(standing, posture(body, frames, curl), blend));
    // The walking stance is slightly narrower than the anatomical rest
    // pose. Keep its width while the feet are together, including blends.
    const lock = stance ? 1 - split : 1 - ease(Math.min(t - takeoff, profile.touch - t) / .1);
    if (lock > 0) for (const [prefix, sign] of [['left:', 1], ['right:', -1]]) {
      const joint = transform(frames[prefix + 'pelvis'], body.hip);
      const foot = frames[prefix + 'foot'], original = foot.slice();
      const [x, y] = minus(transform(foot, body.ankle), joint);
      const angle = Math.asin((sign * width - joint[0]) / Math.hypot(x, y)) - Math.atan2(x, -y);
      const rotation = rotate([0, 0, 1], lock * angle, joint);
      for (const part of ['thigh', 'patella', 'shin', 'foot']) {
        frames[prefix + part] = compose(rotation, frames[prefix + part]);
      }
      if (sign < 0) for (const i of [0, 4, 8]) original[i] *= -1;
      orient(frames[prefix + 'foot'], original, body.ankle, sign);
    }
    return frames;
  };
}

// Match sagittal center velocity on both sides of a toe contact. Solve
// J dq = dv for the minimum change in thigh, shin and foot angular rates.
function matchVelocity(time, grounded, path) {
  const h = derivativeStep;
  const center = grounded(time);
  const derivative = fn => minus(fn(time + h), fn(time - h)).map(v => v / (2 * h));
  const [, y, z] = minus(derivative(path), derivative(grounded));
  const columns = [0, 1, 2].map(axis => {
    const moved = grounded(time, axis);
    return minus(moved, center).map(v => v / h);
  });
  let a = 0, b = 0, c = 0;
  for (const [, u, v] of columns) {
    a += u * u;
    b += u * v;
    c += v * v;
  }
  const det = a * c - b * b;
  return { time, rate: columns.map(([, u, v]) => (u * (c * y - b * z) + v * (a * z - b * y)) / det) };
}

export function aerialMotion(rig, name, neutral, gravity = 9.81) {
  if (!Object.hasOwn(maneuvers, name)) throw new RangeError('Unknown maneuver');
  if (!Number.isFinite(gravity) || gravity <= 0) throw new RangeError('Expected positive gravity in m/s²');
  const profile = maneuvers[name], { keys, takeoff, touch, stance, travel } = profile;
  const { body } = rig, { scale, ankle } = body;
  const duration = keys.at(-1)[0], clock = Math.sqrt(scale * 9.81 / gravity);
  const pose = poseSampler(rig, profile, neutral);
  const foot = (stance ?? 'left') + ':foot';
  const pivot = footPivot(body, 1);
  const start = transform(neutral[foot], ankle);
  const planted = [start[0], 0, start[2] + pivot];
  const sole = frames => transform(frames[foot], [ankle[0], 0, pivot]);
  const palm = frames => transform(frames['left:hand'], [0, -body.palmM, .029 * body.handM / .176]);
  const feet = stance === 'right' ? 'Right foot' : stance ? 'Left foot' : 'Both feet';
  let flight, entry, release, hands, landing, corrections, rotation;
  if (takeoff) {
    landing = [0, 0, travel * scale];
    const grounded = (time, axis) => {
      const frames = pose(time, undefined, axis);
      return plus(bodyCenter(body, frames), minus(planted, sole(frames)));
    };
    flight = freeFlight(grounded(takeoff), plus(grounded(touch), landing), (touch - takeoff) * clock, gravity);
    corrections = [takeoff, touch].map(t => matchVelocity(t, grounded, time => flight((time - takeoff) * clock)));
    if (profile.tuck) rotation = tumblePitch(body, t => pose(t, corrections), takeoff, touch);
  } else {
    // Match the foot and palm constraints at both support exchanges.
    function crossing(from, to) {
      for (let i = 0; i < 18; i++) {
        const t = (from + to) / 2, frames = pose(t);
        if (palm(frames)[1] > sole(frames)[1]) from = t;
        else to = t;
      }
      return to;
    }
    entry = crossing(.85, 1.54);
    release = crossing(4.2, 3.38);
    const kick = pose(entry), lower = pose(release);
    hands = plus(palm(kick), minus(planted, sole(kick)));
    landing = minus(plus(hands, minus(sole(lower), palm(lower))), planted);
    landing[0] = landing[1] = 0;
    const separation = (time, axis) => {
      const frames = pose(time, undefined, axis);
      return minus(palm(frames), sole(frames));
    };
    corrections = [entry, release].map(t => matchVelocity(t, separation, () => [0, 0, 0]));
  }

  return { duration: duration * clock, landing, takeoff: flight ? takeoff * clock : null, touch: flight ? touch * clock : null,
    sample(seconds) {
      const t = Math.min(duration, Math.max(0, seconds / clock));
      const frames = pose(t, corrections);
      let offset, support, phase;
      if (flight && t > takeoff && t < touch) {
        const center = bodyCenter(body, frames);
        if (rotation) {
          const change = rotate([1, 0, 0], rotation(t), center);
          for (const key of Object.keys(frames)) frames[key] = compose(change, frames[key]);
        }
        offset = minus(flight((t - takeoff) * clock), center);
        support = 'Airborne';
        phase = 'In flight';
      } else if (!flight && t >= entry && t <= release) {
        offset = minus(hands, palm(frames));
        support = 'Palms';
        phase = t < 1.83 ? 'Kick up' : t < 3 ? 'Handstand' : 'Lowering';
      } else {
        const landed = t >= (touch ?? release);
        offset = minus(landed ? plus(planted, landing) : planted, sole(frames));
        support = t < (flight ? .15 : .38) || duration - t < .15 ? 'Both feet' : feet;
        phase = landed ? 'Landing' : 'Preparing';
      }
      move(frames, offset);
      return { frames, support, phase };
    } };
}
