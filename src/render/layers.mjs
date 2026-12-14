import { identity } from '../geometry/frame.mjs';
import { buildSkin } from '../anatomy/skin.mjs';
import { buildTissue } from '../anatomy/tissue.mjs';
import { chainRenderer } from './chains.mjs';
import { buildChains } from '../anatomy/chains.mjs';
import { buildMusculature } from '../anatomy/musculature.mjs';
import { muscleRenderer } from './musculature.mjs';
import { Surface } from '../geometry/surface.mjs';
import { bakeDeformation, deformationPlayer } from '../motion/deformation.mjs';

export function anatomyLayers(rig, contraction, paths = buildMusculature(rig)) {
  const chains = contraction?.chains ?? buildChains(rig, { slackMm: 2, stiffnessNPerMm: 9 });
  const ids = new Map(rig.parts.map((part, index) => [part.id, index + 1]));
  const drawChain = chainRenderer(rig.body.scale, rig.body.elbow);
  let lastRegion, lastIndices, filtered, cached, drawPaths, skin, tissue;
  function surface(frames, frame, layer) {
    skin ??= buildSkin(rig, chains, paths);
    if (!contraction || layer === 'base') return skin.deform(frames);
    tissue ??= buildTissue(rig, chains, skin);
    if (layer !== 'cached') return tissue.deform(frames, frame, layer);
    cached ??= deformationPlayer(skin.source, bakeDeformation(skin.source, tissue, chains[0].angle.length, 60));
    return Surface.updateNormals(skin.deform(frames, cached(frame / 60)));
  }
  return (draw, frames, frame, layer, parts = rig.parts, focus) => {
    const region = parts === rig.parts ? null : new Set(parts.map(part => ids.get(part.id)));
    if (layer !== 'skin' && layer !== 'base' && layer !== 'cached') {
      for (const part of parts) draw(part, frames[part.frame], part === focus ? [300, 158, 66] : [255, 242, 211], ids.get(part.id));
      if (layer === 'bones') return;
      for (const chain of chains) {
        const id = ids.get(chain.owners[0]);
        if (!region || region.has(id)) drawChain(draw, chain, frames, frame, layer, id);
      }
      if (layer === 'ligaments') return;
      drawPaths ??= muscleRenderer(paths);
      drawPaths(draw, frames, region);
      if (layer !== 'fascia') return;
    }
    const mesh = surface(frames, frame, layer);
    if (!region) return draw(mesh, identity);
    const key = [...region].join(',');
    if (lastRegion !== key || lastIndices !== mesh.indices) {
      lastRegion = key;
      lastIndices = mesh.indices;
      filtered = mesh.indices.filter((_, index, indices) => {
        const begin = index - index % 3;
        return region.has(mesh.owners[indices[begin]]) && region.has(mesh.owners[indices[begin + 1]]) &&
          region.has(mesh.owners[indices[begin + 2]]);
      });
    }
    draw({ ...mesh, indices: filtered }, identity);
  };
}
