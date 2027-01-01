// Copy an explicit distribution file set into a clean directory. Local
// databases, profiles, tests, dependency trees and credentials stay outside.
import { packager } from '@electron/packager';
import { cp, mkdtemp, readFile, writeFile, mkdir, rm, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import './notices.mjs';
import { execPath } from 'node:process';
execFileSync(execPath, ['scripts/presets.mjs', '--check'], { stdio: 'inherit' });

const [platform = process.platform, arch = process.arch] = process.argv
  .slice(2)
  .filter((arg) => arg !== '--standalone');
const desktop = platform !== 'server';
const standalone = desktop && process.argv.includes('--standalone');
if (!['darwin', 'linux', 'win32', 'server'].includes(platform) || !['arm64', 'x64'].includes(arch))
  throw new Error('Unsupported build target');
const manifest = JSON.parse(await readFile('package.json', 'utf8'));
const output = resolve(process.env.CANVAS_OUT || 'out');
await mkdir(output, { recursive: true });
const dir = await mkdtemp(join(tmpdir(), 'desktop-canvas-'));
const name = standalone ? 'Desktop Canvas Standalone' : 'Desktop Canvas';
const version = manifest.version;
async function include(src, dest = src) {
  await mkdir(join(dir, dest, '..'), { recursive: true });
  await copyFile(src, join(dir, dest));
}
try {
  if (standalone) {
    await include('dist/standalone/index.html');
    await include('dist/validator.mjs');
    await include('desktop/games.mjs');
  } else {
    await include('dist/server.mjs');
    await cp('dist/client', join(dir, 'dist/client'), {
      recursive: true,
      filter: (p) => !/[\\/]\./.test(p),
    });
    await include('presets/index.json');
    const presets = JSON.parse(await readFile('presets/index.json', 'utf8'));
    for (const p of presets) await include('presets/' + p.file);
  }
  await include('LICENSE');
  await include('THIRD-PARTY-NOTICES.txt');
  if (!desktop) {
    await writeFile(
      join(dir, 'package.json'),
      JSON.stringify(
        {
          name: 'desktop-canvas-server',
          private: true,
          license: manifest.license,
          version,
          engines: manifest.engines,
          scripts: { start: 'node dist/server.mjs' },
        },
        null,
        2,
      ) + '\n',
    );
    await include('server/README.md', 'README.md');
    const path = join(output, 'desktop-canvas-server-' + version);
    await cp(dir, path, { recursive: true, force: false, errorOnExist: true });
    console.log(path);
  } else {
    for (const f of ['host.mjs', 'main.mjs', 'preload.cjs', 'icons/canvas.png'])
      await include('desktop/' + f);
    await writeFile(
      join(dir, 'package.json'),
      JSON.stringify(
        {
          name: standalone ? 'desktop-canvas-standalone' : manifest.name,
          productName: name,
          type: 'module',
          private: true,
          license: manifest.license,
          version,
          main: manifest.main,
          description: manifest.description,
          author: manifest.author,
        },
        null,
        2,
      ) + '\n',
    );
    const [path] = await packager({
      dir,
      out: output,
      platform,
      arch,
      name,
      appBundleId: standalone
        ? 'io.github.mayer6.desktopcanvas.standalone'
        : 'io.github.mayer6.desktopcanvas',
      appVersion: version,
      electronVersion: manifest.devDependencies.electron,
      icon: resolve('desktop/icons/canvas'),
      asar: true,
      prune: false,
      overwrite: false,
      executableName:
        platform === 'linux' ? (standalone ? 'desktop-canvas-standalone' : 'desktop-canvas') : name,
      ...(platform === 'darwin' ? { appCategoryType: 'public.app-category.productivity' } : {}),
    });
    if (!path) throw new Error('输出目录已存在，请使用新的 CANVAS_OUT 目录。');
    if (platform === 'darwin' && process.platform === 'darwin') {
      const app = join(path, name + '.app');
      execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
      execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
    }
    await copyFile('LICENSE', join(path, 'LICENSE-Desktop-Canvas.txt'));
    await copyFile('desktop/README.md', join(path, 'README.md'));
    await copyFile('THIRD-PARTY-NOTICES.txt', join(path, 'THIRD-PARTY-NOTICES.txt'));
    console.log(path);
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}
