import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { importMap } from './modules.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const { imports } = await importMap('workbench/main.mjs');
const html = (await read('workbench/index.html'))
  .replace('WORKBENCH_STYLES', await read('workbench/style.css'))
  .replace('WORKBENCH_MODULES', JSON.stringify({ imports }))
  .replace('DEFAULT_RECIPE', (await read('examples/muscle.json')).replaceAll('<', '\\u003c'));
await mkdir(new URL('out/', root), { recursive: true });
await writeFile(new URL('out/workbench.html', root), html);
console.log(`out/workbench.html: ${Object.keys(imports).length} modules, ${Buffer.byteLength(html)} bytes`);
