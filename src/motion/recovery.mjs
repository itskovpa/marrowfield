import { compose, rotate, transform } from '../geometry/frame.mjs';
import { poseRig } from '../anatomy/pose.mjs';
import { buildSkin } from '../anatomy/skin.mjs';
import { alignPose, interpolatePose, posture, reconstruct } from '../anatomy/posture.mjs';
import { fallSurface, walkingFrames } from '../anatomy/walking.mjs';
import { locomotion } from './locomotion.mjs';
import { ease } from './brace.mjs';

const down = { squat: 'Squatting', kneel: 'Kneeling', front: 'Face down', back: 'On back', side: 'On side', lie: 'Lying down' };
const up = { squat: 'Rising', kneel: 'Rising from knee', front: 'Pushing up', back: 'Sitting up', side: 'Rolling up', lie: 'Sitting up' };
const heading = frame => Math.atan2(frame[2], frame[10]);
const alongBody = frame => Math.atan2(frame[1], frame[9]);

function exercises(rig) {
  const { body } = rig, pivot = [0, body.hip[1], 0];
  function pose(pitch, hip, knee, reach, bend, options = {}) {
    const root = compose(rotate([0, 0, 1], options.roll ?? 0, pivot), rotate([1, 0, 0], pitch, pivot));
    const leg = { hip, knee, ankle: knee - hip + pitch, reach, bend, raise: 0.13, turn: 1.1 };
    const frames = poseRig(rig, { root, hingeKnees: true, lean: options.lean ?? 0, nod: -pitch * 0.28,
      left: leg, right: { ...leg, ...options.right } });
    const row = posture(body, frames);
    const ankle = transform(frames['left:foot'], body.ankle);
    row[2] = options.z == null ? -ankle[2] : options.z * body.scale;
    row[1] += body.ankle[1] - ankle[1];
    return row;
  }
  const stand = pose(0, 0.13, 0.26, 0, 0.24);
  const squat = pose(0.36, 1.64, 2.03, 1.56, 0.36, { lean: 0.12 });
  const kneel = pose(0.12, 1.65, 1.53, 0.54, 0.66,
    { right: { hip: 0.12, knee: 1.61, ankle: -1.47, reach: -0.17 } });
  const lunge = pose(0.17, 0.99, 1.04, 0.48, 0.54,
    { right: { hip: -0.18, knee: 1.24, ankle: 1.13, reach: -0.14 } });
  const low = pose(0.64, 2.17, 2.4, 1.7, 0.47);
  const sit = pose(-0.45, 1.53, 1.14, 1.18, 0.46, { z: -0.6, lean: 0.54 });
  const back = pose(-1.48, 0.26, 0.41, 0.3, 0.5, { z: -0.85 });
  const side = pose(0, 0.62, 1.04, 1.2, 0.75, { roll: 1.5, z: -0.8 });
  const front = pose(1.48, 0.1, 0.2, 1.7, 1.7, { z: 0.66 });
  const crawl = pose(1.2, 1.21, 1.54, 1.52, 0.52, { z: 0.13 });
  return { squat: [squat, stand], kneel: [kneel, lunge, stand], back: [back, sit, low, squat, stand],
    side: [side, back, sit, low, squat, stand], front: [front, crawl, kneel, stand] };
}

// A layer over the fixed-step controller. Only voluntary transitions and
// getting up use playback. A real fall remains under the contact solver.
export function recoveryController(rig, cycle = null, clips = {}, hz = 240) {
  const { body } = rig, state = locomotion(body, hz, fallSurface(rig, cycle));
  const { reset, step, steer, push, mass, dt } = state;
  const neutral = locomotion(body), fallback = exercises(rig);
  let skin, action, pending, held;
  function clear() {
    action = pending = held = null;
    state.actionFrames = null;
    state.practiceMode = null;
  }
  clear();

  function sequence(name, rising) {
    const recording = clips[name === 'lie' && rising ? 'sitUp' : name];
    const rows = recording?.rows ?? fallback[name === 'lie' ? 'back' : name];
    const reverse = name === 'lie' && recording ? false : !rising;
    return { rows: reverse ? rows.slice().reverse() : rows,
      seconds: recording ? (rows.length - 1) / recording.hz : (rows.length - 1) * 0.91,
      captured: !!recording };
  }

  function start(name, rising) {
    const frames = walkingFrames(rig, state, cycle);
    const from = posture(body, frames);
    const anchor = transform(frames['left:foot'], body.ankle);
    const { rows, seconds, captured } = sequence(name, rising);
    const source = reconstruct(rig, rows[0]).pelvis;
    const anchored = name === 'squat' || name === 'kneel';
    const floor = rising && !anchored;
    const reflect = floor && name === 'side' && source[4] * frames.pelvis[4] < 0;
    const yaw = floor ? alongBody(frames.pelvis) - (reflect ? -1 : 1) * alongBody(source)
      : heading(frames.pelvis) - heading(source);
    const map = row => {
      const pose = alignPose(body, reconstruct(rig, row), rows[0], from, yaw, reflect);
      pose[1] = row[1];
      pose[3] = row[3];
      return pose;
    };
    const mapped = [];
    const key = i => mapped[i] ??= map(rows[i]);
    const first = key(0), last = key(rows.length - 1);
    const entry = floor ? 0.62 : 0.28;
    const finalYaw = heading(reconstruct(rig, last).pelvis);
    neutral.standAt(last[0], last[2], finalYaw);
    const standing = walkingFrames(rig, neutral, cycle);
    const finish = posture(body, standing, 0.24);
    // Carry the foot correction into the simulation when playback releases it.
    const landing = [last[0], last[2], finalYaw];
    if (rising && anchored) {
      const ankle = transform(standing['left:foot'], body.ankle);
      landing[0] += anchor[0] - ankle[0];
      landing[1] += anchor[2] - ankle[2];
    }
    const total = entry + seconds + (rising ? 0.52 : 0);
    action = { name, rising, elapsed: 0, total, landing, current: from,
      sample(t) {
        if (t <= entry) return interpolatePose(from, first, ease(t / entry));
        if (t >= entry + seconds) return rising ?
          interpolatePose(last, finish, ease((t - entry - seconds) / 0.52)) : last;
        const frame = (t - entry) / seconds * (rows.length - 1), i = Math.floor(frame);
        const weight = captured ? frame - i : ease(frame - i);
        return interpolatePose(key(i), key(i + 1), weight);
      } };
    state.mode = rising ? up[name] : down[name];
    state.practiceMode = name;
    state.support.update([]);
    state.actionFrames = () => {
      const frames = reconstruct(rig, action.current);
      if (anchored) {
        const ankle = transform(frames['left:foot'], body.ankle);
        for (const frame of new Set(Object.values(frames))) {
          frame[3] += anchor[0] - ankle[0];
          frame[11] += anchor[2] - ankle[2];
        }
      }
      skin ??= buildSkin(rig);
      const positions = skin.deform(frames).positions;
      let floor = Infinity;
      for (let i = 1; i < positions.length; i += 3) floor = Math.min(floor, positions[i]);
      for (const frame of new Set(Object.values(frames))) frame[7] -= floor;
      return frames;
    };
  }

  function practice(name) {
    if (name !== 'rise' && !Object.hasOwn(down, name)) throw new RangeError('Unknown practice action');
    if (name === 'rise') {
      if (held) { start(held, true); held = null; return true; }
      if (!state.fallen || action || pending === 'rise') return false;
    } else if (action || state.fallen) return false;
    steer(0);
    pending = name;
    return true;
  }

  function advance() {
    if (!action) {
      step();
      if (state.fallen) {
        if (state.fall.time > 1.6 && (pending === 'rise' || state.autoRise)) {
          const pelvis = walkingFrames(rig, state, cycle).pelvis;
          const name = Math.abs(pelvis[4]) > Math.abs(pelvis[6]) ? 'side' : pelvis[6] < 0 ? 'front' : 'back';
          pending = null;
          start(name, true);
        }
      } else if (pending && state.mode === 'Standing' && Math.hypot(mass.vx, mass.vz) < 0.04) {
        start(pending, false);
        pending = null;
      }
      return;
    }
    state.time += dt;
    if (held) return;
    action.elapsed += dt;
    action.current = action.sample(action.elapsed);
    const row = action.current;
    mass.x = row[0];
    mass.y = Math.max(0.14, Math.min(0.97, row[1] + 0.077));
    mass.z = row[2];
    mass.vx = mass.vy = mass.vz = 0;
    if (action.elapsed < action.total) return;
    if (!action.rising) {
      held = action.name;
      state.mode = down[held] + ' · hold';
      return;
    }
    const { time, steps, catches, trail } = state;
    state.standAt(...action.landing);
    Object.assign(state, { time, steps, catches, trail });
    clear();
  }
  return Object.assign(state, { practice, autoRise: false, step: advance,
    reset() { clear(); reset(); },
    steer(...args) { if (!action && !pending && !state.fallen) steer(...args); },
    push(...args) { if (!action && !state.fallen) push(...args); },
    busy: () => !!(pending || action || state.fallen),
    getUpReady: () => !!held || (state.fallen && !action && pending !== 'rise'),
  });
}
