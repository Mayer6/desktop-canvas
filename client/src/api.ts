import { standalone } from './edition';
import type { CanvasScene } from './canvas/scene';
import { validateScene } from './canvas/sceneModel';

export type Preset = { id: string; kind: string; name: string; note: string; scene: CanvasScene };
export type CanvasDoc = {
  id: string;
  name: string;
  revision: number;
  updatedAt: string;
  scene: CanvasScene;
};
export type Source = Preset | CanvasDoc;
export type Content = Pick<CanvasDoc, 'scene' | 'name'>;
export type DisplayState = { canvas: CanvasDoc | null };
export type Mode = 'viewer' | 'admin';
type Host = {
  mode: 'editor' | 'window' | 'wallpaper';
  remote: boolean;
  webview?: unknown;
  readDisplay: () => Promise<DisplayState>;
  openDisplay: (mode: 'window' | 'wallpaper') => Promise<void>;
  openEditor: () => Promise<void>;
  saveScene: (name: string, json: string) => Promise<boolean>;
  closeDisplay: () => Promise<void>;
};
export const host = (window as Window & { desktopCanvas?: Host }).desktopCanvas;
export const isDoc = (item: Source): item is CanvasDoc => 'revision' in item;
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}
export function message(error: unknown) {
  return error instanceof Error ? error.message : '操作失败，请重试';
}
const sessionKey = (role: Mode) => 'desktop-canvas.' + role;
export function token(role: Mode) {
  if (standalone) return '';
  return sessionStorage.getItem(sessionKey(role)) ?? '';
}
export function setToken(role: Mode, value: string) {
  if (standalone) return;
  if (value) sessionStorage.setItem(sessionKey(role), value);
  else sessionStorage.removeItem(sessionKey(role));
}

async function request<T>(
  path: string,
  method = 'GET',
  data?: unknown,
  access = token('admin'),
  options?: { etag?: string; signal?: AbortSignal },
): Promise<{ body: T; etag?: string } | null> {
  if (standalone) {
    const { offlineRequest } = await import('./offline');
    try {
      return await offlineRequest<T>(path, method, data, options?.etag);
    } catch (err) {
      const issue = err as Error & { status?: number; code?: string };
      throw new ApiError(issue.message || '本机存储操作失败', issue.status ?? 500, issue.code);
    }
  }
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (access) headers.Authorization = 'Bearer ' + access;
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  if (options?.etag) headers['If-None-Match'] = options.etag;
  let res;
  try {
    res = await fetch('/api/' + path, {
      method,
      headers,
      body: data === undefined ? undefined : JSON.stringify(data),
      signal: options?.signal ?? AbortSignal.timeout(12000),
      cache: 'no-store',
      redirect: 'error',
      credentials: 'omit',
    });
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    throw new ApiError('无法连接画布服务，请检查网络和服务状态。', 0);
  }
  if (res.status === 304) return null;
  const body = res.status === 204 ? undefined : await res.json().catch(() => null);
  if (!res.ok)
    throw new ApiError(
      typeof body?.error === 'string' ? body.error : '服务请求失败，请稍后重试。',
      res.status,
      body?.code,
    );
  if (body === null) throw new ApiError('服务返回的内容不完整，请检查服务版本。', 502);
  return { body: body as T, etag: res.headers.get('etag') ?? undefined };
}

async function json<T>(path: string, method?: string, data?: unknown, access?: string) {
  const result = await request<T>(path, method, data, access);
  if (!result) throw new ApiError('未收到服务器数据。', 502);
  return result.body;
}

export const api = {
  async library(access?: string) {
    const [{ presets }, { canvases }, { canvas }] = await Promise.all([
      json<{ presets: Preset[] }>('presets', 'GET', undefined, ''),
      json<{ canvases: CanvasDoc[] }>('canvases', 'GET', undefined, access),
      json<DisplayState>('display', 'GET', undefined, access),
    ]);
    return { presets, canvases, canvas };
  },
  save: (draft: Content, original?: CanvasDoc) => {
    const data = { name: draft.name.trim(), scene: validateScene(draft.scene) };
    return original
      ? json<CanvasDoc>('canvases/' + encodeURIComponent(original.id), 'PUT', {
          ...data,
          revision: original.revision,
        })
      : json<CanvasDoc>('canvases', 'POST', data);
  },
  remove: (doc: CanvasDoc) =>
    json<void>('canvases/' + encodeURIComponent(doc.id) + '?revision=' + doc.revision, 'DELETE'),
  publish: (doc: CanvasDoc) =>
    json<DisplayState>('display', 'POST', { id: doc.id, revision: doc.revision }),
  stop: () => json<DisplayState>('display', 'DELETE'),
  async display(etag?: string, signal?: AbortSignal, access?: string) {
    const reply = host?.remote
      ? { body: await host.readDisplay(), etag: undefined }
      : await request<DisplayState>('display', 'GET', undefined, access ?? token('viewer'), {
          etag,
          signal,
        });
    if (!reply) return null;
    const { canvas } = reply.body;
    if (canvas !== null) {
      if (
        typeof canvas.name !== 'string' ||
        typeof canvas.id !== 'string' ||
        !Number.isSafeInteger(canvas.revision)
      )
        throw new Error('播放数据格式错误');
      validateScene(canvas.scene);
    }
    return reply;
  },
};
export async function downloadScene(draft: Content) {
  const json = JSON.stringify(validateScene(draft.scene), null, 2) + '\n';
  if (host) return host.saveScene(draft.name, json);
  const file = new Blob([json], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = (draft.name.trim().replace(/[\\/:*?"<>|]/g, '-') || '画布') + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export async function importScene(file: File): Promise<Content> {
  if (file.size > 1024 * 1024) throw new Error('请选择 1 MB 以内的 JSON 文件。');
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('无法解析文件，请选择画布 JSON。');
  }
  if (
    !standalone &&
    Array.isArray((data?.scene ?? data)?.elements) &&
    (data.scene ?? data).elements.some((el: { type?: string } | null) => el?.type === 'web_game')
  )
    throw new Error('游戏画布仅可导入单机版。');
  try {
    const scene = validateScene(data?.scene ?? data);
    return {
      name: Array.from(
        (typeof data?.name === 'string' ? data.name : file.name.replace(/\.json$/i, '')).trim() ||
          '导入画布',
      )
        .slice(0, 120)
        .join(''),
      scene,
    };
  } catch {
    throw new Error('画布内容不受支持，请检查版本、组件和资源大小。');
  }
}
