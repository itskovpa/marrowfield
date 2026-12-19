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
  let latest;
  page.on('pageerror', error => { errors.push(error); console.error(error); });
  await page.exposeFunction('somaStep', async message => {
    worker.stdin.write(JSON.stringify(message) + '\n');
    latest = await receive();
    return latest;
  });
  await page.setContent(await somaPage(meta));
  if (check) {
    const assert = (await import('node:assert/strict')).default;
    const until = async time => page.waitForFunction(t => parseFloat(document.querySelector('#time').innerText) > t, time);
    await page.waitForFunction(() => parseFloat(document.querySelector('#time').innerText) > .3);
    assert.equal(latest.heading, 0);
    assert(await page.locator('#legend').isVisible());
    await page.keyboard.down('w');
    await until(1.7);
    assert(latest.pose[0][0] > .7 && latest.pose[0][2] > .75);
    await page.keyboard.up('w');
    await page.keyboard.down('a');
    await until(2.9);
    assert(latest.pose[0][1] > .25);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await until(4.2);
    assert(latest.speed < .2);
    await page.keyboard.up('a');
    await page.keyboard.press('f');
    await page.locator('#legend').waitFor({ state: 'hidden' });
    await page.keyboard.press('f');
    await page.locator('#legend').waitFor({ state: 'visible' });
    await page.selectOption('#landmark', 'Right wrist');
    await page.waitForFunction(() => document.querySelector('#joint').textContent === 'Right wrist');
    await page.keyboard.press('0');
    await page.waitForFunction(() => parseFloat(document.querySelector('#time').innerText) < .5);
    await until(.35);
    await page.keyboard.press('t');
    await page.waitForFunction(() => document.querySelector('#event').innerText === 'Chest push');
    await page.keyboard.press('u');
    await page.waitForFunction(() => parseFloat(document.querySelector('#time').innerText) > 2.2);
    await page.keyboard.press('p');
    await page.waitForFunction(() => document.querySelector('#torque').value === '0.0 N·m');
    assert(!latest.driven && latest.pose[0][2] < .4);
    assert.equal(await page.locator('#range').textContent(), '-160.0° to 0.0°');
    assert.equal(await page.locator('#target').textContent(), 'Off');
    assert.equal(await page.locator('#gap').textContent(), '0.0 cm');
    assert.equal(await page.locator('#event').textContent(), 'Motors off · Limits on');
    await page.keyboard.press('0');
    await page.waitForFunction(() => parseFloat(document.querySelector('#time').innerText) < .5);
    await page.selectOption('#clip', 'Jog');
    await page.waitForFunction(() => parseFloat(document.querySelector('#time').innerText) > 1);
    assert(latest.driven && latest.torque.some(t => t !== 0));
    if (errors.length) throw errors[0];
    console.log('Live WASD, focus loss, fit overlay, push, release, pause, restart and motion switch passed');
  } else await once(page, 'close');
} finally {
  // Stop the render loop before closing its command pipe.
  try { await browser?.close(); }
  finally { worker.stdin.end(); }
}
