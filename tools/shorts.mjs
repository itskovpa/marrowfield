import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { shaftIds } from '../src/anatomy/arm.mjs';
import { importMap } from './modules.mjs';
import { reachTiming } from './reach-timing.mjs';
import { walkCycle } from './walk-cycle.mjs';
import { floorClips } from './floor-clips.mjs';

const [story, ...options] = process.argv.slice(2);
const preview = options.includes('--preview');
const still = ['skin', 'tissue', 'landmarks', 'muscles'].includes(story) && options.includes('--still');
const path = options.find(option => option !== '--preview');
const source = story === 'snapshot' && options[1] ? pathToFileURL(resolve(options[1]) + '/') : new URL('../', import.meta.url);
const active = ['tissue', 'anchors', 'calibration', 'kick', 'target', 'handoff', 'export', 'landmarks'].includes(story);
const example = story === 'landmarks' ? 'landmarks' : active || story === 'muscles' ? 'muscle' : 'lift';
const recipe = JSON.parse(await readFile(new URL(`examples/${example}.json`, source), 'utf8'));
const names = { arm: '01-arm', elbow: '02-elbow', body: '03-body', passive: '04-passive', skin: '05-skin', tissue: '06-tissue',
  anchors: '07-anchors', calibration: '08-calibration', kick: '09-kick', target: '10-target', handoff: '11-handoff', export: '12-export',
  gap: '13-gap', landmarks: '14-landmarks', mocap: '15-mocap', collection: '16-collection', transition: '17-transition',
  posture: '18-posture', hands: '19-hands', fist: '20-fist', wrap: '21-wrap', muscles: '22-muscles', balance: '23-balance',
  walking: '24-walking', gait: '25-gait', contact: '26-contact', recovery: '27-recovery',
  jumps: '28-jumps', flips: '29-flips', running: '30-running', traction: '31-traction', ice: '32-ice',
  feedback: '33-feedback', hierarchy: '34-hierarchy', stance: '35-muscle-balance', stride: '36-muscle-gait',
  navigation: '37-navigation', replanning: '38-replanning', impact: '39-impact', pass: '40-pass',
  exchange: '41-exchange', junction: '42-junction', detour: '43-detour', reference: '44-reference',
  heel: '45-heel', landing: '46-landing', soma: '47-soma' };
if (story === 'kick' || story === 'target') recipe.workbench.take = story;
if (story === 'handoff' || story === 'export') recipe.workbench.take = 'target';
const fps = 30, seconds = 12;

if (story === 'snapshot' && path) {
  const { readSession } = await import(new URL('examples/arm.mjs', source));
  const { arm } = readSession(recipe);
  arm.parts = arm.parts.filter(part => shaftIds.includes(part.id));
  const data = JSON.stringify(arm, (_, value) => ArrayBuffer.isView(value) ? Array.from(value) : value);
  await writeFile(path, data, { flag: 'wx' });
  console.log(`Saved the current elbow to ${path}`);
} else if (Object.hasOwn(names, story) && (story !== 'elbow' || path)) {
  await mkdir('out/clips', { recursive: true });
  const output = `out/clips/${names[story]}`;
  if (!preview && !still && existsSync(`${output}.mp4`)) throw new Error(`Archive ${output}.mp4 before rendering again`);
  let before = story === 'elbow' ? JSON.parse(await readFile(path, 'utf8')) : null;
  if (story === 'soma') before = JSON.parse(await readFile('out/soma.json', 'utf8'));
  if (story === 'feedback') execFileSync(process.execPath, ['tools/momentum.mjs'], { stdio: 'inherit' });
  if (story === 'hierarchy') execFileSync(process.execPath, ['tools/hierarchy.mjs'], { stdio: 'inherit' });
  if (story === 'stance') execFileSync(process.execPath, ['tools/muscle-balance.mjs'], { stdio: 'inherit' });
  if (story === 'stride') execFileSync(process.execPath, ['tools/muscle-gait.mjs'], { stdio: 'inherit' });
  if (story === 'landing' && !preview) execFileSync(process.execPath, ['tools/landing.mjs'], { stdio: 'inherit' });
  if (story === 'navigation') execFileSync(process.execPath, ['tools/navigation.mjs'], { stdio: 'inherit' });
  if (story === 'reference' || story === 'heel') {
    recipe.cycle = await walkCycle(recipe.body);
    if (!preview) execFileSync(process.execPath, ['tools/stride-reference.mjs'], { stdio: 'inherit' });
  }
  if (story === 'pass') execFileSync(process.execPath, ['tools/passing.mjs'], { stdio: 'inherit' });
  if (story === 'exchange') execFileSync(process.execPath, ['tools/exchange.mjs'], { stdio: 'inherit' });
  if (story === 'junction') execFileSync(process.execPath, ['tools/shared-replay.mjs'], { stdio: 'inherit' });
  if (story === 'detour') execFileSync(process.execPath, ['tools/detour-guard.mjs'], { stdio: 'inherit' });
  if (story === 'impact') {
    execFileSync(process.execPath, ['tools/sphere-contact.mjs'], { stdio: 'inherit' });
    execFileSync(process.execPath, ['tools/prop-contact.mjs'], { stdio: 'inherit' });
  }
  if (story === 'replanning') {
    execFileSync(process.execPath, ['tools/replanning.mjs'], { stdio: 'inherit' });
    before = JSON.parse(await readFile('out/qa/redirect-dd00602.json', 'utf8'));
    if (before.status !== 'blocked' || !before.revision.startsWith('dd00602') || before.frames.length !== 235) {
      throw new Error('Rebuild the comparison with node tools/gate-baseline.mjs');
    }
  }
  if (['running', 'traction', 'ice'].includes(story)) {
    execFileSync(process.execPath, ['tools/running.mjs'], { stdio: 'inherit' });
  }
  if (story === 'jumps' || story === 'flips') {
    execFileSync(process.execPath, ['tools/acrobatics.mjs'], { stdio: 'inherit' });
  }
  if (story === 'recovery') {
    execFileSync(process.execPath, ['tools/recovery.mjs'], { stdio: 'inherit' });
    recipe.clips = await floorClips(recipe.body);
    if (!recipe.clips.front) throw new Error('Cache face-down recovery with node tools/recovery.mjs --download first');
    recipe.cycle = await walkCycle(recipe.body);
  }
  if (story === 'walking' || story === 'gait' || story === 'contact') {
    execFileSync(process.execPath, ['tools/walking.mjs'], { stdio: 'inherit' });
    recipe.cycle = await walkCycle(recipe.body);
  }
  if (story === 'gait' || story === 'contact') {
    if (!recipe.cycle) throw new Error('Cache the CMU walk with node tools/gait.mjs --download first');
    before = JSON.parse(await readFile(path ?? (story === 'contact' ? 'out/qa/gait-beb02fd.json' : 'out/qa/gait-a94f5b7.json'), 'utf8'));
    if (before.length !== 90 || !before[0].frames?.pelvis) throw new Error('Expected the previous 90 walking poses');
  }
  if (story === 'balance') {
    execFileSync(process.execPath, ['tools/balance.mjs'], { stdio: 'inherit' });
    recipe.timing = await reachTiming(recipe.body);
  }
  if (story === 'muscles') execFileSync(process.execPath, ['tools/musculature.mjs'], { stdio: 'inherit' });
  if (story === 'wrap') {
    execFileSync(process.execPath, ['tools/character.mjs', '--sweep'], { stdio: 'inherit' });
    before = await readFile(path ?? 'out/qa/hand-799614b.glb', 'base64');
  }
  if (story === 'hands' || story === 'fist') {
    execFileSync(process.execPath, ['tools/hands.mjs'], { stdio: 'inherit' });
    before = story === 'fist' ? await readFile(path ?? 'out/qa/hand-799614b.glb', 'base64') :
      [await readFile(path ?? 'out/qa/reach-dbb4f6c.glb', 'base64'), await readFile('out/mocap/reach.glb', 'base64')];
  }
  if (story === 'transition' || story === 'posture') {
    const previous = story === 'posture' && await readFile(path ?? 'out/qa/transition-7ef061a.glb', 'base64');
    execFileSync(process.execPath, ['tools/transition.mjs'], { stdio: 'inherit' });
    const baseline = await readFile('out/mocap/transition.glb', 'base64');
    before = previous ? [previous, baseline] : [baseline, await readFile('out/mocap/reaction.glb', 'base64')];
  }
  if (story === 'collection') {
    const { collection } = await import('./captures.mjs');
    before = [];
    for (const name of ['crouch', 'jump', 'soccer', 'balance', 'crawl', 'cartwheel']) {
      const [, id] = collection.find(([key]) => key === name);
      const bytes = await readFile(`out/mocap/${name}.glb`);
      before.push({ id, bytes: bytes.toString('base64') });
    }
  }
  if (story === 'mocap') {
    const { takes, capture } = await import('./captures.mjs');
    before = [];
    for (const [name, id, last] of takes) {
      const { bones, pose, headPitchRad, action } = await capture(id);
      const samples = Array.from({ length: Math.floor(last / 4) + 1 }, (_, index) => pose(index * 4));
      before.push({ name, id, bones: [...bones], samples, headPitchRad, action });
    }
    before = JSON.parse(JSON.stringify(before, (_, value) => ArrayBuffer.isView(value) ? Array.from(value) : value));
  }
  if (story === 'landmarks') {
    before = JSON.parse(await readFile(new URL('examples/muscle.json', source), 'utf8'));
    execFileSync(process.execPath, ['tools/humerus.mjs'], { stdio: 'inherit' });
  }
  if (story === 'export') {
    execFileSync(process.execPath, ['tools/animate.mjs', '--target', '--check'], { stdio: 'inherit' });
    before = (await readFile('out/animated-target.glb')).toString('base64');
  }
  if (story === 'passive') execFileSync(process.execPath, ['tools/passive.mjs'], { stdio: 'inherit' });
  if (active) {
    const checks = story === 'landmarks' ? ['--landmarks', '--sweep'] : story === 'calibration' ? ['--sweep'] : [];
    execFileSync(process.execPath, ['tools/tissue.mjs', ...checks], { stdio: 'inherit' });
  }
  if (story === 'anchors') execFileSync(process.execPath, ['tools/enclosure.mjs', '--sweep', '--panels'], { stdio: 'inherit' });
  if (story === 'kick') execFileSync(process.execPath, ['tools/legs.mjs'], { stdio: 'inherit' });
  if (story === 'target') execFileSync(process.execPath, ['tools/target.mjs'], { stdio: 'inherit' });
  if (story === 'handoff') execFileSync(process.execPath, ['tools/authority.mjs'], { stdio: 'inherit' });
  if (story === 'gap') execFileSync(process.execPath, ['tools/proximity.mjs'], { stdio: 'inherit' });
  if (story === 'elbow') {
    if (!Array.isArray(before?.parts)) throw new Error('Expected an elbow snapshot');
    execFileSync(process.execPath, ['tools/clearance.mjs', '--sweep'], { stdio: 'inherit' });
  }
  const { chromium } = createRequire(import.meta.url)('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true });
  try {
    const page = await browser.newPage({ offline: true });
    const map = await importMap('tools/shorts/stories.mjs');
    await page.setContent(`<script type="importmap">${JSON.stringify(map)}</script>`);
    await page.evaluate(async inputs => {
      const { createStory } = await import('tools/shorts/stories.mjs');
      window.drawFrame = createStory(inputs);
    }, { recipe, before, story, still });
    if (still) {
      const render = await page.evaluate(() => window.drawFrame().toDataURL());
      const sheet = `out/${{ landmarks: 'landmarks', tissue: 'layers', muscles: 'muscles', skin: 'character' }[story]}.png`;
      await writeFile(sheet, Buffer.from(render.split(',')[1], 'base64'));
      console.log(sheet);
    } else if (preview) {
      const proof = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 4 * 270;
        canvas.height = 3 * 480;
        const context = canvas.getContext('2d');
        context.imageSmoothingQuality = 'high';
        for (let second = 0; second < 12; second++) {
          context.drawImage(window.drawFrame(second + 0.5), second % 4 * 270, Math.floor(second / 4) * 480, 270, 480);
        }
        return canvas.toDataURL();
      });
      await writeFile(`${output}.png`, Buffer.from(proof.split(',')[1], 'base64'));
      console.log(`${output}.png`);
    } else {
      await encode(page, `${output}.mp4`);
    }
  } finally {
    await browser.close();
  }
} else {
  const stories = Object.keys(names).filter(name => name !== 'elbow').join('|');
  throw new Error(`Usage: node tools/shorts.mjs snapshot <new.json> [trusted-checkout] | elbow <before.json> [--preview] | ${stories} [--preview] | skin|tissue|landmarks|muscles --still`);
}

function audio() {
  const rate = 48000;
  const samples = new Float32Array(rate * seconds);
  const cues = story === 'handoff' ? [[0, 220], [1.5, 330], [2.4, 440], [3.2, 494], [4.6, 147], [4.78, 196],
    [5.4, 294], [6.8, 330], [7.6, 370], [8.4, 440], [9.07, 494], [9.24, 554], [10.5, 660]] :
    story === 'target' ? [[0, 330], [1.5, 147], [1.75, 440], [3.7, 294], [4.1, 220], [6, 330],
    [7.5, 147], [7.75, 440], [8, 494], [8.22, 554], [9.95, 440], [10.14, 554], [10.32, 660]] :
    story === 'passive' ? [[0, 440], [0.68, 330], [1.07, 294], [1.91, 370], [3, 440], [4, 370],
    [5, 330], [6.3, 294], [7.3, 370], [8.6, 440], [9, 220], [9.18, 330], [9.36, 440], [10.8, 554]] :
    (active || story === 'body' || story === 'skin') ? [[0, 220], [0.65, 330], [1.25, 440], [1.85, 554], [2.35, 660], [3, 294],
    [3.55, 370], [4.1, 440], [4.65, 554], [6, 247], [7, 370], [8, 494], [9, 330], [9.6, 440], [10.2, 554], [10.8, 660]] :
    story === 'arm' ? [[0, 220], [2, 294], [2.4, 370], [2.8, 440], [5, 330], [5.45, 440],
    [5.9, 554], [6.15, 660], [6.4, 880], [8, 294], [10, 440]] : [[0, 220], [1.5, 165], [3, 165],
    [3.18, 147], [5, 220], [6, 330], [7, 440], [9, 330], [9.18, 440], [9.36, 660]];
  for (const [start, frequency] of cues) {
    for (let index = 0; index < rate; index++) {
      const time = index / rate;
      const phase = 2 * Math.PI * frequency * time;
      samples[Math.round(start * rate) + index] += Math.min(1, time * 300) *
        (0.25 * Math.sin(phase) * Math.exp(-8 * time) + 0.13 * Math.sin(phase * 2.98) * Math.exp(-40 * time));
    }
  }
  return Buffer.from(samples.buffer);
}

async function encode(page, output) {
  const encoder = spawn(process.env.FFMPEG ?? 'ffmpeg', ['-n', '-loglevel', 'error', '-f', 'image2pipe',
    '-framerate', String(fps), '-vcodec', 'png', '-i', 'pipe:0', '-f', 'f32le', '-ar', '48000', '-ac', '1',
    '-i', 'pipe:3', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    '-c:a', 'aac', '-b:a', '128k', output], { stdio: ['pipe', 'ignore', 'inherit', 'pipe'], windowsHide: true });
  async function* frames() {
    for (let index = 0; index < seconds * fps; index++) {
      const data = await page.evaluate(time => window.drawFrame(time).toDataURL(), index / fps);
      yield Buffer.from(data.split(',')[1], 'base64');
    }
  }
  const [[code]] = await Promise.all([once(encoder, 'close'), pipeline(frames(), encoder.stdin),
    pipeline([audio()], encoder.stdio[3])]);
  if (code !== 0) throw new Error(`FFmpeg failed: ${code}`);
  console.log(`${output}: ${seconds * fps} frames`);
}
