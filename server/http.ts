import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, sep } from 'node:path';
import { ApiError } from './store';

const maxBody = 512 * 1024;
const formats: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.avif': 'image/avif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

export function protect(res: ServerResponse) {
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'none'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-src 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "form-action 'none'",
    ].join('; '),
  );
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
}

export function json(res: ServerResponse, value: unknown, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

export function fail(res: ServerResponse, error: unknown) {
  if (res.headersSent) return res.destroy();
  const problem =
    error instanceof ApiError
      ? error
      : new ApiError(500, 'internal_error', '服务暂时不可用，请稍后重试');
  if (problem.status === 401) res.setHeader('WWW-Authenticate', 'Bearer realm="desktop-canvas"');
  if (problem.status === 413) res.setHeader('Connection', 'close');
  json(res, { error: problem.message, code: problem.code }, problem.status);
}

export function notFound(): never {
  throw new ApiError(404, 'not_found', '未找到请求的资源');
}

export function methodNotAllowed(res: ServerResponse, allow: string): never {
  res.setHeader('Allow', allow);
  throw new ApiError(405, 'method_not_allowed', '不支持此请求方法');
}

export async function body(req: IncomingMessage, allowed: string[]) {
  if (
    req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
    ![undefined, 'identity'].includes(req.headers['content-encoding'])
  ) {
    throw new ApiError(415, 'unsupported_media_type', '请发送未压缩的 JSON 数据');
  }
  const tooLarge = new ApiError(413, 'payload_too_large', '请求内容超过 512 KiB');
  if (Number(req.headers['content-length']) > maxBody) throw tooLarge;
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBody) throw tooLarge;
    chunks.push(chunk);
  }
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new ApiError(400, 'invalid_json', 'JSON 格式错误');
  }
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !allowed.includes(k))
  ) {
    throw new ApiError(400, 'invalid_body', '请求字段无效');
  }
  return value as Record<string, unknown>;
}

export async function staticFile(root: string, pathname: string, res: ServerResponse) {
  const name = pathname === '/' ? 'index.html' : pathname.slice(1);
  const mime = formats[extname(name)];
  if (
    !mime ||
    !/^[a-zA-Z0-9_./-]+$/.test(name) ||
    name.split('/').some((s) => !s || s.startsWith('.'))
  )
    notFound();
  try {
    const base = await realpath(root);
    const path = await realpath(join(base, name));
    const rel = relative(base, path);
    if (isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep)) notFound();
    const file = await readFile(path);
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-cache' });
    res.end(file);
  } catch (error) {
    if (['ENOENT', 'EISDIR', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? ''))
      notFound();
    throw error;
  }
}
