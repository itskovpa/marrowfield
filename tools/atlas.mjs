import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildArm } from '../src/anatomy/arm.mjs';
import { buildBody } from '../src/anatomy/body.mjs';

const directory = process.argv[2];
if (!directory) throw new Error('Usage: node tools/atlas.mjs <directory containing both BodyParts3D IS-A text indexes>');
const hashes = {
  'isa_parts_list_e.txt': 'ab7796deedd49205e77f3609a1cb8c53e2bbee14ecb5c9a6ca05227469780513',
  'isa_element_parts.txt': 'a3de74423f943b0d724ae8f59b3a817f87c423a544f8db98113b1980817cbeaf',
};

async function indexLines(file) {
  const bytes = await readFile(join(directory, file));
  if (createHash('sha256').update(bytes).digest('hex') !== hashes[file]) {
    throw new Error(`${file} has changed. Check the original bytes, release, attribution and schema before updating the hash.`);
  }
  return bytes.toString('utf8').trimEnd().split(/\r?\n/).slice(1);
}

const ordinal = { Thumb: 'first', Index: 'second', Middle: 'third', Ring: 'fourth', Little: 'fifth' };
function atlasName({ name, group }, side) {
  if (!group || group === 'Wrist') return `${side} ${name === 'Triquetrum' ? 'triquetral' : name.toLowerCase()}`;
  if (name === 'Metacarpal') return `${side} ${ordinal[group]} metacarpal bone`;
  const digit = group === 'Thumb' ? 'thumb' : `${group.toLowerCase()} finger`;
  return `${name.toLowerCase()} of ${side} ${digit}`;
}

const recipe = JSON.parse(await readFile(new URL('../examples/lift.json', import.meta.url), 'utf8'));
const { parts } = buildArm(buildBody(recipe.body));
const requested = new Map();
for (const part of parts) {
  for (const side of ['left', 'right']) {
    const name = atlasName(part, side);
    if (requested.has(name)) throw new Error(`Ambiguous bone name: ${name}`);
    requested.set(name, { id: part.id, side });
  }
}
const concepts = new Map();
for (const line of await indexLines('isa_parts_list_e.txt')) {
  const [concept, representation, name] = line.split('\t');
  const bone = requested.get(name);
  if (!bone) continue;
  if (bone.concept || concepts.has(concept)) throw new Error(`Ambiguous atlas concept: ${name}`);
  Object.assign(bone, { concept, representation, elements: [] });
  concepts.set(concept, bone);
}
for (const line of await indexLines('isa_element_parts.txt')) {
  const [concept, , element] = line.split('\t');
  concepts.get(concept)?.elements.push(element);
}
for (const [name, bone] of requested) {
  if (!bone.elements?.length) throw new Error(`Missing atlas mapping: ${name}`);
}
console.log(JSON.stringify({
  source: 'https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html',
  attribution: 'BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International',
  license: 'https://creativecommons.org/licenses/by/4.0/',
  changes: 'Selected and joined upper-limb identifiers from the IS-A tables with Marrowfield bone IDs and sides.',
  sha256: hashes,
  bones: [...requested.values()],
}, null, 2));
