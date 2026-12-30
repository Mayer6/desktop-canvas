import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';
import { ApiError } from './store';

export interface AccessOptions {
  host?: string;
  port?: number;
  publicOrigin?: string;
  adminToken?: string;
  viewerToken?: string;
}

export function authority(host: string, port: number) {
  return (isIP(host) === 6 ? `[${host}]` : host) + (port === 80 ? '' : `:${port}`);
}

function matches(value: Buffer, expected: Buffer) {
  return value.length === expected.length && timingSafeEqual(value, expected);
}

export function accessPolicy(options: AccessOptions) {
  const host = options.host === 'localhost' ? '127.0.0.1' : (options.host ?? '127.0.0.1');
  const port = options.port ?? 4310;
  if (!isIP(host) || !Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error('请使用有效的监听 IP 和端口');
  const local = host === '127.0.0.1' || host === '::1';
  const admin = options.adminToken ?? '';
  const viewer = options.viewerToken ?? '';
  if ((!local || options.publicOrigin || viewer) && !admin)
    throw new Error('远程访问或启用播放令牌时必须设置 CANVAS_ADMIN_TOKEN');
  for (const value of [admin, viewer]) {
    if (value && !/^[A-Za-z0-9_-]{32,256}$/.test(value))
      throw new Error('令牌需要 32 至 256 个随机的 base64url 字符');
  }
  if (admin && admin === viewer) throw new Error('管理令牌与播放令牌必须不同');
  const adminBytes = Buffer.from(admin);
  const viewerBytes = Buffer.from(viewer);

  let gateway: URL | undefined;
  if (options.publicOrigin) {
    gateway = URL.parse(options.publicOrigin) ?? undefined;
    if (!gateway || gateway.protocol !== 'https:' || gateway.origin !== options.publicOrigin)
      throw new Error('CANVAS_ORIGIN 需要 HTTPS 来源，不带路径或末尾斜杠');
  }

  function checkOrigin(req: IncomingMessage, api: boolean) {
    // Compare to the socket's actual destination, never forwarded headers.
    // This also protects an unauthenticated loopback server from DNS rebinding.
    const destination = authority(req.socket.localAddress!, req.socket.localPort!);
    const incoming = req.headers.host?.toLowerCase();
    const loopbackAlias = local && incoming === authority('localhost', req.socket.localPort!);
    const direct = incoming === destination || loopbackAlias;
    const origin =
      gateway && gateway.host === incoming ? gateway.origin : direct ? `http://${incoming}` : null;
    const site = req.headers['sec-fetch-site'];
    if (
      !origin ||
      req.headersDistinct.host?.length !== 1 ||
      (req.headers.origin !== undefined && req.headers.origin !== origin) ||
      (api && (site === 'cross-site' || site === 'same-site'))
    ) {
      throw new ApiError(403, 'invalid_origin', '请求来源与画布服务地址不符');
    }
  }

  function authorize(req: IncomingMessage, allowViewer: boolean) {
    if (!admin) return;
    const token = /^Bearer ([A-Za-z0-9_-]+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (token && req.headersDistinct.authorization?.length === 1) {
      const bytes = Buffer.from(token);
      if (matches(bytes, adminBytes)) return;
      if (viewer && matches(bytes, viewerBytes)) {
        if (allowViewer) return;
        throw new ApiError(403, 'read_only', '播放令牌仅能读取已发布的画布');
      }
    }
    throw new ApiError(401, 'unauthorized', '请提供有效的访问令牌');
  }

  return { host, port, authRequired: Boolean(admin), checkOrigin, authorize };
}
