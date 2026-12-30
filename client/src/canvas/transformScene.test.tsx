import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SceneRenderer } from './SceneRenderer';
import { validateScene, newSceneElement, groupSceneElements, ungroupScene } from './sceneModel';
import {
  rotatedCanvasBounds,
  sceneWorldBox,
  resizeRotatedCanvasBox,
  snapCanvasBox,
} from './editorGeometry';
import type { CanvasScene } from './scene';
const frame = () => ({
  ...newSceneElement('frame'),
  id: 'html',
  x: 20,
  y: 30,
  width: 30,
  height: 20,
  html: '<p>Hello</p>',
  style: { rotation: 45, opacity: 0.4 },
});
describe('canvas transforms and isolated HTML', () => {
  it('round trips optional transforms without a scene version change', () => {
    const scene: CanvasScene = { version: 1, elements: [frame()] };
    expect(validateScene(JSON.parse(JSON.stringify(scene)))).toEqual(scene);
    const html = renderToStaticMarkup(<SceneRenderer scene={scene} />);
    expect(html).toContain('rotate(45deg)');
    expect(html).toContain('opacity:0.4');
    expect(html).toContain('sandbox=""');
    expect(html).toContain('srcDoc=');
    expect(html).not.toContain('allow-scripts');
    expect(html).toContain('script-src');
  });
  it('rejects HTML on other types, URL/HTML ambiguity and invalid transforms', () => {
    const element = frame();
    for (const value of [
      { ...element, type: 'text' },
      { ...element, url: 'https://example.invalid' },
      { ...element, html: '' },
      { ...element, html: '界'.repeat(11000) },
      { ...element, style: { rotation: 181 } },
      { ...element, style: { rotation: NaN } },
      { ...element, style: { image_fit: 'execute' } },
    ])
      expect(() => validateScene({ version: 1, elements: [value as typeof element] })).toThrow();
  });
  it('renders image stretching through the shared renderer', () => {
    const image = {
      ...newSceneElement('image'),
      url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAOvkFTsAAAAASUVORK5CYII=',
      style: { image_fit: 'fill' as const },
    };
    expect(
      renderToStaticMarkup(<SceneRenderer scene={{ version: 1, elements: [image] }} />),
    ).toContain('object-fit:fill');
  });
  it('uses physical page aspect for rotated bounds and blocks reserved-area trespass', () => {
    const element = {
      ...newSceneElement('shape'),
      id: 's',
      x: 35,
      y: 40,
      width: 10,
      height: 30,
      page_id: 'p',
      style: { rotation: 90 },
    };
    const pages = [{ id: 'p', name: 'P', width: 1000, height: 1000 }];
    const regions = [
      {
        id: 'personal',
        page_id: 'p',
        kind: 'personal' as const,
        locked: false,
        x: 50,
        y: 0,
        width: 50,
        height: 100,
      },
    ];
    expect(() =>
      validateScene({ version: 1, elements: [element], pages, regions, active_page_id: 'p' }),
    ).toThrow();
    const bounds = rotatedCanvasBounds({ x: 20, y: 20, width: 30, height: 20 }, 90, 2);
    expect(bounds.x).toBeCloseTo(30);
    expect(bounds.y).toBeCloseTo(0);
    expect(bounds.width).toBeCloseTo(10);
  });
  it('encloses rotated children when grouping and refuses lossy ungroup', () => {
    const a = {
      ...newSceneElement('shape'),
      id: 'a',
      x: 20,
      y: 30,
      width: 15,
      height: 10,
      style: { rotation: 45 },
    };
    const b = { ...a, id: 'b', x: 50 };
    const grouped = groupSceneElements({ version: 1, elements: [a, b] }, ['a', 'b']);
    const g = grouped.elements.find((n) => n.type === 'group')!;
    expect(g.y).toBeLessThan(a.y);
    expect(validateScene(grouped)).toEqual(grouped);
    g.style.rotation = 10;
    expect(() => ungroupScene(grouped, g.id)).toThrow();
  });
  it('tracks nested rotated hit geometry and inverse resize axes', () => {
    const parent = {
      ...newSceneElement('group'),
      id: 'g',
      x: 20,
      y: 20,
      width: 40,
      height: 40,
      style: { rotation: 90 },
    };
    const child = {
      ...newSceneElement('shape'),
      id: 'c',
      parent_id: 'g',
      x: 0,
      y: 0,
      width: 50,
      height: 50,
      style: { rotation: 15 },
    };
    const b = sceneWorldBox([parent, child], 'c', 1000, 1000);
    expect(b.x).toBeCloseTo(40);
    expect(b.y).toBeCloseTo(20);
    expect(b.rotation).toBe(105);
    const resized = resizeRotatedCanvasBox(
      { x: 30, y: 30, width: 20, height: 20 },
      'e',
      0,
      10,
      90,
      1,
    );
    expect(resized.width).toBeCloseTo(30);
    expect(resized.x).toBeCloseTo(25);
    expect(resized.y).toBeCloseTo(35);
  });
  it('snaps to page and peer anchors in pixel-derived tolerances', () => {
    const box = { x: 19.6, y: 24.8, width: 30, height: 20 };
    const result = snapCanvasBox(box, [{ x: 50, y: 25, width: 10, height: 10 }], 'move', 0.6, 0.3);
    expect(result.box.x).toBeCloseTo(20);
    expect(result.box.y).toBe(25);
    expect(result.guides).toHaveLength(2);
    expect(snapCanvasBox(box, [], 'move', 0.1, 0.1).guides).toHaveLength(0);
  });
});
