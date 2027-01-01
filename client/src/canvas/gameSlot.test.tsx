import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { newSceneElement, validateScene } from './sceneModel';
import { SceneRenderer } from './SceneRenderer';
import { catalogElement, findCatalogItem, insertLabel } from './editor/insertCatalog';
import { copyElements, insertElement, readClipboard, elementLabel } from './editor/sceneOps';
import { gameSlots } from './gameSlot';
import type { CanvasScene } from './scene';

vi.mock('../edition', () => ({ standalone: true }));
vi.mock('../GameFrame', () => ({
  GameFrame: ({ slot }: { slot: string }) => <div data-mounted-slot={slot} />,
}));

const doc = (data: unknown): CanvasScene => ({
  version: 1,
  elements: [{ ...newSceneElement('web_game'), data }],
});

describe('offline game slot references', () => {
  it('creates a movable standalone layer with only a slot reference', () => {
    const item = findCatalogItem('web_game')!;
    expect(insertLabel(item)).toBe('插入网页游戏');
    const page = { width: 1920, height: 1080 };
    const node = catalogElement(item, page);
    expect(node.data).toEqual({ slot: '1' });
    const scene = insertElement({ version: 1, elements: [] }, node, { x: 50, y: 50 });
    expect(scene.elements[0]).toMatchObject({
      type: 'web_game',
      x: 25,
      y: 25,
      width: 50,
      height: 50,
    });
    expect(elementLabel(scene.elements[0])).toContain('插槽 1');
    const clipboard = copyElements(scene, [node.id], page);
    expect(readClipboard(JSON.stringify(clipboard))?.elements[0].data).toEqual({ slot: '1' });
    expect(validateScene(scene)).toEqual(scene);
  });

  it.each(gameSlots)('only mounts slot %s during interactive playback', (slot) => {
    const scene = validateScene(doc({ slot }));
    const editing = renderToStaticMarkup(<SceneRenderer scene={scene} />);
    expect(editing).toContain('网页游戏 · 插槽 ' + slot);
    expect(editing).not.toContain('data-mounted-slot');
    const playback = renderToStaticMarkup(<SceneRenderer scene={scene} interactive />);
    expect(playback).toContain('data-mounted-slot="' + slot + '"');
  });

  it.each([
    null,
    undefined,
    {},
    [],
    { slot: 1 },
    { slot: '0' },
    { slot: '9' },
    { slot: '02' },
    { slot: '1 ' },
    { slot: '1\n' },
    { slot: ['4'] },
    { slot: '1', url: 'example' },
    { slot: '8', path: 'example' },
    { slot: '1', html: 'example' },
  ])('rejects invalid data %j', (data) => {
    const scene = doc(data);
    expect(() => validateScene(scene)).toThrow();
    expect(renderToStaticMarkup(<SceneRenderer scene={scene} interactive />)).not.toContain(
      'data-mounted-slot',
    );
  });
  it.each(['url', 'html', 'text', 'source_token', 'bindings', 'action_id', 'columns', 'options'])(
    'does not use %s to store the game or resolve its source',
    (field) => {
      const scene = doc({ slot: '1' });
      Object.assign(scene.elements[0], { [field]: 'example' });
      expect(() => validateScene(scene)).toThrow();
    },
  );
});
