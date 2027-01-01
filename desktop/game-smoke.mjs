// Temporary, synthetic offline site; no third-party game or personal files.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';

const temp = await mkdtemp(join(tmpdir(), 'offline-game-'));
const root = fileURLToPath(new URL('../', import.meta.url));
const executablePath = process.env.CANVAS_PACKAGED_EXECUTABLE;
let app;
try {
  const game = join(temp, 'sample');
  await mkdir(game);
  await writeFile(
    join(game, 'index.html'),
    '<title>Offline sample</title><link rel="stylesheet" href="sample.css"><a href="studio.html">Next</a><script src="app.js?v=2"></script>',
  );
  await writeFile(join(game, 'sample.css'), 'a{color: rgb(1, 2, 3)}');
  await writeFile(
    join(game, 'app.js'),
    `localStorage.setItem('sample','saved');indexedDB.open('sample',1).onsuccess=()=>{document.body.dataset.storage='ready'};const worker=new Worker('compute.js?v=2');worker.onmessage=({data})=>{document.body.dataset.worker=data;worker.terminate()};`,
  );
  await writeFile(join(game, 'compute.js'), "importScripts('common.js');self.postMessage(result)");
  await writeFile(join(game, 'common.js'), "self.result='done'");
  await writeFile(join(game, 'studio.html'), '<h1>Next page</h1>');
  app = await electron.launch({
    executablePath,
    args: executablePath ? [] : [root, '--standalone'],
    env: { ...process.env, CANVAS_DESKTOP_DATA_DIR: join(temp, 'profile') },
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  await page.waitForLoadState();

  page.on('pageerror', (e) => console.error(e.message));
  page.on('requestfailed', (r) => console.error(r.url(), r.failure()?.errorText));
  await app.evaluate(({ dialog }, directory) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [directory] });
  }, game);
  const info = await page.evaluate(() => window.desktopCanvas.pickGame());
  assert.equal(info.name, 'Offline sample');
  assert.deepEqual(await page.evaluate(() => window.desktopCanvas.listGames()), [info]);
  await page.evaluate(({ id }) => {
    const frame = document.createElement('iframe');
    frame.id = 'sample';
    frame.style.cssText =
      'position:fixed;inset:140px auto auto 140px;width:440px;height:250px;z-index:10000;background:white';
    frame.sandbox = 'allow-scripts allow-same-origin allow-pointer-lock';
    frame.src = 'canvas-game://' + id + '/index.html';
    document.body.prepend(frame);
  }, info);
  const frame = page.frameLocator('#sample');
  await frame.locator('body[data-worker=done][data-storage=ready]').waitFor();
  assert.equal(await frame.locator('a').evaluate((a) => getComputedStyle(a).color), 'rgb(1, 2, 3)');
  assert.equal(
    await frame.locator('body').evaluate(() => typeof window.desktopCanvas),
    'undefined',
  );
  await frame.getByText('Next').click();

  await frame.locator('h1').waitFor({ state: 'attached' });
  assert.equal(await frame.locator('body').evaluate(() => localStorage.getItem('sample')), 'saved');
  assert.equal(await page.evaluate(() => localStorage.getItem('sample')), null);
  await page.evaluate(({ id }) => window.desktopCanvas.forgetGame(id), info);
  assert.deepEqual(await page.evaluate(() => window.desktopCanvas.listGames()), []);
  console.log(
    'Game folder, CSS, script, Worker, storage isolation, navigation and removal passed.',
  );
} finally {
  await app?.close();
  await rm(temp, { force: true, recursive: true });
}
