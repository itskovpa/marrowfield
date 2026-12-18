import { bounded } from '../physics/centroid.mjs';
import { footPivot } from '../physics/support.mjs';
import { traction } from '../physics/traction.mjs';
import { ease } from './brace.mjs';
import { stepFeedback } from './feedback.mjs';

const mix = (a, b, t) => a + (b - a) * t;
const side = index => index ? -1 : 1;

// One contact followed by unsupported flight per step. All velocities are
// world-space m/s. The swing controller only chooses foot positions.
export function runner(body, state) {
  const { scale, mass, dt, feet, support, dynamics } = state;
  const ticks = seconds => Math.max(1, Math.round(seconds / dt));
  let stance, frame, duration, air, leap, closing, start, target, yaw, startYaw;
  let loading, brakeX, brakeZ, midX, midZ, releaseCost, progress;
  let slipX, slipZ, swing, heel, entry, settling = false;
  let incoming = false;
  const speed = () => Math.hypot(mass.vx, mass.vz);
  const feedback = stepFeedback(state);
  let driftX, driftZ;
  const run = { feedback, queued: false, jumping: false, airborne: false, lift: 0, slip: 0,
    blend: 0, entryPhase: state.phase };
  function local(foot) {
    const x = foot.x - mass.x, z = foot.z - mass.z;
    return { x: x * Math.cos(mass.yaw) - z * Math.sin(mass.yaw),
      z: x * Math.sin(mass.yaw) + z * Math.cos(mass.yaw), y: foot.y, pitch: foot.pitch };
  }
  function place(foot, x, z, y, angle, origin = mass) {
    const sine = Math.sin(origin.yaw), cosine = Math.cos(origin.yaw);
    foot.x = origin.x + x * cosine + z * sine;
    foot.z = origin.z - x * sine + z * cosine;
    foot.yaw = origin.yaw;
    foot.pitch = angle;
    foot.rock = 0;
    foot.planted = false;
    foot.y = Math.max(y, footPivot(body, angle) * Math.sin(angle));
  }
  function begin(index) {
    feedback.touchdown();
    driftX = driftZ = 0;
    stance = index;
    frame = 0;
    const drive = state.runRequested;
    closing = !drive && speed() < 1.08 * scale;
    leap = drive && (run.queued || state.control?.leap(speed()) || false) &&
      speed() >= Math.min(1.65, state.forward * .95) * scale && !incoming;
    if (leap || !drive) run.queued = false;
    run.jumping = leap;
    run.airborne = false;
    const v = speed(), desired = drive ? Math.min(8, state.forward) * scale : 0;
    const change = bounded(desired - v, -1.08 * scale, .93 * scale) * (.3 + .7 * feedback.reserve);
    const endSpeed = closing ? 0 : v + change;
    // Keep the distance travelled over a planted foot within leg reach.
    // Replan only on touchdown so a speed edit cannot retime a live jump.
    const pace = Math.max(v, endSpeed, drive ? Math.min(desired, 2.7 * scale) : 2.7 * scale) / scale;
    const jog = bounded((2.7 - pace) / 1.2, 0, 1);
    const contact = Math.min(.2333 + .074 * jog, .76 / pace);
    duration = closing ? ticks(.36) : ticks(leap ? Math.min(.275, .80 / pace) :
      incoming ? Math.min(.25, .775 / pace) : contact);
    air = closing ? 0 : ticks(leap ? .45 : .1167 - (incoming ? 0 : .038 * jog));
    startYaw = mass.yaw;
    // At sprint speeds widen the turning circle instead of demanding the
    // same heading change and acceleration on a much shorter contact.
    const maxTurn = 3.4 / pace * feedback.reserve;
    yaw = startYaw + (drive ? bounded(state.turn, -maxTurn, maxTurn) * (duration + air) * dt : 0);
    start = { x: mass.vx, z: mass.vz, vy: mass.vy, y: mass.y, pitch: feet[index].pitch };
    target = { x: Math.sin(yaw) * endSpeed, z: Math.cos(yaw) * endSpeed,
      vy: .5 * state.gravity * air * dt, y: closing ? dynamics.height : (leap ? .97 : .949) * scale };
    progress = 0;
    loading = Math.min(1, v / (2 * scale));
    const brake = closing ? 0 : (.19 + .025 * Math.max(0, pace - 2.7)) * scale * loading;
    brakeX = Math.sin(startYaw) * brake;
    brakeZ = Math.cos(startYaw) * brake;
    midX = mix(start.x, target.x, .5) - brakeX;
    midZ = mix(start.z, target.z, .5) - brakeZ;
    releaseCost = Math.hypot(target.x - midX, target.z - midZ);
    swing = local(feet[1 - stance]);
    entry = state.stride;
    slipX = slipZ = 0;
    run.slip = 0;
  }
  function startRun() {
    const left = local(feet[0]), right = local(feet[1]);
    begin(left.z >= right.z ? 0 : 1);
  }

  // Braking and propulsion can cancel in the net impulse of a steady
  // stride. Even then, reaching both midstance and toe-off costs grip.
  // Compare a lower bound on that cost with the remaining normal impulse
  // per kg. Re-evaluate during loading so a surface change cancels a jump.
  function canFinishStance() {
    let cost = progress < .5
      ? Math.hypot(midX - mass.vx, midZ - mass.vz) + releaseCost
      : Math.hypot(target.x + driftX - mass.vx, target.z + driftZ - mass.vz);
    const normal = state.gravity * (duration - frame) * dt + target.vy - mass.vy;
    const budget = state.friction * Math.max(0, normal) + 1e-10 * scale;
    if (cost > budget && state.adaptive && !closing && progress >= .5 && run.lateralPush) {
      // Preserve the disturbance through release when the remaining grip
      // cannot cancel it. Still require the full planned propulsion.
      driftX += run.lateralPush * Math.cos(startYaw);
      driftZ -= run.lateralPush * Math.sin(startYaw);
      cost = Math.hypot(target.x + driftX - mass.vx, target.z + driftZ - mass.vz);
    }
    run.lateralPush = 0;
    return state.friction > 0 && cost <= budget;
  }

  // A cubic height curve between touchdown and toe-off gives a linear
  // normal load. Integrate it at the midpoint and limit horizontal impulse.
  function pushOff(u) {
    const h = duration * dt, g = state.gravity;
    const dy = (target.y - start.y) / h;
    const slope = 6 * (start.vy + target.vy - 2 * dy) / (h * h);
    const normal = Math.max(0, g + (6 * dy - 4 * start.vy - 2 * target.vy) / h + slope * (u * h - dt / 2));
    const vx = mass.vx, vz = mass.vz;
    // Time the horizontal effort by the normal impulse already delivered.
    // This leaves less work for a lightly loaded toe at the end of landing.
    const budget = g * h + target.vy - start.vy;
    progress = bounded((g * (u * h - dt) + mass.vy - start.vy + normal * dt) / budget, 0, 1);
    const braking = Math.sin(Math.PI * progress) ** 2;
    const drive = mix(ease(progress), progress, loading);
    const dx = mix(start.x, target.x, drive) - brakeX * braking - vx;
    const dz = mix(start.z, target.z, drive) - brakeZ * braking - vz;
    const grip = traction(mass, dx + driftX, dz + driftZ, normal * dt, state.friction);
    feedback.load(Math.hypot(mass.vx - vx, mass.vz - vz), normal * dt, vx + dx, vz + dz);
    mass.x += (vx + mass.vx) * .5 * dt;
    mass.z += (vz + mass.vz) * .5 * dt;
    mass.y += (mass.vy + .5 * (normal - g) * dt - slope * dt * dt / 12) * dt;
    mass.vy += (normal - g) * dt;
    mass.yaw += (yaw - startYaw) * (ease(u) - ease(u - 1 / duration)) * grip;
    // A reduced upright controller for residual tilt and small chest pushes.
    // Apply restoring torques only in stance. Let large pushes enter tumble.
    const moment = feedback.supportMoment(normal, u, startYaw);
    const inertia = state.momentum?.inertia;
    const ix = inertia?.[0] ?? dynamics.tiltInertia, iz = inertia?.[8] ?? dynamics.tiltInertia;
    const response = state.control?.balance.solve(normal * dynamics.kg, 110, ix, iz);
    const tx = response?.pitch ?? -ix * (110 * mass.pitch + 18 * mass.wx);
    const tz = response?.roll ?? -iz * (110 * mass.roll + 18 * mass.wz);
    mass.wx += (moment * Math.sin(startYaw) + tx) / ix * dt;
    mass.wz += (moment * Math.cos(startYaw) + tz) / iz * dt;
    mass.wy *= Math.exp(-18 * grip * dt);
    const foot = feet[stance];
    const sx = mass.vx - vx - dx - driftX, sz = mass.vz - vz - dz - driftZ;
    foot.x += sx * dt;
    foot.z += sz * dt;
    slipX += sx * dt;
    slipZ += sz * dt;
    run.slip = Math.hypot(slipX, slipZ);
    foot.planted = true;
    const load = ease(Math.min(1, u / .32));
    const toe = Math.max(0, (u - .38) / .62);
    const extension = bounded(speed() / scale - 2.7, 0, .5);
    const pitch = leap || incoming ? .94 + .24 * extension : .8;
    const roll = closing ? 0 : pitch * ease(toe) - (leap ? .56 * toe ** 2 * (1 - toe) : 0);
    foot.pitch = start.pitch * (1 - load) + roll;
    foot.rock = foot.pitch === 0 ? 0 : footPivot(body, foot.pitch);
    foot.y = foot.rock * Math.sin(foot.pitch);
    feet[1 - stance].planted = false;
    support.update(feet);
    support.distribute(foot.x + .05 * scale * Math.sin(foot.yaw), foot.z + .05 * scale * Math.cos(foot.yaw));
    for (const point of support.points) {
      const weight = point.weight * dynamics.kg;
      point.normal = weight * normal;
      point.fx = weight * (mass.vx - vx) / dt;
      point.fz = weight * (mass.vz - vz) / dt;
    }
  }

  function float() {
    mass.x += mass.vx * dt;
    mass.z += mass.vz * dt;
    mass.y += (mass.vy - .5 * state.gravity * dt) * dt;
    mass.vy -= state.gravity * dt;
    support.update([]);
  }

  function legs(u, f, output = feet, origin = mass) {
    const other = output[1 - stance], sign = -side(stance);
    const weight = bounded(speed() / (2.65 * scale), 0, 1);
    const width = (.094 - .037 * weight) * scale;
    if (closing) {
      const t = ease(u);
      place(other, mix(swing.x, sign * .094 * scale, t), mix(swing.z, -.032 * scale, t),
        swing.y * (1 - t) + (settling ? .045 : .09) * scale * Math.sin(Math.PI * t), swing.pitch * (1 - t));
      return;
    }
    const lift = leap ? .41 : .21;
    const reach = leap ? .16 : .012;
    const midPitch = leap ? .44 : .57;
    const landing = Math.min(.25 * scale, .035 * scale + .155 * speed() / 2.65);
    const finalPitch = -.16 * weight;
    const landHeight = footPivot(body, -1) * Math.sin(finalPitch);
    const advance = ease(u);
    const arch = Math.sin(Math.PI * u) ** 2;
    const x = mix(swing.x, sign * width + feedback.offset, advance);
    let z = mix(swing.z, reach * scale, advance) - .055 * scale * weight * arch;
    let y = mix(swing.y, lift * scale, advance) + .094 * scale * arch;
    // Let the knee rise into the leap instead of stopping at toe-off.
    if (leap) y -= target.vy * duration * dt * u ** 4 * (1 - u);
    let angle = mix(swing.pitch, midPitch, advance) + .31 * arch;
    if (f > 0) {
      const kick = Math.sin(Math.PI * f);
      const t = ease(f);
      // Reach past touchdown and retract the leading foot before contact.
      const stride = air * dt * speed();
      const retract = Math.max(2, 2 * stride / ((leap ? 1.3 : .52) * scale));
      const sweep = f ** retract * (1 - f) * stride;
      z = mix(z, landing, t) + sweep + (leap ? 0 : .022 * scale * kick ** 2);
      angle = mix(angle, finalPitch, t);
      const rise = .5 * state.gravity * (air * dt) ** 2 * f * (1 - f);
      const sprint = bounded(speed() / scale - 3.5, 0, 4.5);
      y = mix(y, landHeight, t) + rise + ((leap ? .055 : 0) + .018 * sprint) * scale * kick ** 2;
      const rear = output[stance];
      const heelUp = leap ? .38 : .315;
      const back = -.56 * scale * weight;
      const h = ease(f);
      const release = leap ? f * (1 - f) ** 6 : 0;
      const roll = leap ? retract + 1.8 * sprint : 2;
      place(rear, mix(heel.x, -sign * width, h), mix(heel.z, back, h) - f * (1 - f) ** roll * stride,
        mix(heel.y, heelUp * scale, h) + rise * (1 - .18 * (1 - f) ** 5) + .02 * scale * kick * (1 - f),
        mix(heel.pitch, 1.33, h) + 1.45 * release, origin);
    }
    place(other, x, z, y, angle, origin);
  }

  // Predict relative joint motion without advancing live contacts or time.
  function flightPose(tick) {
    const t = tick * dt, f = tick / air;
    const origin = { ...mass, x: mass.x + t * mass.vx, z: mass.z + t * mass.vz,
      y: mass.y + t * (mass.vy - .5 * state.gravity * t), yaw: mass.yaw + t * mass.wy,
      pitch: mass.pitch + t * mass.wx, roll: mass.roll + t * mass.wz };
    const output = [{}, {}];
    legs(1, f, output, origin);
    return { ...state, mass: origin, feet: output, segmentFrames: null,
      phase: state.phase + (leap ? .47 : .33) * f,
      running: { ...run, airborne: true, lift: leap ? Math.sin(Math.PI * f) ** 2 : 0 } };
  }

  function advance() {
    if (state.friction <= 0) run.queued = false;
    if (frame === duration + air) {
      const landed = feet[1 - stance];
      landed.planted = true;
      state.steps++;
      state.trail.push({ ...landed, index: 1 - stance });
      if (state.trail.length > 14) state.trail.shift();
      if (closing) {
        if (speed() > .001) return 'slip';
        if (settling) return 'stop';
        settling = true;
      }
      incoming = leap;
      begin(1 - stance);
    }
    if (frame < duration && !canFinishStance()) return 'unsupported';
    if (!closing && (frame < duration || run.disturbed)) feedback.sense((duration + air - frame) * dt, -side(stance));
    frame++;
    const u = Math.min(1, frame / duration), f = frame > duration ? (frame - duration) / air : 0;
    run.airborne = f > 0;
    run.stanceWeight = f ? 0 : Math.sin(Math.PI * u) ** 2;
    run.airTick = frame - duration;
    run.airTicks = air;
    if (!f) run.disturbed = false;
    if (f) float();
    else pushOff(u);
    mass.pitch += mass.wx * dt;
    mass.roll += mass.wz * dt;
    mass.yaw += mass.wy * dt;
    legs(u, f);
    if (frame === duration) heel = local(feet[stance]);
    run.lift = leap ? Math.sin(Math.PI * f) ** 2 : 0;
    run.blend = Math.max(run.blend, ease(u));
    state.stride = closing ? entry * (1 - ease(u)) : mix(entry, 1, ease(u));
    state.pace = speed() / scale;
    const pushPhase = leap ? .53 : .67;
    state.phase = 1 - stance + pushPhase * u + (1 - pushPhase) * f;
    state.mode = closing ? 'Stopping' : leap ? (f ? 'Running jump' : 'Push-off') :
      incoming ? 'Landing' : run.queued ? 'Jump queued' : 'Running';
    if (run.slip > .07 * scale) return 'slip';
    if (Math.hypot(mass.wx, mass.wz) > 1 || Math.hypot(mass.pitch, mass.roll) > .5) return 'fall';
  }
  startRun();
  function perturb(across, forward) {
    if (frame >= duration) run.disturbed = true;
    else run.lateralPush = (run.lateralPush ?? 0) +
      (across * Math.cos(startYaw) - forward * Math.sin(startYaw)) / dynamics.kg;
  }
  return Object.assign(run, { advance, flightPose, perturb });
}
