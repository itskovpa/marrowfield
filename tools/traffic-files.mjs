import { readFile, rename, writeFile } from 'node:fs/promises';
import { readTraffic } from '../src/training/traffic-search.mjs';

export async function saveReport(path, data) {
  await writeFile(path + '.tmp', JSON.stringify(data, null, 2) + '\n');
  await rename(path + '.tmp', path);
}

export async function loadTraffic(path) {
  const { format, seed, generation, policy } = readTraffic(JSON.parse(await readFile(path, 'utf8')));
  return { format, seed, generation, policy };
}
