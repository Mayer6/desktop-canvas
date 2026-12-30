import { build } from 'esbuild';

await build({
  entryPoints: ['server/index.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22.13',
  outfile: 'dist/server.mjs',
  legalComments: 'eof',
  logLevel: 'info',
});
