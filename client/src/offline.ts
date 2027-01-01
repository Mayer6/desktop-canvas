// This module is only loaded by the offline build. All scenes are bundled at
// build time, including when the application is opened directly from disk.
import index from '../../presets/index.json';
import type { CanvasDoc, Content, Preset } from './api';
import type { CanvasScene } from './canvas/scene';
import { validateScene } from './canvas/sceneModel';

const files = import.meta.glob<CanvasScene>('../../presets/scenes/*.json', {
  eager: true,
  import: 'default',
});
const databaseName = 'desktop-canvas-offline';
const maxDrafts = 256;

class OfflineError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function checkedScene(value: unknown): CanvasScene {
  try {
    return validateScene(value as CanvasScene);
  } catch {
    throw new OfflineError(400, 'invalid_scene', '画布内容不符合场景格式或超过大小限制');
  }
}

function draft(data: unknown): Content {
  const { name, scene } = (data ?? {}) as Partial<Content>;
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    [...name.trim()].length > 120 ||
    /\p{Cc}/u.test(name)
  )
    throw new OfflineError(400, 'invalid_name', '画布名称应包含 1 至 120 个可显示字符');
  return { name: name.trim(), scene: checkedScene(scene) };
}

function presets(): Preset[] {
  return index.map(({ id, name, kind, note, file }) => ({
    id,
    name,
    kind,
    note,
    scene: checkedScene(files['../../presets/' + file]),
  }));
}

function storageError(error: unknown) {
  if (error instanceof OfflineError) return error;
  if ((error as { name?: string } | null)?.name === 'QuotaExceededError')
    return new OfflineError(507, 'storage_full', '本机存储空间不足，请先导出并删除不用的画布。');
  return new OfflineError(
    503,
    'storage_unavailable',
    '无法访问本机画布库。请允许浏览器使用本地存储，或在常规窗口中使用支持 IndexedDB 的浏览器打开。',
  );
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(databaseName, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('drafts', { keyPath: 'id' });
      req.result.createObjectStore('display');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function read<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// A revision check and its update share a single read/write transaction,
// so another open window can never replace a newer draft with an old copy.
async function transaction<T>(
  stores: string[],
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction) => Promise<T>,
): Promise<T> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(stores, mode);
    const committed = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    try {
      const [result] = await Promise.all([run(tx), committed]);
      return result;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        /* May already have been aborted by IndexedDB. */
      }
      throw error;
    }
  } finally {
    db.close();
  }
}

function checkRevision(doc: CanvasDoc | undefined, revision: unknown): CanvasDoc {
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1)
    throw new OfflineError(400, 'invalid_revision', '需要有效的画布版本号');
  if (!doc) throw new OfflineError(404, 'not_found', '画布不存在或已被删除');
  if (doc.revision !== revision)
    throw new OfflineError(
      409,
      'revision_conflict',
      '画布已在其他窗口更新，请先保留本地修改再重新加载',
    );
  return doc;
}

type Reply = { body: unknown; etag?: string } | null;

async function route(path: string, method: string, data: unknown, etag?: string): Promise<Reply> {
  if (path === 'health' && method === 'GET') return { body: { ok: true, authRequired: false } };
  if (path === 'presets' && method === 'GET') return { body: { presets: presets() } };
  if (path === 'canvases' && method === 'GET') {
    return transaction(['drafts'], 'readonly', async (tx) => {
      const docs = await read<CanvasDoc[]>(tx.objectStore('drafts').getAll());
      const canvases = docs
        .map((doc) => ({ ...doc, scene: checkedScene(doc.scene) }))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return { body: { canvases } };
    });
  }
  if (path === 'canvases' && method === 'POST') {
    const content = draft(data);
    return transaction(['drafts'], 'readwrite', async (tx) => {
      const store = tx.objectStore('drafts');
      if ((await read(store.count())) >= maxDrafts)
        throw new OfflineError(409, 'library_full', '画布库已满，请先导出并删除不用的画布');
      const doc = {
        ...content,
        id: crypto.randomUUID(),
        revision: 1,
        updatedAt: new Date().toISOString(),
      };
      await read(store.add(doc));
      return { body: doc };
    });
  }
  const item = /^canvases\/([0-9a-f-]{36})(?:\?(.*))?$/.exec(path);
  if (item && (method === 'PUT' || method === 'DELETE')) {
    const revision =
      method === 'DELETE'
        ? Number(/^revision=([1-9]\d*)$/.exec(item[2])?.[1])
        : (data as Partial<CanvasDoc> | null)?.revision;
    return transaction(['drafts'], 'readwrite', async (tx) => {
      const store = tx.objectStore('drafts');
      const doc = checkRevision(await read(store.get(item[1])), revision);
      if (method === 'DELETE') {
        await read(store.delete(doc.id));
        return { body: undefined };
      }
      const next = {
        ...draft(data),
        id: doc.id,
        revision: doc.revision + 1,
        updatedAt: new Date().toISOString(),
      };
      await read(store.put(next));
      return { body: next };
    });
  }
  if (path === 'display') {
    if (method === 'GET') {
      return transaction(['display'], 'readonly', async (tx) => {
        const canvas: CanvasDoc | null =
          (await read(tx.objectStore('display').get('current'))) ?? null;
        const tag = canvas ? '"' + canvas.id + ':' + canvas.revision + '"' : '"idle"';
        if (etag === tag) return null;
        if (canvas) canvas.scene = checkedScene(canvas.scene);
        return { body: { canvas }, etag: tag };
      });
    }
    if (method === 'POST') {
      const { id, revision } = (data ?? {}) as Partial<CanvasDoc>;
      if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id))
        throw new OfflineError(400, 'invalid_id', '请选择保存过的画布');
      return transaction(['drafts', 'display'], 'readwrite', async (tx) => {
        const canvas = checkRevision(await read(tx.objectStore('drafts').get(id)), revision);
        canvas.scene = checkedScene(canvas.scene);
        // Store a snapshot, never a pointer into the editable library.
        await read(tx.objectStore('display').put(canvas, 'current'));
        return { body: { canvas } };
      });
    }
    if (method === 'DELETE') {
      return transaction(['display'], 'readwrite', async (tx) => {
        await read(tx.objectStore('display').delete('current'));
        return { body: { canvas: null } };
      });
    }
  }
  throw new OfflineError(404, 'not_found', '未找到本机画布资源');
}

export async function offlineRequest<T>(
  path: string,
  method: string,
  data?: unknown,
  etag?: string,
): Promise<{ body: T; etag?: string } | null> {
  try {
    return (await route(path, method, data, etag)) as { body: T; etag?: string } | null;
  } catch (err) {
    throw storageError(err);
  }
}
