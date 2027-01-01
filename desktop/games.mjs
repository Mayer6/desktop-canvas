// A user-selected static game is mounted read-only on its own origin. No file
// URL, absolute directory or arbitrary renderer-provided path crosses IPC.
import { createHash, randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, normalize, resolve } from 'node:path';

const formats = new Map(
  Object.entries({
    '.html': 'text/html; charset=utf-8',
    '.htm': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json',
    '.wasm': 'application/wasm',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.avif': 'image/avif',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.ogg': 'audio/ogg',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json',
  }),
);
const idPattern = /^[a-f0-9]{32}$/;
const hidden =
  /^(?:\.|node_modules$|server$|tests?$|docs?$|backup$|(?:private|secrets?|credentials?|passwords?|tokens?)(?:$|\.)|\.env|config\.local\.|package(?:-lock)?\.json$|tsconfig\.json$)/i;
const policy = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "connect-src 'self'",
  "frame-src 'self'",
  "frame-ancestors 'self' canvas-app://local",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
].join('; ');

export function gameAsset(value) {
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'canvas-game:' ||
      !idPattern.test(url.host) ||
      url.username ||
      url.password
    )
      return;
    const parts = url.pathname.slice(1).split('/').map(decodeURIComponent);
    if (parts.at(-1) === '') parts[parts.length - 1] = 'index.html';
    if (
      parts.length > 32 ||
      parts.some((s) => !s || hidden.test(s) || /[\\/\x00-\x1f:\x7f]|[. ]$/.test(s))
    )
      return;
    const type = formats.get(extname(parts.at(-1)).toLowerCase());
    if (type) return { id: url.host, parts, type, document: type.startsWith('text/html') };
  } catch {
    /* malformed URL */
  }
}

export function allowGameRequest(details) {
  const asset = gameAsset(details.url);
  if (!asset || details.method !== 'GET' || details.resourceType === 'mainFrame') return false;
  if (details.resourceType === 'subFrame' && !asset.document) return false;
  if (
    details.initiatorOrigin?.startsWith('canvas-game:') &&
    details.initiatorOrigin !== 'canvas-game://' + asset.id
  )
    return false;
  const client = gameAsset(details.frame?.url);
  if (client && client.id !== asset.id) return false;
  return true;
}
export function allowGameNavigation(event) {
  if (event.isMainFrame) return false;
  const target = gameAsset(event.url);
  if (!target?.document) return false;
  const from = gameAsset(event.initiator?.url) ?? gameAsset(event.frame?.parent?.url);
  return !from || from.id === target.id;
}

async function bytes(root, parts) {
  if ((await realpath(root)) !== root) throw Error();
  let path = root;
  for (const segment of parts) {
    path = join(path, segment);
    const node = await lstat(path);
    if (node.isSymbolicLink() || (!node.isDirectory() && !node.isFile())) throw Error();
  }
  if ((await realpath(path)) !== path) throw Error();
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 64 * 1024 * 1024) throw Error();
    return await file.readFile();
  } finally {
    await file.close();
  }
}
function folderHash(path) {
  return createHash('sha256')
    .update(process.platform === 'win32' ? path.toLowerCase() : path)
    .digest('hex');
}
export async function gameLibrary(profile) {
  const file = join(profile, 'local-games.json');
  let entries = [];
  try {
    entries = JSON.parse(await readFile(file, 'utf8'));
    if (
      !Array.isArray(entries) ||
      entries.some(
        (e) =>
          !idPattern.test(e.id) ||
          typeof e.hash !== 'string' ||
          (e.path &&
            (!isAbsolute(e.path) || folderHash(e.path) !== e.hash || typeof e.name !== 'string')),
      )
    )
      throw Error();
  } catch (e) {
    if (e.code !== 'ENOENT') throw Error('本地游戏目录清单格式有误');
  }
  const describe = ({ id, name }) => ({ id, name });
  let queue = Promise.resolve();
  const serial = (fn) => {
    const pending = queue.then(fn);
    queue = pending.catch(() => {});
    return pending;
  };
  async function save(next) {
    const temporary = join(profile, '.games-' + randomBytes(16).toString('hex'));
    try {
      await writeFile(temporary, JSON.stringify(next), { flag: 'wx', mode: 0o600 });
      await rename(temporary, file);
      entries = next;
    } finally {
      await rm(temporary, { force: true }).catch(() => {});
    }
  }
  return {
    list: () => entries.filter((e) => e.path).map(describe),
    add: (path) =>
      serial(async () => {
        if (!isAbsolute(path) || /^[\\/]{2}/.test(path) || (await lstat(path)).isSymbolicLink())
          throw Error();
        const root = await realpath(path);
        if (
          root === dirname(root) ||
          root === normalize(homedir()) ||
          root === resolve(profile) ||
          hidden.test(basename(root))
        )
          throw Error();
        const html = (await bytes(root, ['index.html'])).toString('utf8', 0, 65536);
        const hash = folderHash(root);
        const previous = entries.find((e) => e.hash === hash);
        const title = html
          .match(/<title(?:\s[^>]*)?>([^<>]+)<\/title>/i)?.[1]
          ?.replace(/\s+/g, ' ')
          .trim();
        const name = Array.from(title || basename(root))
          .slice(0, 72)
          .join('');
        const entry = {
          hash,
          id: previous?.id ?? randomBytes(16).toString('hex'),
          name,
          path: root,
        };
        await save([...entries.filter((e) => e.hash !== hash), entry]);
        return describe(entry);
      }),
    forget: (id) =>
      serial(async () => {
        if (!idPattern.test(id)) throw Error();
        await save(entries.map((e) => (e.id === id ? { id, hash: e.hash } : e)));
      }),
    async respond(request) {
      const asset = gameAsset(request.url);
      const entry = asset && entries.find((e) => e.id === asset.id);
      if (request.method === 'GET' && entry?.path) {
        try {
          const data = await bytes(entry.path, asset.parts);
          if (!entries.includes(entry)) throw Error();
          const headers = {
            'Content-Type': asset.type,
            'Content-Security-Policy': policy,
            'Referrer-Policy': 'no-referrer',
            'X-Content-Type-Options': 'nosniff',
            'Cross-Origin-Resource-Policy': asset.document ? 'cross-origin' : 'same-origin',
            'Cache-Control': 'no-store',
            'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), usb=(), payment=()',
          };
          return new Response(data, { headers });
        } catch {
          /* Return a generic error, never a filesystem error. */
        }
      }
      return new Response('无法读取游戏。请在画布编辑器中重新选择本地游戏文件夹。', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    },
  };
}
