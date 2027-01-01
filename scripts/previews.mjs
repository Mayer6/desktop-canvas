// Rebuild the gallery from the actual renderer, without starting the API or
// reading a user's canvas library. All inputs are local, checked-in scene files.
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const presets = join(root, 'presets');
const output = join(root, 'client/public/previews');
const index = JSON.parse(await readFile(join(presets, 'index.json'), 'utf8'));
const scenes = await Promise.all(
  index.map(async ({ id, file }) => {
    if (!/^[a-z0-9-]+$/.test(id) || file !== 'scenes/' + id + '.json')
      throw new Error('Invalid preset: ' + id);
    return { id, scene: JSON.parse(await readFile(join(presets, file), 'utf8')) };
  }),
);

const bundle = await build({
  absWorkingDir: root,
  stdin: {
    contents: `
      import { createRoot } from 'react-dom/client';
      import { SceneRenderer } from './client/src/canvas/SceneRenderer';
      import { validateScene } from './client/src/canvas/sceneModel';
      window.preview = (scene) => createRoot(document.getElementById('scene'))
        .render(<SceneRenderer scene={validateScene(scene)} />);
    `,
    resolveDir: root,
    loader: 'tsx',
  },
  loader: { '.css': 'empty' },
  jsx: 'automatic',
  platform: 'browser',
  bundle: true,
  format: 'iife',
  write: false,
  define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
});

async function launch() {
  const options = { headless: true };
  if (process.env.CHROME_PATH)
    return chromium.launch({ ...options, executablePath: process.env.CHROME_PATH });
  try {
    return await chromium.launch(options);
  } catch {
    return chromium.launch({ ...options, channel: 'chrome' });
  }
}

await mkdir(output, { recursive: true });
const browser = await launch();
try {
  for (const { id, scene } of scenes) {
    const page = await browser.newPage({
      viewport: { width: 960, height: 540 },
      deviceScaleFactor: 1,
      timezoneId: 'Asia/Shanghai',
      locale: 'zh-CN',
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error));
    page.on('request', (req) => {
      if (/^https?:/.test(req.url())) errors.push(new Error('Unexpected network request'));
    });
    await page.route(/^https?:/, (route) => route.abort());
    const evening = id === 'hud-warp' || id === 'hud-bridge' || id === 'scifi-aurora';
    const date = new Date('2026-05-08T' + (evening ? '20:16:24' : '10:08:24') + '+08:00');
    await page.clock.install({ time: date });
    await page.clock.pauseAt(new Date(date.getTime() + 1000));
    await page.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
      <style>*{box-sizing:border-box}body{margin:0;background:#061120;font:14px system-ui,sans-serif}
      #scene{width:100vw;height:100vh;overflow:hidden}button{font:inherit}</style><div id="scene"></div></html>`);
    await page.evaluate(() => {
      let seed = 0x62fd1093;
      Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    });
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    await page.evaluate((data) => {
      window.preview(data);
    }, scene);
    await page.locator('.canvas-scene').waitFor({ state: 'attached', timeout: 8000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.images, (image) => image.decode()));
      for (const animation of document.getAnimations()) {
        if (Number.isFinite(animation.effect?.getComputedTiming().endTime)) animation.finish();
      }
    });
    await page.clock.runFor(1720);
    await page.evaluate(() => {
      const pixels = document.querySelector('[data-kind="backdrop"] canvas');
      if (pixels && !pixels.getContext('2d')?.getImageData(0, 0, 1, 1).data[3])
        throw new Error('Backdrop was not rendered');
    });
    if (errors.length) throw errors[0];
    const session = await page.context().newCDPSession(page);
    const { data } = await session.send('Page.captureScreenshot', {
      format: 'webp',
      quality: 94,
      fromSurface: true,
    });
    const bytes = Buffer.from(data, 'base64');
    if (bytes.toString('ascii', 8, 12) !== 'WEBP') throw new Error('Expected a WebP screenshot');
    await writeFile(join(output, id + '.webp'), bytes);
    console.log(id, bytes.length, 'bytes');
    await page.close();
  }
} finally {
  await browser.close();
}
