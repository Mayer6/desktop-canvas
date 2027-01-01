import { once } from 'node:events';
import { existsSync, realpathSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { CanvasScene } from '../client/src/canvas/scene';
import { validateScene } from '../client/src/canvas/sceneModel';
import { accessPolicy, authority, type AccessOptions } from './access';
import { body, fail, json, methodNotAllowed, notFound, protect, staticFile } from './http';
import { loadPresets } from './presets';
import { ApiError, CanvasStore } from './store';

export { validateScene };
export type { Canvas, Draft } from './store';

export interface ServerOptions extends AccessOptions {
  dataDir?: string;
  staticDir?: string;
  presetsDir?: string;
}

const here = dirname(fileURLToPath(import.meta.url));

function revision(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
    throw new ApiError(400, 'invalid_revision', '需要有效的画布版本号');
  return value;
}

function draft({ name, scene }: Record<string, unknown>) {
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    [...name.trim()].length > 120 ||
    /\p{Cc}/u.test(name)
  )
    throw new ApiError(400, 'invalid_name', '画布名称应包含 1 至 120 个可显示字符');
  try {
    const checked = validateScene(scene as CanvasScene);
    if (checked.elements.some((el) => el.type === 'web_game'))
      throw new Error('本地游戏仅限单机版');
    return { name: name.trim(), scene: checked };
  } catch {
    throw new ApiError(400, 'invalid_scene', '画布内容不符合场景格式或超过大小限制');
  }
}

export async function startServer(options: ServerOptions = {}) {
  const access = accessPolicy(options);
  const staticDir = resolve(options.staticDir ?? join(here, 'client'));
  const presets = loadPresets(resolve(options.presetsDir ?? join(here, '..', 'presets')));
  const store = new CanvasStore(resolve(options.dataDir ?? join(homedir(), '.desktop-canvas')));

  async function route(req: IncomingMessage, res: ServerResponse) {
    protect(res);
    const path = req.url ?? '/';
    if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) notFound();
    const { pathname, searchParams } = new URL(path, 'http://localhost');
    const api = pathname.startsWith('/api/');
    access.checkOrigin(req, api);
    const method = req.method === 'HEAD' ? 'GET' : req.method;
    if (!api) {
      if (method !== 'GET') methodNotAllowed(res, 'GET, HEAD');
      return staticFile(staticDir, pathname, res);
    }

    if (pathname === '/api/health' || pathname === '/api/presets') {
      if (method !== 'GET') methodNotAllowed(res, 'GET, HEAD');
      return pathname === '/api/health'
        ? json(res, { ok: true, authRequired: access.authRequired })
        : json(res, { presets });
    }
    access.authorize(req, method === 'GET' && pathname === '/api/display');

    if (pathname === '/api/canvases') {
      if (method === 'GET') return json(res, { canvases: store.list() });
      if (method === 'POST')
        return json(res, store.create(draft(await body(req, ['name', 'scene']))), 201);
      methodNotAllowed(res, 'GET, HEAD, POST');
    }

    const item = /^\/api\/canvases\/([a-f0-9-]{36})$/.exec(pathname);
    if (item) {
      if (method === 'PUT') {
        const data = await body(req, ['name', 'scene', 'revision']);
        return json(res, store.update(item[1], revision(data.revision), draft(data)));
      }
      if (method === 'DELETE') {
        const values = searchParams.getAll('revision');
        const value =
          values.length === 1 && /^[1-9]\d*$/.test(values[0]) ? Number(values[0]) : null;
        store.remove(item[1], revision(value));
        res.writeHead(204);
        res.end();
        return;
      }
      methodNotAllowed(res, 'PUT, DELETE');
    }

    if (pathname === '/api/display') {
      if (method === 'GET') {
        const canvas = store.current();
        const tag = canvas ? `"${canvas.id}:${canvas.revision}"` : '"idle"';
        res.setHeader('ETag', tag);
        res.setHeader('Vary', 'Authorization');
        res.setHeader('Cache-Control', 'private, no-cache');
        const tags = req.headers['if-none-match']
          ?.split(',')
          .map((t) => t.trim().replace(/^W\//, ''));
        if (tags?.includes(tag) || tags?.includes('*')) {
          res.writeHead(304);
          res.end();
          return;
        }
        return json(res, { canvas });
      }
      if (method === 'POST') {
        const data = await body(req, ['id', 'revision']);
        if (typeof data.id !== 'string' || !/^[a-f0-9-]{36}$/.test(data.id))
          throw new ApiError(400, 'invalid_id', '请选择保存过的画布');
        return json(res, { canvas: store.publish(data.id, revision(data.revision)) });
      }
      if (method === 'DELETE') {
        store.unpublish();
        return json(res, { canvas: null });
      }
      methodNotAllowed(res, 'GET, HEAD, POST, DELETE');
    }
    notFound();
  }

  const server = createServer({ requestTimeout: 30_000, headersTimeout: 10_000 }, (req, res) => {
    route(req, res).catch((error) => fail(res, error));
  });
  try {
    server.listen(access.port, access.host);
    await once(server, 'listening');
  } catch (error) {
    store.close();
    throw error;
  }

  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('监听地址无效');
  let closing: Promise<void> | undefined;
  return {
    url: `http://${authority(address.address, address.port)}`,
    close() {
      return (closing ??= new Promise<void>((done) => {
        // Browsers may preconnect and keep the socket open without sending
        // headers. Stop accepting first, then bound the wait for stragglers.
        const deadline = setTimeout(() => server.closeAllConnections(), 1500);
        deadline.unref();
        server.close(() => {
          clearTimeout(deadline);
          store.close();
          done();
        });
      }));
    },
  };
}

async function run() {
  const env = process.env;
  const instance = await startServer({
    host: env.CANVAS_HOST,
    port: Number(env.CANVAS_PORT || env.PORT || 4310),
    dataDir: env.CANVAS_DATA_DIR || undefined,
    adminToken: env.CANVAS_ADMIN_TOKEN,
    viewerToken: env.CANVAS_VIEWER_TOKEN,
    publicOrigin: env.CANVAS_ORIGIN,
  });
  console.log(`桌面画布已启动  ${instance.url}`);
  const stop = () => void instance.close();
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}

// Importing from a test or desktop host must never start a second listener.
if (
  !process.versions.electron &&
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url
) {
  run().catch((error) => {
    console.error('启动失败', error instanceof Error ? error.message : '请检查服务配置');
    process.exitCode = 1;
  });
}
