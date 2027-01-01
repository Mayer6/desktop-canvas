// Real Electron, local storage and two launches, using only an ephemeral profile.
// Set CANVAS_PACKAGED_EXECUTABLE to exercise a packaged standalone binary.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';
import { standaloneOrigin } from './host.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const executablePath = process.env.CANVAS_PACKAGED_EXECUTABLE;
const temporary = await mkdtemp(join(tmpdir(), 'desktop-canvas-standalone-'));
const profile = join(temporary, 'profile');
const errors = [];
let instance;
async function launch(...args) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('CANVAS_')) delete env[key];
  instance = await electron.launch({
    executablePath,
    args: executablePath ? args : [root, '--standalone', ...args],
    env: {
      ...env,
      CANVAS_DESKTOP_DATA_DIR: profile,
      // Invalid server settings must have no effect in the offline product.
      CANVAS_REMOTE_URL: 'http://example.invalid/',
    },
    timeout: 30000,
  });
  instance.on('window', (page) => {
    page.setDefaultTimeout(12000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push('Unexpected network request');
    });
    page.on('console', (m) => {
      if (m.type() === 'error') console.error(m.text().slice(0, 180));
    });
  });
  const page = await instance.firstWindow({ timeout: 15000 });
  await page.waitForLoadState();
  page.setDefaultTimeout(12000);
  assert.equal(new URL(page.url()).protocol, 'canvas-app:');
  assert.equal(await page.evaluate(() => location.origin), standaloneOrigin);
  assert.equal(await page.evaluate(() => window.desktopCanvas.standalone), true);
  assert.equal(await page.evaluate(() => window.desktopCanvas.remote), false);
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
  return page;
}
try {
  const editor = await launch();
  await editor.getByRole('button', { name: '星环', exact: true }).click();
  assert.equal(await editor.locator('.tile').count(), 8);
  const file = join(temporary, 'ring.json');
  await instance.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, file);
  await editor.getByRole('button', { name: '导出 JSON', exact: true }).click();
  for (let i = 0; i < 160; i++) {
    if ((await readdir(temporary)).includes('ring.json')) break;
    await wait(50);
  }
  assert.deepEqual(
    JSON.parse(await readFile(file, 'utf8')),
    JSON.parse(await readFile(join(root, 'presets/scenes/scifi-ring.json'), 'utf8')),
  );
  await editor.getByRole('button', { name: '在本机播放', exact: true }).click();
  const opening = instance.waitForEvent('window', { timeout: 15000 });
  await editor.getByRole('button', { name: '确认播放', exact: true }).click();
  const player = await opening;
  const label = player.locator('.stage-label');
  await label.waitFor({ state: 'attached' });
  assert.equal(await label.textContent(), '星环');
  assert.equal(await player.evaluate(() => location.origin), standaloneOrigin);
  assert.equal(await player.evaluate(() => window.desktopCanvas.mode), 'window');
  await player.waitForFunction(
    () =>
      document.querySelectorAll('.cdw-tile').length > 0 &&
      Array.from(document.querySelectorAll('.cdw-gauge b')).some((el) =>
        el.textContent.includes('%'),
      ),
  );
  assert((await player.evaluate(() => indexedDB.databases())).length > 0);
  await instance.close();
  instance = undefined;
  const restored = await launch('--display');
  await restored.locator('.stage-label').waitFor({ state: 'attached' });
  assert.equal(await restored.locator('.stage-label').textContent(), '星环');
  assert.equal(await restored.evaluate(() => window.desktopCanvas.mode), 'window');
  assert(!(await readdir(profile)).includes('canvases'));
  assert.deepEqual(errors, []);
  console.log(
    'Standalone origin, export, local playback, live metrics and restart persistence passed.',
  );
} finally {
  await instance?.close();
  await rm(temporary, { recursive: true, force: true });
}
