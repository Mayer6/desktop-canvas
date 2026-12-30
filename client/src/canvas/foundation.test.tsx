import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SceneRenderer } from './SceneRenderer';
import { canvasElement } from '../wallpaperModel';
import {
  canvasScene,
  sceneSavePayload,
  addScenePage,
  groupSceneElements,
  ungroupScene,
  copySceneElements,
  validateScene,
  newSceneElement,
  reorderSceneLayer,
} from './sceneModel';
import { existingSceneVariables } from './externalVariables';
import type { CanvasScene, CanvasVariables } from './scene';
const now = Date.parse('2026-11-15T00:00:00Z');
describe('rich canvas foundation', () => {
  it('round trips an existing layout without changing ids/geometry into the save envelope', () => {
    const element = { ...canvasElement('old', 'text'), text: 'legacy', x: 64.1, y: 5.52 };
    const scene = canvasScene({ elements: [element] });
    const saved = sceneSavePayload(' old ', scene);
    expect(saved.name).toBe('old');
    expect(saved.scene.elements[0]).toMatchObject({
      id: 'old',
      x: 64.1,
      y: 5.52,
      width: 30,
      height: 20,
      style: { font_size: 32, color: '#ffffff' },
    });
    expect(canvasScene({ elements: [], scene: JSON.parse(JSON.stringify(saved.scene)) })).toEqual(
      scene,
    );
  });
  it('keeps grouping geometry and subtree copying lossless', () => {
    const a = { ...newSceneElement('text'), id: 'a', x: 10, y: 10, width: 20, height: 20 },
      b = { ...a, id: 'b', x: 40 };
    const base: CanvasScene = { version: 1, elements: [a, b] };
    const grouped = groupSceneElements(base, ['a', 'b']);
    const group = grouped.elements.find((e) => e.type === 'group')!;
    expect(group).toMatchObject({ x: 10, y: 10, width: 50, height: 20 });
    const copied = copySceneElements(grouped, [group.id]);
    expect(copied.elements).toHaveLength(6);
    expect(validateScene(copied)).toBeTruthy();
    expect(ungroupScene(grouped, group.id).elements).toEqual(
      base.elements.map((e) => ({ ...e, parent_id: undefined })),
    );
    const withSibling = { ...grouped, elements: [...grouped.elements, { ...a, id: 'sibling' }] };
    const reordered = reorderSceneLayer(withSibling, group.id, 1);
    expect(reordered.elements.filter((e) => !e.parent_id).map((e) => e.id)).toEqual([
      'sibling',
      group.id,
    ]);
  });
  it('validates pages, reserved geometry and public locks', () => {
    const scene = addScenePage({ version: 1, elements: [] });
    expect(scene.pages).toHaveLength(2);
    expect(validateScene(scene)).toEqual(scene);
    scene.regions = [
      {
        id: 'public',
        page_id: scene.active_page_id!,
        kind: 'public',
        locked: true,
        x: 0,
        y: 0,
        width: 50,
        height: 100,
      },
      {
        id: 'personal',
        page_id: scene.active_page_id!,
        kind: 'personal',
        locked: false,
        x: 50,
        y: 0,
        width: 50,
        height: 100,
      },
    ];
    scene.elements = [
      { ...newSceneElement('memo', scene.active_page_id, scene.regions[1]), id: 'memo' },
    ];
    expect(validateScene(scene)).toBeTruthy();
    expect(() =>
      validateScene({ ...scene, regions: scene.regions!.map((r) => ({ ...r, locked: false })) }),
    ).toThrow();
    expect(() =>
      validateScene({ ...scene, elements: scene.elements.map((e) => ({ ...e, x: 49 })) }),
    ).toThrow();
  });
  it('renders only the selected page, real projected todos, expired values unavailable and no fake media', () => {
    const scene: CanvasScene = {
      version: 1,
      pages: [
        { id: 'one', name: 'One', width: 1920, height: 1080 },
        { id: 'two', name: 'Two', width: 800, height: 600 },
      ],
      active_page_id: 'one',
      elements: [
        { ...newSceneElement('todo', 'one'), bindings: { rows: 'api.workspace.todos' } },
        { ...newSceneElement('text', 'two'), text: 'hidden-page' },
      ],
    };
    const variables: CanvasVariables = {
      'api.workspace.todos': {
        state: 'available',
        value: ['Authorized work'],
        observed_at: new Date(now).toISOString(),
        expires_at: new Date(now + 30000).toISOString(),
      },
    };
    const html = renderToStaticMarkup(
      <SceneRenderer scene={scene} variables={variables} now={now} />,
    );
    expect(html).toContain('Authorized work');
    expect(html).not.toContain('hidden-page');
    expect(html).not.toContain('<video');
    expect(
      renderToStaticMarkup(<SceneRenderer scene={scene} variables={variables} now={now + 40000} />),
    ).not.toContain('Authorized work');
    expect(existingSceneVariables(variables, now + 40000)).toEqual({});
  });
});
