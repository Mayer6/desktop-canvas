import { statfs } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// The shell never enumerates the user's desktop or accepts a path from a scene.
const places = new Map([
  ['home', ['个人文件夹', '#5976e8', 'M10 34 32 15 54 34 M16 30 V52 H48 V30 M27 52 V38 H37 V52']],
  ['desktop', ['桌面', '#259ec8', 'M11 15H53V43H11Z M32 43V51 M23 51H41']],
  ['documents', ['文稿', '#5976e8', 'M17 10H38L48 20V54H17Z M37 11V22H47 M24 31H41 M24 40H39']],
  ['downloads', ['下载', '#139988', 'M32 12V42 M20 30L32 42 44 30 M13 43V51H51V43']],
  ['pictures', ['图片', '#b05bcb', 'M11 14H53V50H11Z M11 44L24 30 36 40 43 33 53 44 M39 24H40']],
  ['music', ['音乐', '#d95176', 'M25 45V18L48 12V40 M25 43a6 5 0 1 0 0 2 M48 38a6 5 0 1 0 0 2']],
  ['videos', ['视频', '#9860dd', 'M10 19H40V45H10Z M40 27L54 20V44L40 37']],
]);

export function desktopItems() {
  return Array.from(places, ([id, [name, colour, glyph]]) => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">' +
      '<rect x="1" y="1" width="62" height="62" rx="15" fill="' +
      colour +
      '"/>' +
      '<path d="' +
      glyph +
      '" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.4"/></svg>';
    return { id, name, icon: 'data:image/svg+xml,' + encodeURIComponent(svg) };
  });
}

export function placeFor(id) {
  if (typeof id !== 'string' || !places.has(id)) return null;
  return { id, label: places.get(id)[0] };
}

export function modeFor(requested, platform = process.platform, env = process.env) {
  if (requested === 'editor' || requested === 'window') return requested;
  if (requested !== 'wallpaper') throw new TypeError('未知的显示模式');
  // A background surface should never obscure the shell on unsupported compositors.
  if (platform === 'darwin') return 'wallpaper';
  if (
    platform === 'linux' &&
    env.DISPLAY &&
    env.XDG_SESSION_TYPE !== 'wayland' &&
    !env.WAYLAND_DISPLAY
  ) {
    return 'wallpaper';
  }
  return 'fullscreen';
}

export const standaloneOrigin = 'canvas-app://local';
export function trustedPage(value, origin) {
  try {
    const url = new URL(value);
    // URL.origin is 'null' for custom protocols in Node. Compare the scheme
    // and authority explicitly; never trust all opaque origins.
    const correctOrigin =
      origin === standaloneOrigin
        ? url.protocol === 'canvas-app:' && url.host === 'local'
        : url.origin === origin;
    return correctOrigin && !url.username && !url.password && url.pathname === '/' && !url.search;
  } catch {
    return false;
  }
}

export function localRequest(value, origin, mode, method = 'GET') {
  if (origin === standaloneOrigin) return method === 'GET' && trustedPage(value, origin);
  try {
    const url = new URL(value);
    if (url.origin !== origin || url.username || url.password) return false;
    if (url.pathname.startsWith('/api/')) {
      return (
        mode === 'editor' ||
        (method === 'GET' && ['/api/health', '/api/display', '/api/presets'].includes(url.pathname))
      );
    }
    return method === 'GET' || method === 'HEAD';
  } catch {
    return false;
  }
}

// A desktop viewer can connect to a single operator-chosen API. The renderer
// never sees its token, the configured address, or a general-purpose HTTP proxy.
export function remoteSettings(env) {
  const input = env.CANVAS_REMOTE_URL;
  const token = env.CANVAS_REMOTE_VIEWER_TOKEN ?? '';
  if (!input && !token) return null;
  const invalid = () => new Error('请检查远程播放地址和只读令牌');
  if (!input || /[\s\\?#]/.test(input) || (token && !/^[A-Za-z0-9_-]{32,256}$/.test(token)))
    throw invalid();
  let url;
  try {
    url = new URL(input);
  } catch {
    throw invalid();
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    !(url.protocol === 'https:' || (loopback && url.protocol === 'http:')) ||
    (!loopback && !token)
  )
    throw invalid();
  return { endpoint: new URL('/api/display', url).href, token };
}

const maxBytes = 320 * 1024;
async function boundedJSON(response) {
  if (
    Number(response.headers.get('content-length')) > maxBytes ||
    response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !==
      'application/json' ||
    !response.body
  ) {
    await response.body?.cancel();
    throw new Error('播放响应无效');
  }
  let length = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > maxBytes) throw new Error('播放响应过大');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function makeDisplayReader(settings, validateScene, request = fetch) {
  let last;
  let tag;
  let pending;
  async function read() {
    const headers = { Accept: 'application/json' };
    if (settings.token) headers.Authorization = 'Bearer ' + settings.token;
    if (tag) headers['If-None-Match'] = tag;
    const response = await request(settings.endpoint, {
      headers,
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 304 && tag && last) return last;
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('远程播放服务不可用');
    }
    const payload = await boundedJSON(response);
    const canvas = payload?.canvas;
    let result = { canvas: null };
    if (canvas !== null) {
      if (
        !canvas ||
        typeof canvas.id !== 'string' ||
        !canvas.id ||
        canvas.id.length > 128 ||
        typeof canvas.name !== 'string' ||
        !canvas.name.trim() ||
        canvas.name.length > 256 ||
        !Number.isSafeInteger(canvas.revision) ||
        canvas.revision < 1 ||
        typeof canvas.updatedAt !== 'string' ||
        !Number.isFinite(Date.parse(canvas.updatedAt))
      ) {
        throw new Error('远程画布信息无效');
      }
      const { id, name, revision, updatedAt } = canvas;
      result = { canvas: { id, name, revision, updatedAt, scene: validateScene(canvas.scene) } };
    }
    const nextTag = response.headers.get('etag');
    tag = nextTag && /^(W\/)?"[\x21\x23-\x7E]{1,128}"$/.test(nextTag) ? nextTag : undefined;
    last = result;
    return result;
  }
  // One request at a time across all open windows. Never expose a fetch error,
  // URL or authentication credentials to the page.
  return () =>
    (pending ??= read()
      .catch(() => {
        throw new Error('无法读取远程画布，请检查连接、只读令牌和场景格式');
      })
      .finally(() => {
        pending = null;
      }));
}

function cpuTicks(cpu) {
  return Object.values(cpu.times).reduce((sum, value) => sum + value, 0);
}

export function cpuUsage(previous, current) {
  const invalid = { total: null, cores: [] };
  if (!current.length || previous.length !== current.length) return invalid;
  const cores = [];
  let busy = 0;
  let elapsed = 0;
  for (let i = 0; i < current.length; i++) {
    const delta = cpuTicks(current[i]) - cpuTicks(previous[i]);
    const idle = current[i].times.idle - previous[i].times.idle;
    if (delta <= 0 || idle < 0 || idle > delta) return invalid;
    const active = delta - idle;
    busy += active;
    elapsed += delta;
    cores.push(Math.round((active * 1000) / delta) / 10);
  }
  return { total: Math.round((busy * 1000) / elapsed) / 10, cores };
}

// No login names, network addresses, paths or desktop contents leave the host.
export function createSampler(system = os, diskStats = statfs) {
  let previous = system.cpus();
  let lastDisk;
  let diskTime = -Infinity;
  return async function sample(now = Date.now()) {
    const current = system.cpus();
    const cpu = cpuUsage(previous, current);
    previous = current;
    if (current.length) cpu.name = current[0].model.trim();
    const total = system.totalmem();
    const free = system.freemem();
    if (now - diskTime >= 15000 || now < diskTime) {
      diskTime = now;
      try {
        const root = path.parse(system.homedir()).root;
        const { bsize, blocks, bfree } = await diskStats(root);
        const capacity = blocks * bsize;
        lastDisk =
          capacity > 0 && bfree >= 0 && bfree <= blocks
            ? { name: '系统盘', system: true, total: capacity, used: (blocks - bfree) * bsize }
            : null;
      } catch {
        lastDisk = null;
      }
    }
    return {
      host: '本机',
      uptime: Math.floor(system.uptime()),
      cpu,
      mem: total > 0 && free >= 0 && free <= total ? { used: total - free, total } : null,
      disks: lastDisk ? [lastDisk] : [],
    };
  };
}

export function exportName(name) {
  if (typeof name !== 'string') return '画布.json';
  const stem = Array.from(
    name
      .normalize('NFC')
      .replace(/[<>:"/\\|?*\p{Cc}\p{Cf}]/gu, '_')
      .replace(/\.json$/i, '')
      .replace(/^[.\s]+|[.\s]+$/g, ''),
  )
    .slice(0, 56)
    .join('');
  if (!stem || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem)) return '画布.json';
  return stem + '.json';
}

export function exportScene(json, validateScene) {
  if (typeof json !== 'string' || Buffer.byteLength(json) > 2 * 1024 * 1024) {
    throw new Error('画布过大');
  }
  return JSON.stringify(validateScene(JSON.parse(json)), null, 2) + '\n';
}
