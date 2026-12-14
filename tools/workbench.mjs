import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { importMap } from './modules.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const { imports } = await importMap('workbench/main.mjs');
const template = (await read('workbench/index.html'))
  .replace('WORKBENCH_STYLES', await read('workbench/style.css'))
  .replace('WORKBENCH_MODULES', JSON.stringify({ imports }));
await mkdir(new URL('out/', root), { recursive: true });
for (const name of ['workbench', 'target', 'landmarks', 'hands', 'muscles']) {
  const recipe = JSON.parse(await read(name === 'landmarks' ? 'examples/landmarks.json' : 'examples/muscle.json'));
  if (name === 'target') Object.assign(recipe.workbench, { take: 'target', selected: 'femur', frame: 145 });
  if (name === 'muscles') recipe.workbench.layer = 'muscles';
  if (name === 'hands') Object.assign(recipe.workbench, { take: 'hands', scope: 'hand', side: 'left', skin: true, selected: 'scaphoid', frame: 0 });
  const html = template.replace('DEFAULT_RECIPE', JSON.stringify(recipe).replaceAll('<', '\\u003c'));
  await writeFile(new URL(`out/${name}.html`, root), html);
  console.log(`out/${name}.html: ${Object.keys(imports).length} modules, ${Buffer.byteLength(html)} bytes`);
}
