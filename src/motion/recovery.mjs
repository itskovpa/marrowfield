import { compose, rotate, transform } from '../geometry/frame.mjs';
import { poseRig } from '../anatomy/pose.mjs';
import { buildSkin } from '../anatomy/skin.mjs';
import { alignPose, interpolatePose, posture, reconstruct } from '../anatomy/posture.mjs';
import { fallSurface, walkingFrames } from '../anatomy/walking.mjs';
import { locomotion } from './locomotion.mjs';
import { movementControl } from './hierarchy.mjs';
import { ease } from './brace.mjs';
import { aerialMotion } from './aerial.mjs';
import { maneuvers } from './acrobatics.mjs';
import { bodyCenter } from '../physics/flight.mjs';
import { footPivot } from '../physics/support.mjs';
import { contactPlan, followPlan } from '../physics/traction.mjs';
import { segmentMotion } from '../physics/segments.mjs';
import { disturbedTurn, flightTurns, turnAboutCenter } from '../physics/air-turn.mjs';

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
  const { reset, standAt, step, push, mass, dt } = state;
  const momentum = state.momentum = segmentMotion(body, state.dynamics.kg);
  const control = state.control = movementControl(state, body);
  const neutral = locomotion(body), fallback = exercises(rig);
  const routines = new Map();
  let skin, action, pending, held;
  function clear() {
    action = pending = held = null;
    state.actionFrames = null;
    state.aerial = null;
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

  function launch(name) {
    neutral.reset();
    if (routines.get(name)?.gravity !== state.gravity) {
      const motion = aerialMotion(rig, name, walkingFrames(rig, neutral, cycle), state.gravity);
      routines.set(name, { gravity: state.gravity, motion });
    }
    const routine = routines.get(name), { motion } = routine;
    const [left, right] = state.feet, yaw = (left.yaw + right.yaw) / 2;
    const world = rotate([0, 1, 0], yaw);
    world[3] = (left.x + right.x) / 2;
    world[11] = (left.z + right.z) / 2;
    const origin = world.slice();
    // The walking controller uses a single fixed-height proxy. Blend the
    // offset to the segment estimate while the character is still grounded.
    const rest = bodyCenter(body, motion.sample(0).frames);
    const bias = [neutral.mass.x - rest[0], neutral.mass.y - rest[1], neutral.mass.z - rest[2]];
    const base = [neutral.mass.x, neutral.mass.y, neutral.mass.z];
    const plan = contactPlan(motion,
      t => transform(origin, bodyCenter(body, motion.sample(t).frames)), state.gravity,
      transform(origin, base), transform(origin, base.map((v, i) => v + motion.landing[i])));
    const landing = [0, 0, yaw];
    state.aerial = { name, progress: 0, focus: 0, support: 'Both feet' };
    state.support.update([]);
    action = { elapsed: 0, total: motion.duration, rising: true, landing,
      sample(time) {
        const { frames, support, phase } = motion.sample(time);
        if (support === 'Airborne') {
          const first = Math.ceil(motion.takeoff / dt), last = Math.floor(motion.touch / dt);
          routine.turns ??= flightTurns(body, momentum.kg, motion.sample(first * dt).frames,
            last - first, i => motion.sample((first + i) * dt).frames);
          const turn = routine.turns[Math.round(time / dt) - first];
          if (turn) turnAboutCenter(frames, turn, bodyCenter(body, frames));
        }
        const remaining = Math.min(time, motion.duration - time);
        const blend = 1 - ease(remaining / .22);
        const center = bodyCenter(body, frames);
        for (let i = 0; i < 3; i++) center[i] += bias[i] * blend;
        mass.vy = (center[1] - mass.y) / dt;
        mass.y = center[1];
        if (time > 0) {
          const end = Math.min(time, motion.duration), span = end - (time - dt);
          const slip = followPlan(plan, mass, end, span, state.friction);
          const error = Math.hypot(slip.dx, slip.dz);
          const speedError = Math.hypot(slip.vx, slip.vz);
          state.aerial.contact = slip;
          state.aerial.slip = error;
          world[3] = origin[3] + slip.dx;
          world[11] = origin[11] + slip.dz;
          const leaving = motion.takeoff && time >= motion.takeoff && time - dt < motion.takeoff;
          // A foot sliding beyond the support patch, or an unmet launch
          // velocity, invalidates the motion. Preserve momentum on failure.
          action.failed = (support !== 'Airborne' && error > .075 * body.scale) ||
            (leaving && (error > .045 * body.scale || speedError > .12 * body.scale)) ||
            (end === motion.duration && speedError > 1e-5);
          const target = transform(world, motion.landing);
          landing[0] = target[0];
          landing[1] = target[2];
        }
        state.mode = phase;
        state.aerial.support = support;
        for (const [index, foot] of state.feet.entries()) {
          const sole = frames[index ? 'right:foot' : 'left:foot'];
          foot.planted = support === 'Both feet' || support === (index ? 'Right foot' : 'Left foot');
          foot.pitch = Math.atan2(sole[9], sole[5]);
          foot.rock = foot.planted && foot.pitch > 1e-6 ? footPivot(body, foot.pitch) : 0;
          const point = transform(sole, [body.ankle[0], 0, foot.rock]);
          point[2] -= foot.rock;
          [foot.x, foot.y, foot.z] = transform(world, point);
          foot.yaw = yaw;
        }
        state.aerial.progress = time / motion.duration;
        state.aerial.focus = ease(remaining / .55);
        return frames;
      } };
    action.current = action.sample(0);
    mass.vy = 0;
    state.actionFrames = () => {
      const frames = {};
      for (const [key, frame] of Object.entries(action.current)) frames[key] = compose(world, frame);
      return frames;
    };
  }

  function practice(name) {
    if (name === 'jump' && state.runRequested) return state.jump();
    if (name !== 'rise' && !Object.hasOwn(down, name) && !Object.hasOwn(maneuvers, name)) {
      throw new RangeError('Unknown practice action');
    }
    if (name === 'rise') {
      if (held) { start(held, true); held = null; return true; }
      if (!state.fallen || action || pending === 'rise') return false;
    } else if (action || pending || state.fallen) return false;
    control.command(0);
    pending = name;
    return true;
  }

  function sliding() {
    const stopSpeed = state.friction > 0 ? .04 * body.scale : 1e-9;
    return state.fallen && !action && Math.hypot(mass.vx, mass.vz) >= stopSpeed;
  }

  function advance() {
    if (!action) {
      step();
      if (state.fallen) {
        // A get-up clip resets horizontal velocity. Wait for ground contact
        // to slow the slide first, including when automatic recovery is on.
        if (state.fall.time > 1.6 && !sliding() && (pending === 'rise' || state.autoRise)) {
          const pelvis = walkingFrames(rig, state, cycle).pelvis;
          const name = Math.abs(pelvis[4]) > Math.abs(pelvis[6]) ? 'side' : pelvis[6] < 0 ? 'front' : 'back';
          pending = null;
          start(name, true);
        }
      } else if (pending && state.mode === 'Standing' && Math.hypot(mass.vx, mass.vz) < 0.04) {
        if (Object.hasOwn(maneuvers, pending)) launch(pending);
        else start(pending, false);
        pending = null;
      }
      return;
    }
    state.time += dt;
    if (held) return;
    action.elapsed += dt;
    action.current = action.sample(action.elapsed);
    if (action.failed) {
      state.loseBalance(true);
      clear();
      return;
    }
    if (!state.aerial) {
      const row = action.current;
      mass.x = row[0];
      mass.y = Math.max(0.14, Math.min(0.97, row[1] + 0.077));
      mass.z = row[2];
      mass.vx = mass.vy = mass.vz = 0;
    }
    if (action.elapsed < action.total) return;
    if (!action.rising) {
      held = action.name;
      state.mode = down[held] + ' · hold';
      return;
    }
    const { time, steps, catches, trail } = state;
    standAt(...action.landing);
    Object.assign(state, { time, steps, catches, trail });
    clear();
  }
  let scratch;
  function landDisturbed(run, frames, turn) {
    // Keep the new horizontal foot locations. Reusing the planned ones
    // here can snap a displaced foot by many centimetres in a single tick.
    const axis = [turn[9] - turn[6], turn[2] - turn[8], turn[4] - turn[1]];
    const sine = Math.hypot(...axis) * .5;
    const gain = sine > 1e-8 ? Math.atan2(sine, (turn[0] + turn[5] + turn[10] - 1) / 2) / (2 * sine) : .5;
    mass.pitch += axis[0] * gain;
    mass.yaw += axis[1] * gain;
    mass.roll += axis[2] * gain;
    for (const [i, foot] of state.feet.entries()) {
      const frame = frames[i ? 'right:foot' : 'left:foot'];
      const [x, y, z] = transform(frame, body.ankle);
      foot.yaw = mass.yaw;
      const advance = body.ankle[1] * Math.sin(foot.pitch) +
        footPivot(body, foot.pitch) * (1 - Math.cos(foot.pitch));
      foot.x = x - Math.sin(foot.yaw) * advance;
      foot.z = z - Math.cos(foot.yaw) * advance;
      if (foot.y > .1 * body.scale) foot.y = Math.max(0, y - body.ankle[1] * Math.cos(foot.pitch));
    }
    run.replan = false;
  }
  function measure(seconds, previous) {
    state.segmentFrames = null;
    // Floor practice deforms the full skin to find the support surface.
    // Its playback does not participate in the momentum controller.
    if (state.actionFrames && !state.aerial) return;
    const frames = walkingFrames(rig, state, cycle);
    const run = state.running;
    if (run?.airTick === 0 && run.airTicks) {
      run.release ??= new Float64Array(3);
      run.replan = false;
      const predict = control.joints.drives.size ? control.joints.predict() : null;
      run.turns = flightTurns(body, momentum.kg, frames, run.airTicks,
        i => {
          const forecast = run.flightPose(i);
          if (predict) forecast.drives = predict();
          return walkingFrames(rig, forecast, cycle);
        }, run.release);
    } else if (run?.airborne) {
      const turn = run.replan ? disturbedTurn(scratch ??= segmentMotion(body, momentum.kg),
        previous, frames, run.release) : run.turns[run.airTick];
      turnAboutCenter(frames, turn, bodyCenter(body, frames));
      if (run.replan && run.airTick === run.airTicks) landDisturbed(run, frames, turn);
    }
    if (state.fallen && control.field.boxes.length) control.field.separate(frames);
    momentum.sample(frames, seconds);
    state.segmentFrames = frames;
  }
  measure(0);
  return Object.assign(state, { practice, autoRise: false, sliding,
    step() {
      const previous = state.segmentFrames;
      state.segmentFrames = null;
      const playback = state.actionFrames && !state.aerial;
      control.advance(!action && !pending);
      advance();
      measure(playback ? 0 : dt, previous);
    },
    standAt(...args) { clear(); control.reset(); standAt(...args); measure(0); },
    reset() { clear(); control.reset(); reset(); measure(0); },
    steer(...args) { if (!action && !pending && !state.fallen) control.command(...args); },
    push(...args) { if (!action && !state.fallen) push(...args); },
    busy: () => !!(pending || action || state.fallen),
    getUpReady: () => !!held || (state.fallen && !action && pending !== 'rise'),
  });
}
