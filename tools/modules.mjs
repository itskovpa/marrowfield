import { readFile } from 'node:fs/promises';
import { posix } from 'node:path';

const root = new URL('../', import.meta.url);

export async function importMap(entry) {
  const imports = {};
  async function include(path) {
    if (Object.hasOwn(imports, path)) return;
    const dependencies = [];
    const source = (await readFile(new URL(path, root), 'utf8')).replace(/from '(\.\.?\/[^']+\.mjs)'/g, (_, relative) => {
      const key = posix.join(posix.dirname(path), relative);
      dependencies.push(key);
      return `from '${key}'`;
    });
    imports[path] = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
    for (const key of dependencies) await include(key);
  }
  await include(entry);
  return { imports };
}
