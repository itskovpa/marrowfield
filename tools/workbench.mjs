import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { posix } from 'node:path';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const imports = {};

async function include(path) {
  if (Object.hasOwn(imports, path)) return;
  const dependencies = [];
  const source = (await read(path)).replace(/from '(\.\.?\/[^']+\.mjs)'/g, (_, relative) => {
    const key = posix.join(posix.dirname(path), relative);
    dependencies.push(key);
    return `from '${key}'`;
  });
  imports[path] = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
  for (const key of dependencies) await include(key);
}

await include('workbench/main.mjs');
const html = (await read('workbench/index.html'))
  .replace('WORKBENCH_STYLES', await read('workbench/style.css'))
  .replace('WORKBENCH_MODULES', JSON.stringify({ imports }))
  .replace('DEFAULT_RECIPE', (await read('examples/lift.json')).replaceAll('<', '\\u003c'));
await mkdir(new URL('out/', root), { recursive: true });
await writeFile(new URL('out/workbench.html', root), html);
console.log(`out/workbench.html: ${Object.keys(imports).length} modules, ${Buffer.byteLength(html)} bytes`);
