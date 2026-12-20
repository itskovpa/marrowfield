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
const grasp = process.argv.includes('--grasp');
const carry = process.argv.includes('--carry');
const duty = process.argv.includes('--duty');
const freight = process.argv.includes('--freight');
const exchange = duty || carry || freight || process.argv.includes('--exchange');
if (exchange && (grasp || process.argv.includes('--record'))) {
  throw new Error('Use --exchange alone for live play. Record with tools/soma_exchange.py.');
}
const script = exchange ? ['tools/soma_exchange.py', ...process.argv.slice(2).filter(
  arg => !['--exchange','--check'].includes(arg))] :
  grasp ? ['tools/soma_table.py'] : ['tools/protomotions.py', '--stream'];
if (!exchange && !grasp && process.argv.includes('--weights')) {
  const path = process.argv[process.argv.indexOf('--weights') + 1];
  if (!path) throw new Error('Expected --weights PATH');
  script.push('--weights', path);
}
const worker = spawn(python, ['-B', ...script], { stdio: ['pipe', 'pipe', 'inherit'] });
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
  await page.setContent(await somaPage(meta, exchange ? 'exchange' : grasp ? 'grasp' : 'soma'));
  if (check && exchange) {
    const assert = (await import('node:assert/strict')).default;
    await page.waitForFunction(() => parseFloat(document.querySelector('#time').innerText) > .1);
    await page.keyboard.press('h');
    await page.waitForFunction(() => parseFloat(document.querySelector('#time').innerText) > 3.4);
    assert(latest.hold && (freight ? latest.slide < .01 :
      duty ? !latest.powered : carry ? !latest.shared : latest.impulse.every(n => n === 0)));
    if (freight) {
      await page.keyboard.press('b');
      await page.waitForFunction(() => document.querySelector('#status').textContent === 'Waiting for door',
        null, { timeout: 90000 });
      assert(latest.slide < .01 && latest.force.slice(0,2).every(n => n > 0));
      await page.keyboard.press('g');
      await page.waitForFunction(() => document.querySelector('#status').textContent === 'Dropped');
    }
    if (duty) {
      await page.waitForFunction(() => parseFloat(document.querySelector('#time').innerText) > 5);
      assert.equal(latest.progress, 0);
      await page.keyboard.press('b');
      assert.equal(await page.getAttribute('#panel','aria-pressed'), 'true');
    }
    if (carry) {
      await page.keyboard.press('t');
      assert.equal(await page.getAttribute('#align','aria-pressed'), 'true');
      assert(await page.locator('#angles').isVisible());
      await page.waitForFunction(() => document.querySelector('#status').textContent === 'Waiting',
        null, { timeout: 90000 });
      assert(latest.force[0] > .2 && !latest.shared);
      await page.keyboard.press('g');
      await page.waitForFunction(() => document.querySelector('#status').textContent === 'Dropped');
      assert(latest.prop[2] < .15);
    }
    if (!carry && !freight) await page.keyboard.press('p');
    await page.keyboard.press('v');
    await page.setViewportSize({ width: 390, height: 800 });
    assert((await page.locator('#stage').boundingBox()).height > 400);
    await page.keyboard.press('h');
    await page.keyboard.press('0');
    await page.waitForFunction(() => parseFloat(document.querySelector('#time').innerText) < .5);
    await page.waitForFunction(() => document.querySelector('#play').textContent.includes('Retry'),
      null, { timeout: freight ? 240000 : 120000 });
    assert.equal(latest.status, duty ? 'Station ready' : carry || freight ? 'Delivered' : 'Exchange complete');
    assert(freight ? latest.crossed && latest.slide > 1.90 && latest.force[3] > 0 :
      duty ? latest.stocked && latest.powered :
      carry ? latest.transferred && latest.force[3] > 0 : latest.impulse.every(n => n > 0));
    if (errors.length) throw errors[0];
    console.log('Live deck, withheld signal, close-up, portrait, restart and two contacts passed');
  } else if (check && grasp) {
    const { checkGrasp } = await import('./grasp-ui-check.mjs');
    await checkGrasp(page, () => latest);
    if (errors.length) throw errors[0];
  } else if (check) {
    const assert = (await import('node:assert/strict')).default;
    const until = async time => page.waitForFunction(t => parseFloat(document.querySelector('#time').innerText) > t, time);
    await page.waitForFunction(() => parseFloat(document.querySelector('#time').innerText) > .3);
    assert.equal(latest.heading, 0);
    assert(await page.locator('#legend').isVisible());
    await page.keyboard.down('Shift');
    await page.keyboard.down('w');
    await until(4.3);
    assert.equal(await page.getAttribute('#sprint','aria-pressed'), 'true');
    assert(latest.trained);
    assert(latest.pose[0][0] > 9 && latest.pose[0][2] > .8);
    await page.keyboard.up('w');
    await page.keyboard.up('Shift');
    await page.selectOption('#gait', 'precision');
    await page.waitForFunction(() => parseFloat(document.querySelector('#time').innerText) < .5);
    assert(await page.locator('#sprint').isHidden());
    await page.selectOption('#gait', 'field');
    await until(.35);
    await page.keyboard.down('w');
    await until(1.7);
    assert.equal(latest.trained, false);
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
    const angle = name => latest.angle[meta.axes.indexOf(name)];
    await page.keyboard.press('v');
    await page.keyboard.press('g');
    await until(latest.time + .85);
    assert(angle('Left:indexPip') > 1.4 && angle('Right:indexPip') < .5);
    assert(await page.locator('#palm').isVisible());
    await page.screenshot({path:'out/qa/soma-fist.png'});
    await page.keyboard.press('x');
    await until(latest.time + 1.15);
    assert(latest.pads[0][1] > .1 && latest.pads[1][1] === 0);
    assert.match(await page.textContent('#detailLoad'), /Pinch .* N/);
    await page.screenshot({path:'out/qa/soma-pinch.png'});
    await page.keyboard.press('x');
    await until(latest.time + 1.15);
    assert(latest.pads[0][1] === 0 && angle('Left:indexPip') > 1.4);
    await page.keyboard.press('h');
    await page.keyboard.press('o');
    await page.keyboard.press('2');
    await until(latest.time + .85);
    assert(angle('Right:indexPip') > 1.4 && angle('Right:middlePip') < .15);
    assert(angle('Left:middlePip') > 1.4);
    assert.equal(await page.inputValue('#axis'), 'Right:indexMcp');
    await page.selectOption('#layer','bones');
    await page.waitForFunction(() => document.querySelector('#handLabel').textContent === 'Right hand');
    await until(latest.time + .1);
    await page.screenshot({path:'out/qa/soma-index.png'});
    await page.selectOption('#axis','LeftShin_x');
    await page.selectOption('#layer','skin');
    await page.keyboard.press('v');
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
    assert(latest.torque.every(value => !value));
    assert(await page.locator('#grip').isDisabled());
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
    console.log('Live WASD, fit, bilateral fingers, hand view, push, release, pause, restart and motion switch passed');
  } else await once(page, 'close');
} finally {
  // Stop the render loop before closing its command pipe.
  try { await browser?.close(); }
  finally { worker.stdin.end(); }
}
