import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { somaPage } from './soma.mjs';

const check = process.argv.includes('--check');
const require = createRequire(import.meta.url);
const { chromium } = require(require.resolve('playwright-core', { paths: [resolve('out/qa'), process.cwd()] }));
const python = process.env.PM_PYTHON ?? (process.platform === 'win32' ?
  'out/pm-env/Scripts/python.exe' : 'out/pm-env/bin/python');
const worker = spawn(python, ['tools/protomotions.py', '--stream'], { stdio: ['pipe', 'pipe', 'inherit'] });
const lines = createInterface({ input: worker.stdout })[Symbol.asyncIterator]();
async function receive() {
  const { value, done } = await lines.next();
  if (done) throw new Error('ProtoMotions process ended early');
  return JSON.parse(value);
}
let browser;
try {
  const meta = await receive();
  browser = await chromium.launch({ executablePath: process.env.CHROME,
    channel: process.env.CHROME ? undefined : 'chrome', headless: check });
  const page = await browser.newPage({ offline: true, viewport: check ? { width: 1180, height: 760 } : null });
  const errors = [];
  page.on('pageerror', error => { errors.push(error); console.error(error); });
  await page.exposeFunction('somaStep', message => {
    worker.stdin.write(JSON.stringify(message) + '\n');
    return receive();
  });
  await page.setContent(await somaPage(meta));
  if (check) {
    await page.waitForFunction(() => parseFloat(document.querySelector('#time').innerText) > .3);
    await page.keyboard.press('t');
    await page.waitForFunction(() => document.querySelector('#event').innerText === 'Chest push');
    await page.keyboard.press('u');
    await page.waitForFunction(() => parseFloat(document.querySelector('#time').innerText) > 2.2);
    await page.keyboard.press('p');
    await page.waitForFunction(() => document.querySelector('#torque').value === '0.0 N·m');
    await page.keyboard.press('0');
    await page.waitForFunction(() => parseFloat(document.querySelector('#time').innerText) < .5);
    await page.selectOption('#clip', 'Jog');
    await page.waitForFunction(() => parseFloat(document.querySelector('#time').innerText) > 1);
    if (errors.length) throw errors[0];
    console.log('Live inference, push, release, pause, restart and motion switch passed');
  } else await once(page, 'close');
} finally {
  worker.stdin.end();
  await browser?.close();
}
