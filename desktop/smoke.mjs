// Requires a graphical session and a completed npm run build. Only ephemeral
// profiles are used. No wallpaper, global shortcut or desktop setting changes.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';
import { startServer } from '../dist/server.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const temporary = await mkdtemp(join(tmpdir(), 'desktop-canvas-check-'));
const errors = [];
let instance;
let server;

async function launch(args, settings = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('CANVAS_')) delete env[key];
  const app = await electron.launch({
    args: [root, ...args],
    env: { ...env, CANVAS_DESKTOP_DATA_DIR: join(temporary, 'profile'), ...settings },
    timeout: 30000,
  });
  instance = app;
  app.on('window', (page) => {
    page.setDefaultTimeout(12000);
    page.on('pageerror', (error) => errors.push(error.message));
  });
  const page = await app.firstWindow();
  await page.waitForLoadState();
  return page;
}

async function closeApp() {
  if (!instance) return;
  try {
    await instance.close();
  } finally {
    instance = undefined;
  }
}

async function displayState(page) {
  await page.locator('.stage-label').waitFor({ state: 'attached' });
  return page.locator('.stage-label').textContent();
}

try {
  const editor = await launch([]);
  await editor.getByRole('button', { name: '新建画布', exact: true }).waitFor();
  const address = new URL(editor.url());
  assert.equal(address.hostname, '127.0.0.1');
  assert.equal(await editor.evaluate(() => window.desktopCanvas.mode), 'editor');
  assert.equal(await editor.evaluate(() => typeof globalThis.require), 'undefined');
  assert.equal((await fetch(new URL('/api/canvases', address))).status, 401);
  const presets = await editor.evaluate(
    async () => (await (await fetch('/api/presets')).json()).presets,
  );
  assert(presets.length >= 8);
  const ring = presets.find((item) => item.id === 'scifi-ring');
  assert(ring);
  await editor.getByRole('button', { name: ring.name, exact: true }).click();

  // Keep the native save code real and replace just the interactive file picker.
  const destination = join(temporary, 'scene.json');
  await instance.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, destination);
  await editor.getByRole('button', { name: '导出 JSON', exact: true }).click();
  const deadline = Date.now() + 8000;
  let exported;
  while (Date.now() < deadline) {
    try {
      exported = await readFile(destination, 'utf8');
      break;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await wait(50);
    }
  }
  assert(exported, 'The editor did not write the selected JSON file');
  assert.deepEqual(JSON.parse(exported), ring.scene);

  // Static HTML remains isolated, without exposing the privileged preload.
  await editor.evaluate(() => {
    const frame = document.createElement('iframe');
    frame.id = 'desktop-bridge-check';
    frame.setAttribute('sandbox', '');
    frame.srcdoc = '<p>离线内容</p>';
    document.body.append(frame);
  });
  const frame = editor.frameLocator('#desktop-bridge-check');
  assert.equal(await frame.locator('p').textContent(), '离线内容');
  assert.equal(await frame.locator('p').evaluate(() => typeof window.desktopCanvas), 'undefined');
  await editor.locator('#desktop-bridge-check').evaluate((node) => node.remove());

  await editor.getByRole('button', { name: '发布到播放端', exact: true }).click();
  await editor.getByRole('button', { name: '确认发布', exact: true }).click();
  await editor.waitForFunction(async () =>
    Boolean((await (await fetch('/api/display')).json()).canvas),
  );
  const opened = instance.waitForEvent('window', { timeout: 12000 });
  await editor.evaluate(() => window.desktopCanvas.openDisplay('window'));
  const player = await opened;
  assert.equal(await displayState(player), ring.name);
  assert.equal(await player.evaluate(() => window.desktopCanvas.mode), 'window');
  assert.equal(
    await player.evaluate(async () => {
      try {
        return (await fetch('/api/canvases')).ok;
      } catch {
        return false;
      }
    }),
    false,
  );
  await player.waitForFunction(
    () =>
      document.querySelectorAll('.cdw-tile').length > 0 &&
      Array.from(document.querySelectorAll('.cdw-gauge b')).some((el) =>
        el.textContent.includes('%'),
      ),
  );
  const closed = player.waitForEvent('close', { timeout: 5000 });
  await editor.evaluate(() => window.desktopCanvas.closeDisplay());
  await closed;
  await closeApp();
  console.log(
    'Editor, export, static HTML, publication, native metrics and viewer isolation passed.',
  );

  const restored = await launch(['--display']);
  assert.equal(await displayState(restored), ring.name);
  await closeApp();
  console.log('Opening a saved publication with --display passed.');

  const adminToken = randomBytes(32).toString('base64url');
  const viewerToken = randomBytes(32).toString('base64url');
  server = await startServer({
    host: '127.0.0.1',
    port: 0,
    dataDir: join(temporary, 'remote'),
    adminToken,
    viewerToken,
  });
  const post = async (path, data) => {
    const response = await fetch(server.url + '/api/' + path, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + adminToken, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    assert(response.ok);
    return response.json();
  };
  const published = await post('canvases', { name: '独立播放服务', scene: ring.scene });
  await post('display', { id: published.id, revision: published.revision });
  const remote = await launch(['--display'], {
    CANVAS_REMOTE_URL: server.url,
    CANVAS_REMOTE_VIEWER_TOKEN: viewerToken,
  });
  assert.equal(await displayState(remote), published.name);
  assert.equal(await remote.evaluate(() => window.desktopCanvas.remote), true);
  assert.notEqual(new URL(remote.url()).origin, server.url);
  assert(!remote.url().includes(viewerToken));
  await closeApp();
  assert.deepEqual(errors, []);
  console.log('Remote read-only playback using the local application passed.');
} finally {
  await closeApp();
  await server?.close();
  await rm(temporary, { recursive: true, force: true });
}
