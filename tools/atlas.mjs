import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildArm, shaftIds } from '../src/anatomy/arm.mjs';
import { buildBody } from '../src/anatomy/body.mjs';
import { diameters } from './sections.mjs';
import { fitArm, pointsMm } from './registration.mjs';

const directory = process.argv[2];
if (!directory) throw new Error('Usage: node tools/atlas.mjs <BodyParts3D IS-A directory> [--profiles|--fit]');
const fit = process.argv.includes('--fit');
const profiles = fit || process.argv.includes('--profiles');
const referenceArms = { left: {}, right: {} };
const hashes = {
  'isa_parts_list_e.txt': 'ab7796deedd49205e77f3609a1cb8c53e2bbee14ecb5c9a6ca05227469780513',
  'isa_element_parts.txt': 'a3de74423f943b0d724ae8f59b3a817f87c423a544f8db98113b1980817cbeaf',
};
if (profiles) Object.assign(hashes, {
  'FJ3262.obj': '531b1494af8a64b4ba651544fc2f61af71150c0f88f1210b266f2f758ae0880c',
  'FJ3368.obj': '7cb62a309c0b5adf510513e1e3c32bcee0c1e8a91446e5ed729f16c195288e32',
  'FJ3277.obj': '953d12e4add2557ea32b762f84ce14a386de9e31b01851dead5fe3613efdd946',
  'FJ3349.obj': 'd3458b34bb7a3160dab00283885bb2371ce1500ac33e9d0a0ea0dad2e1e2b65b',
  'FJ3286.obj': '53c8bf73fc78c6c780722a33c2101892a550704648956e897add4e141ff3536c',
  'FJ3391.obj': '9bb74a6d35da93b4fc7a7ebb21b228290348d318bbf8772c74a196d84c8e439d',
});

async function verifiedLines(file) {
  const bytes = await readFile(join(directory, file));
  if (createHash('sha256').update(bytes).digest('hex') !== hashes[file]) {
    throw new Error(`${file} has changed. Check the original bytes, release, attribution and schema before updating the hash.`);
  }
  return bytes.toString('utf8').trimEnd().split(/\r?\n/);
}

function profileMm(points, id) {
  const heights = points.map(point => point[1]);
  const low = Math.min(...heights), high = Math.max(...heights);
  const nearElbow = points.filter(([, height]) =>
    (id === 'humerus' ? height - low : high - height) <= 0.1 * (high - low));
  const round = value => Math.round(value * 10) / 10;
  function span(axis) {
    const values = nearElbow.map(point => point[axis]);
    return round(Math.max(...values) - Math.min(...values));
  }
  return { vertical: round(high - low), elbowWidth: span(0), elbowDepth: span(2) };
}

async function compareProfile(bone, part) {
  const file = `${bone.elements[0]}.obj`;
  const lines = await verifiedLines(file);
  if (!lines.includes(`# Concept ID : ${bone.concept}`) || !lines.includes(`# Representation ID : ${bone.representation}`)) {
    throw new Error(`Unexpected atlas record in ${file}`);
  }
  const atlas = lines.filter(line => line.startsWith('v ')).map(line => {
    const [, across, posterior, up] = line.split(/\s+/).map(Number);
    if ((bone.side === 'left' ? across : -across) <= 0) throw new Error(`Unexpected side in ${file}`);
    return [across, up, -posterior];
  });
  const proxy = pointsMm(part);
  const indices = lines.filter(line => line.startsWith('f ')).flatMap(line => {
    const face = line.trim().split(/\s+/).slice(1).map(token => Number(token.split('/')[0]) - 1);
    if (face.length !== 3 || !face.every(index => atlas[index])) throw new Error(`Unexpected face in ${file}`);
    return face;
  });
  if (fit) {
    const points = bone.side === 'left' ? atlas : atlas.map(([across, up, forward]) => [-across, up, forward]);
    referenceArms[bone.side][bone.id] = { points, indices };
  }
  const fractions = Array.from({ length: 13 }, (_, index) => (4 + index) / 20);
  const reference = diameters(atlas, indices, fractions), model = diameters(proxy, part.indices, fractions);
  const errors = model.map((value, index) => Math.abs(value - reference[index]));
  const mean = values => values.reduce((total, value) => total + value, 0) / values.length;
  const round = value => Number(value.toFixed(3));
  return { atlas: profileMm(atlas, bone.id), proxy: profileMm(proxy, bone.id),
    shaft: { fractions, reference: reference.map(round), model: model.map(round),
      calibrationMAE: round(mean(errors.filter((_, index) => !(index % 2)))),
      intermediateMAE: round(mean(errors.filter((_, index) => index % 2))) } };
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
for (const line of (await verifiedLines('isa_parts_list_e.txt')).slice(1)) {
  const [concept, representation, name] = line.split('\t');
  const bone = requested.get(name);
  if (!bone) continue;
  if (bone.concept || concepts.has(concept)) throw new Error(`Ambiguous atlas concept: ${name}`);
  Object.assign(bone, { concept, representation, elements: [] });
  concepts.set(concept, bone);
}
for (const line of (await verifiedLines('isa_element_parts.txt')).slice(1)) {
  const [concept, , element] = line.split('\t');
  concepts.get(concept)?.elements.push(element);
}
for (const [name, bone] of requested) {
  if (!bone.elements?.length) throw new Error(`Missing atlas mapping: ${name}`);
  if (profiles && shaftIds.includes(bone.id)) {
    bone.profileMm = await compareProfile(bone, parts.find(part => part.id === bone.id));
  }
}
console.log(JSON.stringify({
  source: 'https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html',
  attribution: 'BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International',
  license: 'https://creativecommons.org/licenses/by/4.0/',
  changes: 'Selected and joined upper-limb identifiers from the IS-A tables with Marrowfield bone IDs and sides.' +
    (profiles ? ' Mapped OBJ vertices to (X,Z,-Y) mm; measured vertical and elbow-end bounds and aligned shaft diameters.' : '') +
    (fit ? ' Mirrored right arm, registered each arm as a unit, fit lengths and pose to left shaft centers, and compared end features, orientation assumptions and triangle clearance.' : ''),
  registration: fit ? fitArm(recipe.body, referenceArms) : undefined,
  sha256: hashes,
  bones: [...requested.values()],
}, null, 2));
