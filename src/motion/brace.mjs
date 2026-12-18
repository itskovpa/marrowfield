import { poseRig } from '../anatomy/pose.mjs';
import { bodyCenter } from '../physics/flight.mjs';
import { interpolatePose, posture, reconstruct } from '../anatomy/posture.mjs';

export const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

export function fallResponse(rig, state, initial, skin) {
  const { mass } = state, { body } = rig;
  const sine = Math.sin(mass.yaw), cosine = Math.cos(mass.yaw);
  const x = mass.vx - 0.35 * mass.wz, z = mass.vz + 0.35 * mass.wx;
  const across = x * cosine - z * sine, forward = x * sine + z * cosine;
  const lateral = Math.abs(across) > Math.abs(forward);
  const direction = lateral ? (across > 0 ? 'Left' : 'Right') : forward < 0 ? 'Back' : 'Front';
  const face = direction === 'Front', back = direction === 'Back';
  const from = posture(body, initial, 0.24);
  const torso = initial.pelvis.slice();
  // The walking IK lowers the hip to keep a trailing ankle reachable.
  // Once released, fold the legs back toward the free center of mass.
  torso[7] += mass.y - 0.095 * body.scale - from[1];
  function target(impact) {
    const pose = { root: torso, hingeKnees: true, lean: back ? 0.38 : 0.13,
      nod: face ? -0.15 : 0.32, look: face ? 0.4 : 0, twist: lateral ? Math.sign(across) * 0.23 : 0 };
    for (const side of ['left', 'right']) {
      const near = lateral && (side === 'left') === (across > 0);
      pose[side] = {
        hip: back ? 0.72 : face ? 0.15 : near ? 0.32 : 0.72,
        knee: (back ? 1.03 : near ? 0.6 : 0.9) * (impact ? 0.78 : 1),
        spread: near ? 0.05 : 0.15, ankle: -0.2,
        reach: face ? 1.25 : back ? 0.35 : near ? 0.55 : 1.05,
        raise: face ? 0.27 : back ? 0.68 : near ? 0.94 : 0.16,
        bend: face || near ? (impact ? 1.58 : 0.47) : back ? 0.35 : 1.52,
        turn: face ? 1.45 : 1.08, wrist: impact ? -0.22 : -0.48,
      };
    }
    return posture(body, poseRig(rig, pose), impact ? 0.23 : 0.06);
  }
  const brace = target(false), tuck = target(true);
  const origin = [mass.x, mass.y, mass.z];
  let impactTime, frames = initial, positions = skin.deform(initial).positions;
  return {
    direction,
    get frames() { return frames; },
    sample(time, height) {
      if (impactTime === undefined && (height < 0.56 * body.scale || time > 0.8)) impactTime = time;
      if (impactTime !== undefined && time > impactTime + 0.42) return positions;
      const shape = interpolatePose(from, brace, ease(time / 0.3));
      const amount = impactTime == null ? 0 : ease((time - impactTime) / 0.4);
      frames = reconstruct(rig, interpolatePose(shape, tuck, amount));
      if (state.momentum) {
        const center = bodyCenter(body, frames);
        for (const frame of new Set(Object.values(frames))) {
          for (let j = 0; j < 3; j++) frame[4 * j + 3] += origin[j] - center[j];
        }
      }
      positions = skin.deform(frames).positions;
      return positions;
    },
  };
}
