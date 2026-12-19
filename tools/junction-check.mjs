import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

// Optional integration test using the clip renderer's browser. Run after
// tools/workbench.mjs. No checkpoint, local host or network is required.
const { chromium } = createRequire(import.meta.url)('playwright-core');
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true });
try {
  const page = await browser.newPage({ offline: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(new URL('../out/junction.html', import.meta.url).href);
  const key = name => page.keyboard.press(name);
  const read = id => page.locator('#' + id).textContent();
  const wait = label => page.waitForFunction(text =>
    document.getElementById('phase').textContent === text, label, { timeout: 60000 });
  await wait('On course');
  await key('f');
  await wait('All arrived');
  assert.equal(await read('closest'), '1.19 m');
  await key('c');
  assert.equal(await read('phase'), 'East yields');
  const at = await read('time');
  const stage = page.locator('canvas');
  const original = await stage.evaluateHandle(c => c.getContext('2d').getImageData(0, 0, c.width, c.height));
  const difference = () => stage.evaluate((c, prior) => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let total = 0;
    for (let i = 0; i < data.length; i++) total += Math.abs(data[i] - prior.data[i]);
    return total / data.length;
  }, original);
  await key('j');
  assert.notEqual(await read('time'), at);
  await key('n');
  assert.equal(await read('time'), at);
  const drift = await difference();
  console.log('Mean channel difference after rewind', drift);
  // Canvas antialiasing can vary between accelerated and CPU draws.
  assert(drift < .01);
  await key('v');
  assert(await difference() > 1);
  await original.dispose();
  await page.locator('#log button').last().click();
  assert.equal(await read('time'), '5.53 s');
  await key('b');
  assert((await read('compare')).includes('1.19 m'));
  await page.locator('#finish').click();
  await wait('Overlap detected');
  await key('b');
  await key('7');
  await key('f');
  await wait('All arrived');
  for (const [width, height] of [[320, 568], [378, 788], [568, 320], [808, 384], [1160, 780]]) {
    await page.setViewportSize({ width, height });
    await page.locator('#log button').last().scrollIntoViewIfNeeded();
    const box = await page.locator('#stage').boundingBox();
    assert(box.y >= 0 && box.y + box.height <= height && box.height >= 140 && box.width >= 300,
      JSON.stringify({ width, height, box }));
    assert(await page.evaluate(() => [document.documentElement, document.querySelector('aside'),
      document.querySelector('footer')].every(node => node.scrollWidth <= node.clientWidth)));
  }
  await page.selectOption('#hz', '480');
  await key('9');
  await key('f');
  await wait('All arrived');
  assert.equal(await page.locator('#log button').count(), 2);
  assert((await read('log')).includes('left foot'));
  await page.selectOption('#scene', 'overlap');
  await key('f');
  await wait('Overlap detected');
  await page.selectOption('#policy', 'guard');
  assert((await read('compare')).includes('Overlap detected'));
  await key('f');
  await wait('All arrived');
  assert(parseFloat(await read('closest')) > 1.4);
  assert.deepEqual(errors, []);
  console.log('Offline junction, rewinding, camera, blind failure, convoy, viewport and ball exchange passed');
} finally {
  await browser.close();
}
