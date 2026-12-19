import { readFile, writeFile } from 'node:fs/promises';
import { importMap } from './modules.mjs';
import { pathToFileURL } from 'node:url';

export async function somaPage(data, entry = 'soma') {
  const { body } = JSON.parse(await readFile('examples/lift.json', 'utf8'));
  const modules = await importMap(`workbench/${entry}.mjs`);
  return (await readFile(`workbench/${entry}.html`, 'utf8'))
    .replace('MODULES_JSON', () => JSON.stringify(modules))
    .replace('SOMA_JSON', () => JSON.stringify({ ...data, body }).replaceAll('<', '\\u003c'));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const data = JSON.parse(await readFile('out/soma.json', 'utf8'));
  await writeFile('out/soma.html', await somaPage(data));
  console.log('out/soma.html', data.trials.length, 'simulated trials');
}
