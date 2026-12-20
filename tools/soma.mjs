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
  const exchange = ['--exchange','--carry','--duty','--freight'].includes(process.argv[2]);
  const name = exchange ? process.argv[2].slice(2) : 'soma';
  const data = JSON.parse(await readFile(`out/${name}.json`, 'utf8'));
  await writeFile(`out/${name}.html`, await somaPage(data, exchange ? 'exchange' : name));
  console.log(`out/${name}.html`, exchange ? data.frames.length+' solved frames' : data.trials.length+' simulated trials');
}
