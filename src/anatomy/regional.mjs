import { columnDot } from '../geometry/frame.mjs';
import { fingers } from './digits.mjs';

const bell = value => Math.exp(-value * value);
const clamp = value => Math.min(1, Math.max(0, value));

export function regionalOffsets({ parts, body }, { source, owners }) {
  const unit = body.scale / 1000;
  const offsets = new Float32Array(source.positions.length);
  const sides = ['left:', 'right:'].map((key, index) => {
    const sign = index ? -1 : 1;
    const sites = [];
    for (let vertex = 0; vertex < owners.length; vertex++) {
      const offset = vertex * 3, owner = parts[owners[vertex] - 1];
      const across = sign * source.positions[offset] / unit;
      if (across < 1) continue;
      const height = source.positions[offset + 1] / unit, depth = source.positions[offset + 2] / unit;
      if (owner.bone === 'ulna' || owner.bone === 'radius') {
        const along = (body.elbow[1] - height * unit) / body.forearmM;
        if (along < 0.1 || along > 0.91 || depth < 1) continue;
        const belly = bell((along - 0.36) / 0.23) * clamp(depth / 30);
        sites.push({ offset, flexors: 3.2 * belly });
      } else if (owner.bone === 'C5' || owner.bone === 'sternum') {
        const front = clamp(depth / 45), back = clamp(-depth / 45);
        const falloff = clamp(across / 24);
        const scm = 3.7 * front * bell((across - 24 - 0.37 * (height - 1520)) / 11) * bell((height - 1540) / 43);
        const splenius = 3.4 * back * bell((across - 31) / 20) * bell((height - 1541) / 47);
        const pec = 6 * front * bell((across - 87) / 63) * bell((height - 1362 - 0.25 * across) / 64);
        const blade = 6 * back * bell((across - 110) / 52) * bell((height - 1398) / 79);
        const trap = 6 * back * bell((across - 82) / 57) * bell((height - 1485) / 54);
        const collar = 10 * bell((height - 1463) / 74) * clamp((across - 35) / 110);
        if (scm + splenius + pec + blade + trap + collar > 0.05) {
          sites.push({ offset, scm, splenius, pec, blade, trap, collar, falloff });
        }
      }
    }
    const joints = fingers.map(name => [key + name + '-1', key + name + '-2']);
    return { key, sites, joints, sign };
  });
  return frames => {
    offsets.fill(0);
    let active = false;
    const yaw = columnDot(frames.chest, 0, frames.head, 2);
    const nod = -columnDot(frames.chest, 1, frames.head, 2);
    for (const { key, sites, joints, sign } of sides) {
      const chest = frames[key + 'chest'], girdle = frames[key + 'girdle'];
      const lift = clamp(6 * columnDot(chest, 1, girdle, 0));
      const forward = 10 * columnDot(chest, 2, girdle, 0);
      const extension = clamp(-forward), reach = clamp(forward);
      const turn = sign * yaw;
      const scm = clamp(-turn + nod), splenius = clamp(turn - nod);
      let grip = 0;
      for (const [base, middle] of joints) grip += clamp(-columnDot(frames[base], 2, frames[middle], 1)) / 4;
      active ||= lift + reach + extension + scm + splenius + grip > 1e-7;
      for (const site of sites) {
        const { offset } = site;
        if (site.flexors !== undefined) {
          offsets[offset + 2] = unit * site.flexors * grip;
          continue;
        }
        const neck = site.scm * scm - site.splenius * splenius;
        offsets[offset] = unit * sign * site.falloff * (0.45 * Math.abs(neck) + site.blade * reach);
        offsets[offset + 1] = unit * lift * (site.collar + site.trap);
        offsets[offset + 2] = unit * site.falloff * (neck + site.pec * reach + 0.65 * site.collar * forward
          - site.blade * extension - site.trap * lift);
      }
    }
    return active ? offsets : undefined;
  };
}
