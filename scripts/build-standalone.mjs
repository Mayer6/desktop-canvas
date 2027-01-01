import { createHash } from 'node:crypto';
import { build as viteBuild } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { build } from 'esbuild';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import './notices.mjs';

const image = async (file, mime) =>
  'data:image/' + mime + ';base64,' + (await readFile(file)).toString('base64');
const icon = await image('client/public/icon.svg', 'svg+xml');
const previews = {};
for (const file of await readdir('client/public/previews')) {
  if (/^[a-z0-9-]+\.webp$/.test(file))
    previews[file.slice(0, -5)] = await image('client/public/previews/' + file, 'webp');
}
await viteBuild({
  configFile: false,
  root: 'client',
  mode: 'standalone',
  publicDir: false,
  base: './',
  define: { __OFFLINE_PREVIEWS__: JSON.stringify(previews) },
  plugins: [react(), viteSingleFile()],
  build: {
    outDir: '../dist/standalone',
    emptyOutDir: true,
    target: 'es2022',
    modulePreload: false,
  },
});
const path = 'dist/standalone/index.html';
const source = (await readFile(path, 'utf8')).replaceAll('/icon.svg', icon).replace(/\r\n?/g, '\n');
const hashes = Array.from(
  source.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi),
  ([, code]) => "'sha256-" + createHash('sha256').update(code).digest('base64') + "'",
);
if (!hashes.length) throw new Error('Missing standalone script');
const csp =
  "default-src 'none'; script-src " +
  hashes.join(' ') +
  "; style-src 'unsafe-inline'; img-src data: blob:; frame-src 'self' about: canvas-game: https: http://127.0.0.1:* http://localhost:*; connect-src 'none'; base-uri 'none'; form-action 'none'";
const license = (
  await Promise.all(['LICENSE', 'THIRD-PARTY-NOTICES.txt'].map((p) => readFile(p, 'utf8')))
)
  .join('\n')
  .replaceAll('-->', '--&gt;');
const html = source.replace(
  '<head>',
  () => '<head><meta http-equiv="Content-Security-Policy" content="' + csp + '">',
);
if (/<script[^>]+\bsrc=|<link[^>]+href="(?!data:)/.test(html))
  throw new Error('Unexpected external asset in standalone file');
await writeFile(path, html + '\n<!--\n' + license + '\n-->\n');
await build({
  stdin: {
    contents: "export {validateScene} from './client/src/canvas/sceneModel';",
    resolveDir: process.cwd(),
  },
  platform: 'node',
  format: 'esm',
  bundle: true,
  target: 'node22.13',
  outfile: 'dist/validator.mjs',
});
