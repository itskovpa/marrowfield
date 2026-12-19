import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
if (args.length > 1 || args.some(arg => arg !== '--full')) throw new Error('Usage: node tools/verify.mjs [--full]');
const full = args.includes('--full');
const root = fileURLToPath(new URL('../', import.meta.url));
let checks = 0;
const start = performance.now();
function run(script, ...options) {
  const command = [`${script}.mjs`, ...options];
  console.log(`\n> node ${command.join(' ')}`);
  execFileSync(process.execPath, command, { cwd: root, stdio: 'inherit' });
  checks++;
}

run('tools/acclaim-check');
run('tools/balance');
run('tools/walking');
run('tools/gait');
run('tools/recovery');
run('tools/acrobatics');
run('tools/running');
run('tools/momentum');
run('tools/hierarchy');
run('tools/muscle-balance');
run('tools/sphere-contact');
run('tools/prop-contact', ...(full ? ['--sweep'] : []));
run('tools/passing', ...(full ? ['--sweep'] : []));
run('tools/muscle-gait');
run('tools/stride-reference');
run('tools/train-crossing');
run('tools/shared', ...(full ? ['--sweep'] : []));
run('tools/convoy', ...(full ? ['--sweep'] : []));
run('tools/shared-replay');
run('tools/detour-guard', '71529', ...(full ? ['--sweep'] : []));
run('tools/traffic-check', ...(full ? ['--benchmark'] : []));
run('tools/exchange');
run('tools/navigation');
run('tools/replanning', ...(full ? ['--full'] : []));
run('tools/sidestep');
run('tools/hands');
run('tools/musculature', ...(full ? ['--full'] : []));
run('tools/enclosure', '--hands', ...(full ? ['--full'] : ['--sweep', '--detail']));
run('tools/animate', '--hands', '--check');
run('tools/lift-check');
run('tools/bake');
run('tools/proximity');
run('tools/registration-check');
run('tools/humerus');
const landmarks = 'examples/landmarks.json';
for (const check of ['clearance', 'body', 'passive', 'character']) run(`tools/${check}`, landmarks, '--sweep');
run('tools/tissue', '--landmarks', '--sweep');
run('tools/animate', landmarks, '--check');
run('tools/clearance', '--sweep');
run('tools/body', 'examples/muscle.json', '--sweep');
run('tools/passive', '--sweep');
run('tools/tissue', '--sweep');
run('tools/character', '--sweep');
for (const take of ['--kick', '--target']) run('tools/legs', take, ...(full ? ['--full'] : []));
for (const take of [[], ['--landmarks'], ['--kick'], ['--target']]) {
  run('tools/enclosure', ...take, ...(full ? ['--full'] : ['--sweep', '--panels']));
}
run('tools/authority');
run('tools/target', '--full');
run('examples/replay');
for (const take of [[], ['--kick'], ['--target'], ['--stride']]) run('tools/animate', ...take, '--check');
run('tools/workbench');
console.log(`\n${checks} offline commands passed in ${((performance.now() - start) / 1000).toFixed(1)} s (${full ? 'full' : 'sampled'} enclosure)`);
