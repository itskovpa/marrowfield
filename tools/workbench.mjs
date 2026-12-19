import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { importMap } from './modules.mjs';
import { reachTiming } from './reach-timing.mjs';
import { walkCycle } from './walk-cycle.mjs';
import { floorClips } from './floor-clips.mjs';
import { initialBypass, trainedBypass } from '../src/training/corridor.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const { imports } = await importMap('workbench/main.mjs');
const template = (await read('workbench/index.html'))
  .replace('WORKBENCH_STYLES', await read('workbench/style.css'))
  .replace('WORKBENCH_MODULES', JSON.stringify({ imports }));
await mkdir(new URL('out/', root), { recursive: true });
const { body } = JSON.parse(await read('examples/lift.json'));
const cycle = await walkCycle(body);
const junction = (await read('workbench/junction.html'))
  .replace('WORKBENCH_MODULES', JSON.stringify(await importMap('workbench/junction.mjs')))
  .replace('JUNCTION_INPUT', JSON.stringify({ body, cycle }));
await writeFile(new URL('out/junction.html', root), junction);
console.log('out/junction.html');
const pass = (await read('workbench/pass.html'))
  .replace('WORKBENCH_MODULES', JSON.stringify(await importMap('workbench/pass.mjs')))
  .replace('PASS_INPUT', JSON.stringify(body));
await writeFile(new URL('out/pass.html', root), pass);
console.log('out/pass.html');
const navigation = (await read('workbench/navigation.html'))
  .replace('WORKBENCH_MODULES', JSON.stringify(await importMap('workbench/navigation.mjs')))
  .replace('NAV_INPUT', JSON.stringify({ body, cycle, trained: trainedBypass, initial: initialBypass }));
await writeFile(new URL('out/navigation.html', root), navigation);
console.log('out/navigation.html');
const clips = await floorClips(body);
const walk = (await read('workbench/walk.html'))
  .replace('WORKBENCH_STYLES', await read('workbench/style.css'))
  .replace('BALANCE_STYLES', await read('workbench/balance.css'))
  .replace('WORKBENCH_MODULES', JSON.stringify(await importMap('workbench/walk.mjs')))
  .replace('WALK_INPUT', JSON.stringify({ body, cycle, clips }));
await writeFile(new URL('out/walk.html', root), walk);
console.log('out/walk.html: ' + (cycle ? 'CMU walk cycle' : 'procedural gait') + ', ' + Object.keys(clips).length + ' floor tracks');
const timing = await reachTiming(body);
const balance = (await read('workbench/balance.html'))
  .replace('WORKBENCH_STYLES', await read('workbench/style.css'))
  .replace('BALANCE_STYLES', await read('workbench/balance.css'))
  .replace('WORKBENCH_MODULES', JSON.stringify(await importMap('workbench/balance.mjs')))
  .replace('BALANCE_INPUT', JSON.stringify({ body, timing }));
await writeFile(new URL('out/balance.html', root), balance);
console.log('out/balance.html: ' + (timing ? 'CMU reach timing' : 'procedural timing'));
for (const name of ['workbench', 'target', 'landmarks', 'hands', 'muscles']) {
  const recipe = JSON.parse(await read(name === 'landmarks' ? 'examples/landmarks.json' : 'examples/muscle.json'));
  if (name === 'target') Object.assign(recipe.workbench, { take: 'target', selected: 'femur', frame: 145 });
  if (name === 'muscles') recipe.workbench.layer = 'muscles';
  if (name === 'hands') Object.assign(recipe.workbench, { take: 'hands', scope: 'hand', side: 'left', skin: true, selected: 'scaphoid', frame: 0 });
  const html = template.replace('DEFAULT_RECIPE', JSON.stringify(recipe).replaceAll('<', '\\u003c'));
  await writeFile(new URL(`out/${name}.html`, root), html);
  console.log(`out/${name}.html: ${Object.keys(imports).length} modules, ${Buffer.byteLength(html)} bytes`);
}
