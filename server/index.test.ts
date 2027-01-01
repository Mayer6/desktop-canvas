import { once } from 'node:events';
import { createConnection } from 'node:net';
import { randomBytes } from 'node:crypto';
import { cp, mkdtemp, mkdir, rm, writeFile, lstat, symlink } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { CanvasStore } from './store';
import { startServer, type ServerOptions, type Canvas } from './index';

const admin = randomBytes(32).toString('base64url');
const viewer = randomBytes(32).toString('base64url');
const blank = { name: '桌面', scene: { version: 1, elements: [] } };
const sessions: Awaited<ReturnType<typeof startServer>>[] = [];
let dataDir: string;

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'desktop-canvas-test-'));
});

afterEach(async () => {
  await Promise.all(sessions.splice(0).map((s) => s.close()));
  await rm(dataDir, { recursive: true, force: true });
});

async function serve(options: ServerOptions = {}) {
  const instance = await startServer({ dataDir, port: 0, ...options });
  sessions.push(instance);
  return instance;
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
function write(url: string, data: unknown, method = 'POST', token = '') {
  return fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? bearer(token) : {}) },
    body: JSON.stringify(data),
  });
}

async function save(url: string, draft: unknown = blank) {
  const response = await write(url + '/api/canvases', draft);
  expect(response.status).toBe(201);
  return (await response.json()) as Canvas;
}

test('every built-in scene can become an editable draft', async () => {
  const { url } = await serve();
  const { presets } = await fetch(url + '/api/presets').then((r) => r.json());
  expect(presets.length).toBeGreaterThanOrEqual(8);
  for (const { name, scene } of presets) {
    const saved = await save(url, { name, scene });
    expect(saved).toMatchObject({ name, scene, revision: 1 });
    expect(saved.updatedAt).toBe(new Date(saved.updatedAt).toISOString());
  }
  const list = await fetch(url + '/api/canvases').then((r) => r.json());
  expect(list.canvases).toHaveLength(presets.length);
});

test('publication is atomic, revision-checked and independent of the draft', async () => {
  const first = await serve();
  const url = first.url;
  const display = url + '/api/display';
  const idle = await fetch(display);
  expect(await idle.json()).toEqual({ canvas: null });
  const original = await save(url, { ...blank, name: '  桌面  ' });
  expect(original.name).toBe('桌面');
  const item = url + '/api/canvases/' + original.id;
  const publication = { id: original.id, revision: 1 };
  expect(await write(display, publication).then((r) => r.json())).toEqual({ canvas: original });
  const shown = await fetch(display);
  const etag = shown.headers.get('ETag')!;
  expect(etag).toBeTruthy();
  expect(etag).not.toEqual(idle.headers.get('ETag'));
  expect(await shown.json()).toEqual({ canvas: original });
  const conditional = { headers: { 'If-None-Match': etag } };
  expect((await fetch(display, conditional)).status).toBe(304);

  const update = await write(item, { ...blank, name: '次日', revision: 1 }, 'PUT');
  expect(update.status).toBe(200);
  const changed = await update.json();
  expect(changed).toMatchObject({ name: '次日', revision: 2, id: original.id });
  expect((await write(display, publication)).status).toBe(409);
  expect((await fetch(item + '?revision=1', { method: 'DELETE' })).status).toBe(409);
  expect((await fetch(display, conditional)).status).toBe(304);
  await first.close();

  const reopened = await serve();
  const afterRestart = reopened.url + '/api/display';
  const drafts = reopened.url + '/api/canvases';
  expect(await fetch(drafts).then((r) => r.json())).toEqual({ canvases: [changed] });
  expect(await fetch(afterRestart).then((r) => r.json())).toEqual({ canvas: original });
  expect((await write(afterRestart, { ...publication, revision: 2 })).status).toBe(200);
  const current = await fetch(afterRestart, conditional);
  expect(current.headers.get('ETag')).not.toBe(etag);
  expect(await current.json()).toEqual({ canvas: changed });
  const remove = drafts + '/' + original.id + '?revision=2';
  expect((await fetch(remove, { method: 'DELETE' })).status).toBe(204);
  expect((await fetch(remove, { method: 'DELETE' })).status).toBe(404);
  expect(await fetch(afterRestart).then((r) => r.json())).toEqual({ canvas: changed });
  expect(await fetch(afterRestart, { method: 'DELETE' }).then((r) => r.json())).toEqual({
    canvas: null,
  });
  expect(await fetch(drafts).then((r) => r.json())).toEqual({ canvases: [] });
});

test('two writers in the same data directory cannot overwrite the same revision', async () => {
  const a = await serve();
  const b = await serve();
  const saved = await save(a.url);
  const results = await Promise.all(
    [a, b].map(({ url }, i) =>
      write(url + '/api/canvases/' + saved.id, { ...blank, name: '草稿' + i, revision: 1 }, 'PUT'),
    ),
  );
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const failure = await results.find((r) => !r.ok)!.json();
  expect(failure.code).toBe('revision_conflict');
  const winner = await results.find((r) => r.ok)!.json();
  expect(winner.revision).toBe(2);
  expect((await fetch(b.url + '/api/canvases').then((r) => r.json())).canvases).toEqual([winner]);
});

test('malformed names, unsafe images, unrecognized fields and invalid revisions fail closed', async () => {
  const { url } = await serve();
  const list = url + '/api/canvases';
  const element = { type: 'image', id: 'image', style: {}, x: 0, y: 0, width: 10, height: 10 };
  for (const invalid of [
    { ...blank, name: ' ' },
    { ...blank, name: 'x\ny' },
    { ...blank, name: '字'.repeat(121) },
    { ...blank, scene: null },
    { ...blank, extra: 'unsupported' },
    { ...blank, scene: { version: 2, elements: [] } },
    {
      ...blank,
      scene: { version: 1, elements: [{ ...element, url: 'https://example.org/1.png' }] },
    },
    { ...blank, scene: { version: 1, elements: [{ ...element, type: 'text', width: 110 }] } },
  ]) {
    expect((await write(list, invalid)).status).toBe(400);
  }
  expect((await fetch(list).then((r) => r.json())).canvases).toEqual([]);
  const saved = await save(url);
  expect((await write(url + '/api/display', { id: saved.id, revision: '1' })).status).toBe(400);
  expect((await write(list + '/' + saved.id, blank, 'PUT')).status).toBe(400);
  for (const query of ['', '?revision=1.0', '?revision=-1', '?revision=1&revision=2']) {
    expect((await fetch(list + '/' + saved.id + query, { method: 'DELETE' })).status).toBe(400);
  }
});

test('invalid JSON, content types, large bodies and unsupported methods return safe errors', async () => {
  const { url } = await serve();
  const list = url + '/api/canvases';
  const post = { method: 'POST', body: '{', headers: { 'Content-Type': 'application/json' } };
  expect((await fetch(list, post)).status).toBe(400);
  expect((await fetch(list, { ...post, headers: {} })).status).toBe(415);
  expect((await write(list, { name: 'a'.repeat(512 * 1024) })).status).toBe(413);
  expect((await fetch(list, { method: 'PATCH' })).status).toBe(405);
  expect((await fetch(url + '/api/unknown')).status).toBe(404);
});

// node:fetch normalizes Host. Exercise the server's own boundary on the wire.
function status(url: string, headers: Record<string, string>) {
  return new Promise<number>((resolve, reject) => {
    const req = request(url, { headers }, (res) => {
      res.resume();
      resolve(res.statusCode!);
    });
    req.on('error', reject);
    req.end();
  });
}

test('only same-origin API traffic or direct clients can reach a local instance', async () => {
  const { url } = await serve();
  const health = url + '/api/health';
  expect(await status(health, { Host: 'unrelated.invalid' })).toBe(403);
  expect(await status(health, { Origin: 'https://unrelated.invalid' })).toBe(403);
  expect(await status(health, { Origin: 'null' })).toBe(403);
  expect(await status(health, { 'Sec-Fetch-Site': 'cross-site' })).toBe(403);
  expect(await status(health, { Origin: url })).toBe(200);
  expect(await fetch(health).then((r) => r.json())).toEqual({ ok: true, authRequired: false });
});

test('a viewer cannot see drafts, modify publication, or reuse a cached response without auth', async () => {
  const { url } = await serve({ adminToken: admin, viewerToken: viewer });
  const list = url + '/api/canvases';
  const display = url + '/api/display';
  expect((await fetch(url + '/api/health').then((r) => r.json())).authRequired).toBe(true);
  expect((await fetch(url + '/api/presets')).status).toBe(200);
  expect((await fetch(list)).status).toBe(401);
  expect((await fetch(list, { headers: bearer(viewer) })).status).toBe(403);
  expect((await fetch(display + '?token=' + viewer)).status).toBe(401);
  expect((await fetch(display, { headers: bearer(admin) })).status).toBe(200);
  expect((await write(list, blank, 'POST', viewer)).status).toBe(403);
  const doc = await write(list, blank, 'POST', admin).then((r) => r.json());
  expect((await write(display, { id: doc.id, revision: doc.revision }, 'POST', admin)).status).toBe(
    200,
  );
  const read = await fetch(display, { headers: bearer(viewer) });
  expect(await read.json()).toEqual({ canvas: doc });
  expect(
    (await fetch(display, { headers: { 'If-None-Match': read.headers.get('etag')! } })).status,
  ).toBe(401);
  expect((await fetch(display, { method: 'DELETE', headers: bearer(viewer) })).status).toBe(403);
});

test('non-loopback and reverse proxy configuration require explicit access settings', async () => {
  for (const options of [
    { host: '0.0.0.0' },
    { host: '::' },
    { viewerToken: viewer },
    { adminToken: 'short' },
    { adminToken: admin, viewerToken: admin },
    { publicOrigin: 'https://canvas.example.org' },
    { adminToken: admin, publicOrigin: 'http://canvas.example.org' },
  ])
    await expect(serve(options)).rejects.toThrow();
  const origin = 'https://canvas.example.org';
  const { url } = await serve({ publicOrigin: origin, adminToken: admin });
  const list = url + '/api/canvases';
  expect(await status(list, { Host: 'canvas.example.org', Origin: origin, ...bearer(admin) })).toBe(
    200,
  );
  expect(await status(list, { Host: 'other.example.org', Origin: origin, ...bearer(admin) })).toBe(
    403,
  );
});

test('only built client assets are served and scripts cannot load from other origins', async () => {
  const staticDir = join(dataDir, 'client');
  await mkdir(staticDir);
  await writeFile(join(staticDir, 'index.html'), '<h1>Canvas</h1>');
  await writeFile(join(staticDir, '.hidden.js'), 'hidden');
  await writeFile(join(dataDir, 'outside.js'), 'outside');
  const { url } = await serve({ staticDir });
  const page = await fetch(url + '/');
  expect(await page.text()).toBe('<h1>Canvas</h1>');
  expect(page.headers.get('Content-Security-Policy')).toContain("script-src 'self';");
  expect(page.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
  expect(page.headers.get('X-Content-Type-Options')).toBe('nosniff');
  for (const path of [
    '/outside.js',
    '/.hidden.js',
    '/index.html.map',
    '/canvas.sqlite',
    '/..%2foutside.js',
  ])
    expect((await fetch(url + path)).status).toBe(404);
});

test('the server does not start with an inconsistent preset bundle', async () => {
  const presetsDir = join(dataDir, 'presets');
  await cp(new URL('../presets/', import.meta.url), presetsDir, { recursive: true });
  await writeFile(join(presetsDir, 'scenes/scifi-ring.json'), '{}');
  await expect(serve({ presetsDir })).rejects.toThrow(/校验失败/);
});

test('the library cap does not prevent updating or removing existing drafts', () => {
  const store = new CanvasStore(dataDir);
  try {
    const draft = { name: '画布', scene: { version: 1 as const, elements: [] } };
    const first = store.create(draft);
    for (let i = 1; i < 256; i++) store.create(draft);
    expect(() => store.create(draft)).toThrow(/画布库已满/);
    const updated = store.update(first.id, first.revision, draft);
    store.remove(updated.id, updated.revision);
    expect(store.create(draft).revision).toBe(1);
  } finally {
    store.close();
  }
});

test.skipIf(process.platform === 'win32')(
  'database files are private and symbolic links are not followed',
  async () => {
    const privateDir = join(dataDir, 'library');
    await serve({ dataDir: privateDir });
    expect((await lstat(privateDir)).mode & 0o077).toBe(0);
    for (const suffix of ['', '-wal', '-shm']) {
      expect((await lstat(join(privateDir, 'canvas.sqlite' + suffix))).mode & 0o077).toBe(0);
    }
    await symlink(join(privateDir, 'canvas.sqlite'), join(dataDir, 'canvas.sqlite'));
    await expect(serve()).rejects.toThrow(/普通文件/);
  },
);

test('shutdown finishes even if a browser still holds a speculative connection', async () => {
  const server = await serve();
  const { hostname, port } = new URL(server.url);
  const socket = createConnection(Number(port), hostname);
  try {
    await once(socket, 'connect');
    // A connection in the TCP accept queue may end with FIN or ECONNRESET.
    const closed = new Promise<void>((done, reject) => {
      socket.once('close', () => done());
      socket.once('error', (err: NodeJS.ErrnoException) => {
        if (err.code !== 'ECONNRESET') reject(err);
      });
    });
    const stopping = server.close();
    expect(server.close()).toBe(stopping);
    await stopping;
    await closed;
  } finally {
    socket.destroy();
  }
}, 5000);

test('the shared display server declines local game slots', async () => {
  const { url } = await serve();
  const res = await write(url + '/api/canvases', {
    name: '本机插槽',
    scene: {
      version: 1,
      elements: [
        {
          id: 'game',
          type: 'web_game',
          x: 0,
          y: 0,
          width: 100,
          height: 100,
          style: {},
          data: { slot: '1' },
        },
      ],
    },
  });
  expect(res.status).toBe(400);
});
