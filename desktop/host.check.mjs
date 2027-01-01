import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import {
  cpuUsage,
  createSampler,
  desktopItems,
  exportName,
  exportScene,
  localRequest,
  makeDisplayReader,
  modeFor,
  placeFor,
  remoteSettings,
  trustedPage,
  standaloneOrigin,
} from './host.mjs';

const origin = 'http://127.0.0.1:4310';
const token = randomBytes(32).toString('base64url');
const doc = {
  id: randomUUID(),
  revision: 1,
  name: '星环',
  updatedAt: '2026-01-15T08:07:06.000Z',
  scene: { version: 1, elements: [] },
};
const validate = (scene) => {
  assert.equal(scene?.version, 1);
  return scene;
};

test('internal navigation rejects credentials, remote origins, local files and API documents', () => {
  assert.equal(trustedPage(origin + '/#/display', origin), true);
  assert.equal(trustedPage(origin + '/', origin), true);
  for (const value of [
    origin + '/api/display',
    origin + '/?x',
    'http://eve@127.0.0.1:4310/',
    'http://localhost:4310/',
    'file:///tmp/data',
    'javascript:void 0',
    '',
    'https://example.org',
  ]) {
    assert.equal(trustedPage(value, origin), false);
  }
});

test('the read-only window can load assets and read the display but cannot edit or list drafts', () => {
  for (const mode of ['window', 'wallpaper', 'fullscreen']) {
    assert(localRequest(origin + '/assets/app.js', origin, mode));
    assert(localRequest(origin + '/api/display', origin, mode));
    assert(!localRequest(origin + '/api/display', origin, mode, 'POST'));
    assert(!localRequest(origin + '/api/canvases', origin, mode));
    assert(!localRequest(origin + '/api/canvases/9', origin, mode, 'DELETE'));
    assert(!localRequest('https://example.com/', origin, mode));
  }
  assert(localRequest(origin + '/api/canvases', origin, 'editor', 'POST'));
  assert(!localRequest('https://example.com/', origin, 'editor'));
  assert(!localRequest('http://127.0.0.1:4311/', origin, 'editor'));
});

test('desktop mode degrades to a normal full-screen player off macOS and X11', () => {
  for (const mode of ['editor', 'window']) assert.equal(modeFor(mode, 'win32'), mode);
  assert.equal(modeFor('wallpaper', 'darwin'), 'wallpaper');
  assert.equal(modeFor('wallpaper', 'linux', { DISPLAY: ':0' }), 'wallpaper');
  assert.equal(
    modeFor('wallpaper', 'linux', { WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' }),
    'fullscreen',
  );
  assert.equal(modeFor('wallpaper', 'win32'), 'fullscreen');
  assert.throws(() => modeFor('invalid'));
});

test('the only launchable IDs are built-in folders and do not contain OS paths', () => {
  const items = desktopItems();
  assert.deepEqual(
    items.map((record) => record.id),
    ['home', 'desktop', 'documents', 'downloads', 'pictures', 'music', 'videos'],
  );
  for (const { id, name, icon } of items) {
    assert.deepEqual(placeFor(id), { id, label: name });
    assert(icon.startsWith('data:image/svg+xml,'));
  }
  for (const id of [
    '..',
    'constructor',
    '__proto__',
    'home/../../',
    'file:///etc/',
    'https://example.com',
    'downloads.exe',
    ['home'],
    {},
  ]) {
    assert.equal(placeFor(id), null);
  }
});

test('CPU percentages use per-core interval deltas and weighted total, reset on topology change', () => {
  const cpu = (user, idle) => ({
    model: 'Local CPU',
    times: { user, idle, irq: 0, nice: 0, sys: 0 },
  });
  assert.deepEqual(cpuUsage([cpu(0, 0), cpu(0, 0)], [cpu(20, 60), cpu(20, 0)]), {
    total: 40,
    cores: [25, 100],
  });
  for (const [prev, now] of [
    [[], []],
    [[], [cpu(12, 2)]],
    [[cpu(0, 2)], [cpu(2, 1)]],
    [[cpu(2, 3)], [cpu(2, 3)]],
  ]) {
    assert.deepEqual(cpuUsage(prev, now), { total: null, cores: [] });
  }
});

test('system readings stay local, refresh disk less frequently, and handle missing storage', async () => {
  let tick = 0;
  let calls = 0;
  const sample = createSampler(
    {
      cpus: () => [{ model: 'CPU', times: { user: ++tick, idle: tick * 3 } }],
      homedir: () => '/home/user/private-data',
      totalmem: () => 512,
      freemem: () => 200,
      uptime: () => 34.123,
    },
    async () => {
      if (++calls > 1) throw new Error('unavailable');
      return { blocks: 8, bfree: 3, bsize: 1024 };
    },
  );
  const m = await sample(0);
  assert.equal(m.cpu.total, 25);
  assert.deepEqual(m.mem, { total: 512, used: 312 });
  assert.equal(m.disks[0].used, 5120);
  assert.equal(m.uptime, 34);
  assert(!JSON.stringify(m).includes('private-data'));
  assert.equal((await sample(14000)).disks.length, 1);
  assert.equal((await sample(16000)).disks.length, 0);
  assert.equal(calls, 2);
});

test('remote settings only accept a single HTTPS origin or loopback', () => {
  assert.equal(remoteSettings({}), null);
  assert.equal(remoteSettings({ CANVAS_REMOTE_URL: origin }).endpoint, origin + '/api/display');
  assert.deepEqual(
    remoteSettings({
      CANVAS_REMOTE_URL: 'https://example.org/',
      CANVAS_REMOTE_VIEWER_TOKEN: token,
    }),
    {
      endpoint: 'https://example.org/api/display',
      token,
    },
  );
  for (const address of [
    'http://example.org',
    'https://user@example.org',
    'https://example.org/path',
    'https://example.org/?q=1',
    'file:///tmp/scene',
    'https://example.org/#fragment',
    'https://example.org x',
    'https://example.org\\x',
  ]) {
    assert.throws(() =>
      remoteSettings({ CANVAS_REMOTE_URL: address, CANVAS_REMOTE_VIEWER_TOKEN: token }),
    );
  }
  assert.throws(() => remoteSettings({ CANVAS_REMOTE_URL: 'https://example.org' }));
  assert.throws(() =>
    remoteSettings({ CANVAS_REMOTE_URL: origin, CANVAS_REMOTE_VIEWER_TOKEN: 'bad\nheader' }),
  );
});

test('remote player requests one fixed path, reuses ETags, returns a filtered record and handles unpublish', async () => {
  let calls = 0;
  const requests = [];
  const srv = createServer((req, res) => {
    requests.push({
      method: req.method,
      url: req.url,
      auth: req.headers.authorization,
      tag: req.headers['if-none-match'],
    });
    if (++calls === 2) {
      res.writeHead(304).end();
    } else {
      res.writeHead(200, { 'Content-Type': 'application/json', ETag: '"v1"' });
      res.end(
        JSON.stringify({
          canvas: calls === 1 ? { ...doc, privateField: 'omit me' } : null,
          unused: 1,
        }),
      );
    }
  });
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  try {
    const api = 'http://127.0.0.1:' + srv.address().port;
    const read = makeDisplayReader(
      remoteSettings({ CANVAS_REMOTE_URL: api, CANVAS_REMOTE_VIEWER_TOKEN: token }),
      validate,
    );
    const first = await Promise.all([read(), read()]);
    assert.deepEqual(first, [{ canvas: doc }, { canvas: doc }]);
    assert.deepEqual(await read(), { canvas: doc });
    assert.deepEqual(await read(), { canvas: null });
    assert.equal(requests.length, 3);
    for (const [index, r] of requests.entries()) {
      assert.deepEqual(r, {
        method: 'GET',
        url: '/api/display',
        auth: 'Bearer ' + token,
        tag: index ? '"v1"' : undefined,
      });
    }
  } finally {
    srv.closeAllConnections();
    srv.close();
  }
});

test('remote read rejects redirects, invalid responses, oversized bodies and untrusted scenes', async () => {
  for (const make of [
    () => new Response('text'),
    () => new Response('{}', { status: 401 }),
    () => new Response(null, { status: 304 }),
    () => new Response(null, { status: 302, headers: { Location: 'https://example.com' } }),
    () => new Response('oops', { headers: { 'content-type': 'application/json' } }),
    () => Response.json({ canvas: null }, { headers: { 'content-length': 400000 } }),
    () => Response.json({ canvas: null, tooLarge: 'x'.repeat(400000) }),
    () => Response.json({ canvas: { ...doc, revision: 0 } }),
    () => Response.json({ canvas: { ...doc, scene: { version: 2 } } }),
    () => {
      throw new Error('sensitive details');
    },
  ]) {
    const read = makeDisplayReader({ endpoint: origin, token }, validate, async (_url, options) => {
      assert.equal(options.redirect, 'error');
      return make();
    });
    await assert.rejects(
      read(),
      (error) => error.message.includes('无法读取') && !error.message.includes('sensitive'),
    );
  }
});

test('only a validated scene can be written, using a safe JSON filename', () => {
  assert.equal(exportName('星环.json'), '星环.json');
  assert.equal(exportName('CON'), '画布.json');
  assert.equal(exportName('...'), '画布.json');
  assert.equal(exportName('a/b\\c:stream'), 'a_b_c_stream.json');
  assert.equal(exportName('试卷\u202eexe'), '试卷_exe.json');
  assert(!exportName('../my.file').includes('/'));
  const scene = { version: 1, elements: [] };
  assert.deepEqual(JSON.parse(exportScene(JSON.stringify(scene), validate)), scene);
  assert.throws(() => exportScene('hello', validate));
  assert.throws(() => exportScene('{"version":9}', validate));
  assert.throws(() => exportScene('z'.repeat(2 * 1024 * 1024 + 1), validate));
});

test('standalone origin serves exactly one trusted local page and no API', () => {
  for (const path of ['/', '/#/', '/#/display']) {
    assert(trustedPage(standaloneOrigin + path, standaloneOrigin));
    assert(localRequest(standaloneOrigin + path, standaloneOrigin, 'editor'));
  }
  for (const value of [
    'canvas-app://other/',
    'canvas-app://local:4310/',
    'canvas-app://user@local/',
    'canvas-app://local/?a',
    'canvas-app://local/api/display',
    'canvas-app://local/index.html',
    'http://127.0.0.1/',
    'file://local/',
    'other://local/',
    'data:text/html,local',
  ]) {
    assert(!trustedPage(value, standaloneOrigin));
    assert(!localRequest(value, standaloneOrigin, 'editor'));
  }
  assert(!localRequest(standaloneOrigin + '/', standaloneOrigin, 'editor', 'POST'));
});

test('local games use stable isolated IDs, serve only game assets and forget paths', async (t) => {
  const { gameLibrary, allowGameNavigation, allowGameRequest } = await import('./games.mjs');
  const { mkdtemp, mkdir, writeFile, rm, readFile, symlink, link } =
    await import('node:fs/promises');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const root = await mkdtemp(join(tmpdir(), 'canvas-local-library-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const game = join(root, 'sample'),
    other = join(root, 'another');
  for (const dir of [game, other]) {
    await mkdir(dir);
    await writeFile(join(dir, 'index.html'), '<title>Local Test</title>');
  }
  await writeFile(join(game, 'draw.js'), 'const ready=true');
  const lib = await gameLibrary(root);
  const a = await lib.add(game),
    b = await lib.add(other);
  assert.match(a.id, /^[a-f0-9]{32}$/);
  assert.notEqual(a.id, b.id);
  assert.deepEqual(a, { id: a.id, name: 'Local Test' });
  assert.deepEqual((await gameLibrary(root)).list(), [a, b]);
  const origin = 'canvas-game://' + a.id;
  const get = (p) => lib.respond({ method: 'GET', url: origin + '/' + p });
  assert.equal(await (await get('draw.js?v=5')).text(), 'const ready=true');
  assert.match((await get('')).headers.get('content-security-policy'), /connect-src 'self'/);
  for (const name of [
    '.secret.js',
    'credentials.json',
    'private.js',
    'notes.txt',
    'package.json',
  ]) {
    await writeFile(join(game, name), 'unrelated');
    assert.equal((await get(name)).status, 404);
  }
  if (process.platform !== 'win32') {
    await symlink(other, join(game, 'alias'));
    await symlink(join(other, 'index.html'), join(game, 'alias.html'));
    await link(join(other, 'index.html'), join(game, 'hardlink.html'));
    for (const rel of ['alias/index.html', 'alias.html', 'hardlink.html'])
      assert.equal((await get(rel)).status, 404);
  }
  const url = origin + '/studio.html';
  assert(allowGameNavigation({ url, initiator: { url: origin + '/index.html' } }));
  assert(!allowGameNavigation({ url, isMainFrame: true }));
  assert(
    !allowGameNavigation({ url, initiator: { url: 'canvas-game://' + b.id + '/index.html' } }),
  );
  assert(!allowGameRequest({ url, method: 'GET', resourceType: 'mainFrame' }));
  assert(!allowGameRequest({ url, method: 'POST', resourceType: 'subFrame' }));
  await lib.forget(a.id);
  assert.equal((await get('index.html')).status, 404);
  assert.deepEqual(lib.list(), [b]);
  assert(!(await readFile(join(root, 'local-games.json'), 'utf8')).includes(game));
  assert.deepEqual(await lib.add(game), a);
});
