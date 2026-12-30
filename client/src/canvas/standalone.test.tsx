import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SceneRenderer } from './SceneRenderer';
import { isCanvasImage, maxImageBytes } from './image';
import { newSceneElement, validateScene, componentTypes } from './sceneModel';
import type { CanvasElement, CanvasScene } from './scene';
import { catalogItems, catalogElement, typeIcons } from './editor/insertCatalog';
import { copyElements, readClipboard, insertElement } from './editor/sceneOps';
import { rasterScale } from './widgets/util';
import { DeskBus } from './widgets/bus';

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAOvkFTsAAAAASUVORK5CYII=';
const empty: CanvasScene = { version: 1, elements: [] };
const scene = (node: CanvasElement) => ({ ...empty, elements: [node] });

describe('standalone canvas boundaries', () => {
  it('exposes only components with portable, valid initial values or local image input', () => {
    for (const type of componentTypes) expect(typeIcons[type], type).toBeTruthy();
    for (const item of catalogItems) {
      const node = catalogElement(item, { width: 1920, height: 1080 });
      if (node.type === 'image') node.url = png;
      const doc = insertElement(empty, node, { x: 50, y: 50 });
      expect(() => validateScene(doc), item.key).not.toThrow();
    }
  });

  it('accepts local PNG bytes in a portable scene and clipboard', () => {
    const node = { ...newSceneElement('image'), url: png };
    expect(isCanvasImage(png)).toBe(true);
    expect(validateScene(scene(node))).toEqual(scene(node));
    const data = copyElements(scene(node), [node.id], { width: 1920, height: 1080 })!;
    expect(readClipboard(JSON.stringify(data))?.elements[0]?.url).toBe(png);
    data.elements[0].url = 'file:///blocked.png';
    expect(readClipboard(JSON.stringify(data))).toBeNull();
  });

  it.each([
    'https://example.invalid/pixel.png',
    'file:///blocked.png',
    'blob:null/blocked',
    'data:image/svg+xml;base64,PHN2Zy8+',
    'data:image/png;base64,PHN2Zy8+',
    'data:image/jpeg;base64,AA==',
    'data:image/webp;base64,AA==',
    'data:image/gif;base64,AA==',
  ])('rejects nonportable or invalid images: %s', (url) => {
    const candidate = scene({ ...newSceneElement('image'), url });
    expect(isCanvasImage(url)).toBe(false);
    expect(() => validateScene(candidate)).toThrow();
    expect(renderToStaticMarkup(<SceneRenderer scene={candidate} />)).not.toContain('<img');
  });

  it('rejects oversized data or oversized raster dimensions', () => {
    expect(isCanvasImage('data:image/png;base64,' + 'A'.repeat(maxImageBytes * 2))).toBe(false);
    const bytes = Buffer.from(png.split(',')[1], 'base64');
    bytes.writeUInt32BE(50000, 16);
    expect(isCanvasImage('data:image/png;base64,' + bytes.toString('base64'))).toBe(false);
  });

  it('renders static frames with no script, navigation or network permissions', () => {
    const node = { ...newSceneElement('frame'), html: '<h2>Hello</h2><script>void 0</script>' };
    const markup = renderToStaticMarkup(<SceneRenderer scene={scene(node)} interactive />);
    expect(markup).toContain('sandbox=""');
    expect(markup).not.toContain('allow-scripts');
    expect(markup).not.toContain('allow-same-origin');
    expect(markup).not.toContain('<script>');
    expect(() => validateScene(scene({ ...node, url: 'https://example.invalid' }))).toThrow();
    expect(() =>
      validateScene(scene({ ...node, html: undefined, url: 'https://example.invalid' })),
    ).toThrow();
  });

  it.each([
    { id: 'constructor' },
    { id: undefined },
    { id: 34 },
    { parent_id: false },
    { name: 42 },
    { style: [] },
    { bindings: { color: ['device.hostname'] } },
    { required: 'false' },
    { data: { chat: 'unavailable' } },
    { options: {} },
    { type: 'list', data: [{ text: 'nested value' }] },
    { type: 'table', data: [{ x: { nested: 1 } }] },
    { type: 'table', columns: [{ field: 'value', label: 1 }] },
    { type: 'chart', data: [{ label: 'count', value: -1 }] },
    { type: 'progress', data: 101 },
    { type: 'device_view' },
    { type: 'cg_character' },
  ])('rejects unsupported element data %j', (overrides) => {
    const node = { ...newSceneElement('text'), ...overrides } as CanvasElement;
    expect(() => validateScene(scene(node))).toThrow();
  });

  it('caps animated bitmap sizes while retaining the document coordinate system', () => {
    expect(rasterScale(1920, 1080, 0.5, 3)).toBe(0.5);
    const stride = 16384 * rasterScale(16384, 16384, 2, 100);
    expect(stride).toBeLessThanOrEqual(4096);
    expect(stride * stride * 100).toBeLessThanOrEqual(24_000_001);
  });

  it('keeps preview metrics isolated from the desktop bridge', () => {
    vi.useFakeTimers();
    const postMessage = vi.fn();
    let receive: ((event: { data: unknown }) => void) | undefined;
    const webview = {
      postMessage,
      addEventListener: (_name: string, listener: typeof receive) => {
        receive = listener;
      },
    };
    vi.stubGlobal('window', { desktopCanvas: { webview } });
    try {
      const preview = new DeskBus(true);
      expect(postMessage).not.toHaveBeenCalled();
      expect(preview.hist.cpu).toHaveLength(120);
      const live = new DeskBus(false);
      expect(postMessage).toHaveBeenCalledWith({ type: 'cd-desk-ready' });
      expect(live.metrics).toBeNull();
      receive?.({ data: { type: 'cd-desk-metrics', metrics: { cpu: { total: 72 } } } });
      expect(live.metrics?.cpu?.total).toBe(72);
      expect(preview.metrics?.cpu?.total).not.toBe(72);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
