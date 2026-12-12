import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { collection } from './captures.mjs';

const args = process.argv.slice(2);
const path = 'out/mocap/catalog.html';
if (args.includes('--download')) {
  const response = await fetch('https://mocap.cs.cmu.edu/search.php?subjectnumber=%25&motion=%25', { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`CMU catalog: ${response.status}`);
  await mkdir('out/mocap', { recursive: true });
  await writeFile(path, await response.text());
}
const html = await readFile(path, 'utf8');
const query = args.filter(arg => arg !== '--download').join(' ').toLowerCase();
const catalog = new Map();
for (const row of html.split(/<TR[^>]*>/i)) {
  const id = row.match(/\/(\d+_\d+)\.amc"/i)?.[1];
  if (!id) continue;
  const cells = Array.from(row.matchAll(/<TD>(.*?)<\/TD>/gis), match => match[1].trim());
  const label = cells[2].replace(/<[^>]*>/g, '').replace(/[\x00-\x1f\x7f-\x9f]/g, ' ');
  const rate = Number(cells[8]);
  const name = collection.find(([, trial]) => trial === id)?.[0];
  catalog.set(id, { label, rate, name });
}
for (const [, id] of collection) {
  if (catalog.get(id)?.rate !== 120) throw new Error(`Check CMU catalog structure and sample rate for ${id}`);
}
for (const [id, { label, rate, name }] of catalog) {
  if (query ? `${id} ${label} ${name ?? ''}`.toLowerCase().includes(query) : name) {
    console.log(`${id}  ${rate || '?'} Hz  ${label}${name ? `  [${name}]` : ''}`);
  }
}
console.log(`${catalog.size} indexed trials; ${collection.length} selected for export`);
