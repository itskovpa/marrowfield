import { blend, dualQuaternion } from '../geometry/binding.mjs';
import { transform } from '../geometry/frame.mjs';

const smooth = phase => phase * phase * (3 - 2 * phase);
const mix = (first, second, weight) => first + (second - first) * weight;

export function strideTransition(first, second, start, finish, entry, exit) {
  if (![start, finish, entry, exit].every(Number.isSafeInteger) || start < 0 || start >= finish || finish >= first.count ||
      entry < 0 || entry >= exit || exit >= second.count) throw new RangeError('Invalid stride bounds');
  if (JSON.stringify([...first.bones]) !== JSON.stringify([...second.bones])) throw new Error('Expected the same capture skeleton');
  if ((first.headPitchRad ?? 0) !== (second.headPitchRad ?? 0)) throw new Error('Mismatched capture calibration');
  const outgoing = finish - start, incoming = exit - entry;
  const duration = Math.round((outgoing + incoming) / 2);
  const end = start + duration;
  const left = new Float64Array(8), right = new Float64Array(8), scratch = new Float64Array(8);
  function interpolate(prior, next, weight) {
    const world = Object.create(null);
    for (const name of Object.keys(prior)) {
      const frame = new Float64Array(12);
      dualQuaternion(prior[name].frame, left);
      dualQuaternion(next[name].frame, right);
      blend(left, right, weight, scratch, frame);
      if (name === 'root') {
        world.root = { frame, end: prior.root.end.map((value, axis) => mix(value, next.root.end[axis], weight)) };
      } else {
        const { offset, parent } = first.bones.get(name);
        const start = world[parent].end;
        world[name] = { frame, start, end: transform(frame, offset).map((value, axis) => value + start[axis]) };
      }
    }
    return world;
  }
  function sample(clip, time) {
    const index = Math.floor(time);
    return index === time ? clip.pose(index) : interpolate(clip.pose(index), clip.pose(index + 1), time - index);
  }
  const schedule = [];
  function position(clip, time) {
    const base = Math.floor(time), next = clip.rootAt(Math.ceil(time));
    return clip.rootAt(base).map((value, axis) => mix(value, next[axis], time - base));
  }
  let priorFirst = first.rootAt(start), priorSecond = second.rootAt(entry);
  const travel = priorFirst.slice();
  for (let tick = 0; tick <= duration; tick++) {
    let phase = tick / duration;
    for (let iteration = 0; iteration < 5; iteration++) {
      const elapsed = outgoing * phase + (incoming - outgoing) * phase ** 3 * (1 - phase / 2);
      phase -= (elapsed - tick * (outgoing + incoming) / (2 * duration)) / mix(outgoing, incoming, smooth(phase));
    }
    const timeA = start + outgoing * phase, timeB = entry + incoming * phase;
    const currentA = position(first, timeA), currentB = position(second, timeB);
    const weight = smooth(phase);
    for (const axis of [0, 2]) travel[axis] += mix(currentA[axis] - priorFirst[axis], currentB[axis] - priorSecond[axis], weight);
    schedule.push({ timeA, timeB, weight, travel: travel.slice() });
    priorFirst = currentA;
    priorSecond = currentB;
  }
  function pose(index) {
    if (index <= start) return first.pose(index);
    const key = schedule[Math.min(index, end) - start];
    const world = index >= end ? second.pose(exit + index - end) :
      interpolate(sample(first, key.timeA), sample(second, key.timeB), key.weight);
    for (const axis of [0, 2]) {
      const shift = key.travel[axis] - (index >= end ? priorSecond : world.root.end)[axis];
      for (const joint of Object.values(world)) joint.end[axis] += shift;
    }
    return world;
  }
  return { bones: first.bones, headPitchRad: first.headPitchRad, count: end + second.count - exit, start, end, pose };
}
