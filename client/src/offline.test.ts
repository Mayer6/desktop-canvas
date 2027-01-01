import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import type { CanvasDoc, DisplayState, Preset } from './api';
import { offlineRequest as request } from './offline';

const draft = { name: '  本机画布  ', scene: { version: 1, elements: [] } };
async function save(data: unknown = draft): Promise<CanvasDoc> {
  return (await request<CanvasDoc>('canvases', 'POST', data))!.body;
}
async function list() {
  return (await request<{ canvases: CanvasDoc[] }>('canvases', 'GET'))!.body.canvases;
}
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal(
    'fetch',
    vi.fn(() => {
      throw new Error('Unexpected network request');
    }),
  );
});
afterEach(() => {
  expect(fetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

test('all bundled scenes can be edited without fetching any resources', async () => {
  const { presets } = (await request<{ presets: Preset[] }>('presets', 'GET'))!.body;
  expect(presets.length).toBeGreaterThanOrEqual(8);
  for (const { name, scene } of presets) {
    const saved = await save({ name, scene });
    expect(saved).toMatchObject({ name, scene, revision: 1 });
  }
  expect(await list()).toHaveLength(presets.length);
  presets[0].scene.elements.length = 0;
  const again = (await request<{ presets: Preset[] }>('presets', 'GET'))!.body.presets;
  expect(again[0].scene.elements.length).toBeGreaterThan(0);
});

test('publishing is atomic and retains the last snapshot across draft updates and deletion', async () => {
  const initial = await request<DisplayState>('display', 'GET');
  expect(initial?.body.canvas).toBeNull();
  const first = await save();
  expect(first.name).toBe('本机画布');
  const path = 'canvases/' + first.id;
  const snapshot = { id: first.id, revision: first.revision };
  await request('display', 'POST', snapshot);
  const current = await request<DisplayState>('display', 'GET', undefined, initial?.etag);
  expect(current?.body.canvas).toEqual(first);
  const second = (await request<CanvasDoc>(path, 'PUT', { ...draft, name: '新版', revision: 1 }))!
    .body;
  expect(second.revision).toBe(2);
  await expect(request('display', 'POST', snapshot)).rejects.toMatchObject({
    status: 409,
    code: 'revision_conflict',
  });
  await expect(request(path + '?revision=1', 'DELETE')).rejects.toMatchObject({
    status: 409,
    code: 'revision_conflict',
  });
  await request(path + '?revision=2', 'DELETE');
  await expect(request(path + '?revision=2', 'DELETE')).rejects.toMatchObject({ status: 404 });
  expect(await list()).toEqual([]);
  expect(await request('display', 'GET', undefined, current?.etag)).toBeNull();
  expect((await request<DisplayState>('display', 'GET'))?.body.canvas).toEqual(first);
  await request('display', 'DELETE');
  expect(
    (await request<DisplayState>('display', 'GET', undefined, current?.etag))?.body.canvas,
  ).toBeNull();
});

test('a competing window cannot overwrite an edit using a stale revision', async () => {
  const doc = await save();
  const concurrent = await Promise.allSettled(
    ['甲', '乙'].map((name) =>
      request('canvases/' + doc.id, 'PUT', { ...draft, name, revision: 1 }),
    ),
  );
  expect(concurrent.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  expect(concurrent.find((r) => r.status === 'rejected')).toMatchObject({
    reason: { status: 409, code: 'revision_conflict' },
  });
  expect((await list())[0]?.revision).toBe(2);
});

test('a full library can still save edits and free space', async () => {
  const docs = await Promise.all(Array.from({ length: 256 }, () => save()));
  await expect(save()).rejects.toMatchObject({ status: 409, code: 'library_full' });
  const id = docs[0].id;
  await request('canvases/' + id, 'PUT', { ...draft, revision: 1 });
  await request('canvases/' + id + '?revision=2', 'DELETE');
  await save();
  expect(await list()).toHaveLength(256);
});

test('invalid content, names and revisions are rejected without changing stored data', async () => {
  await expect(save({ ...draft, name: '  ' })).rejects.toMatchObject({ code: 'invalid_name' });
  await expect(save({ ...draft, name: 'A'.repeat(121) })).rejects.toMatchObject({
    code: 'invalid_name',
  });
  await expect(save({ ...draft, scene: { version: 2, elements: [] } })).rejects.toMatchObject({
    code: 'invalid_scene',
  });
  const doc = await save();
  const path = 'canvases/' + doc.id;
  await expect(request(path, 'PUT', { ...draft, revision: 1, scene: null })).rejects.toMatchObject({
    code: 'invalid_scene',
  });
  await expect(request(path + '?revision=0', 'DELETE')).rejects.toMatchObject({ status: 400 });
  await expect(request(path, 'PUT', { ...draft, revision: 1.3 })).rejects.toMatchObject({
    code: 'invalid_revision',
  });
  expect(await list()).toEqual([doc]);
});

test('blocked or exhausted storage cannot silently succeed', async () => {
  vi.stubGlobal('indexedDB', undefined);
  await expect(save()).rejects.toMatchObject({ status: 503, code: 'storage_unavailable' });
  vi.stubGlobal('indexedDB', {
    open() {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    },
  });
  await expect(save()).rejects.toMatchObject({ status: 507, code: 'storage_full' });
});
