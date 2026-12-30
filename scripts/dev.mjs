// Keep the development UI and API on one origin. The production server
// serves the built client itself and does not depend on Vite.
import './build-server.mjs';
import { createServer } from 'vite';
import { resolve } from 'node:path';
const { startServer } = await import('../dist/server.mjs');

const api = await startServer({ host: '127.0.0.1', port: 0, dataDir: resolve('.tmp/dev-db') });
const target = new URL(api.url).origin;
let vite;
try {
  vite = await createServer({
    server: {
      host: '127.0.0.1',
      cors: false,
      proxy: {
        '/api': {
          target,
          changeOrigin: true,
          bypass(req, res) {
            if (
              !['127.0.0.1:5173', 'localhost:5173'].includes(req.headers.host) ||
              (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
            ) {
              res.writeHead(403).end();
              return false;
            }
          },
          configure(proxy) {
            proxy.on('proxyReq', (req) => {
              if (req.hasHeader('origin')) req.setHeader('origin', target);
            });
          },
        },
      },
    },
  });
  await vite.listen();
  vite.printUrls();
} catch (err) {
  await api.close();
  throw err;
}
async function stop() {
  await vite.close();
  await api.close();
  process.exit(0);
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
