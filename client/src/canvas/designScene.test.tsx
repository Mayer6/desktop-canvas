import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SceneRenderer } from './SceneRenderer';
import { newSceneElement, validateScene } from './sceneModel';
import type { CanvasElement, CanvasScene } from './scene';

const card = (
  style: CanvasElement['style'] = {},
  extra: Partial<CanvasElement> = {},
): CanvasScene => ({
  version: 1,
  pages: [{ id: 'p', name: '页', width: 1920, height: 1080, background: '#0f172a' }],
  active_page_id: 'p',
  elements: [
    {
      ...newSceneElement('text'),
      id: 'card',
      page_id: 'p',
      text: '你好',
      name: '主标题',
      style: {
        font_family: 'kai',
        italic: true,
        line_height: 1.5,
        letter_spacing: 2,
        border_style: 'dashed',
        border_width: 2,
        border_color: '#ffffff',
        backdrop_blur: 12,
        shadow: { x: 0, y: 8, blur: 24, color: '#00000066' },
        gradient: { from: '#2563eb', to: '#9333ea', angle: 135 },
        ...style,
      },
      ...extra,
    },
  ],
});

describe('designer scene fields', () => {
  it('validates and round trips layer, page and style fields', () => {
    const scene = card();
    expect(validateScene(JSON.parse(JSON.stringify(scene)))).toEqual(scene);
    expect(validateScene(card({}, { locked: true, hidden: true }))).toBeTruthy();
  });

  it('rejects out-of-contract design values', () => {
    for (const style of [
      { font_family: 'Comic Sans' },
      { line_height: 0.2 },
      { letter_spacing: 101 },
      { border_style: 'double' },
      { backdrop_blur: -1 },
      { shadow: { x: 0, y: 0, blur: 0, color: 'red' } },
      { shadow: { x: 0, y: 0, blur: 0, color: '#000000', spread: 2 } },
      { gradient: { from: '#000000', to: '#ffffff', angle: 400 } },
    ])
      expect(() => validateScene(card(style as CanvasElement['style']))).toThrow();
    expect(() => validateScene(card({}, { name: 'a\nb' }))).toThrow();
    expect(() => validateScene(card({}, { name: '名'.repeat(43) }))).toThrow();
    const page = card();
    page.pages![0].background = 'red';
    expect(() => validateScene(page)).toThrow();
  });

  it('renders named fonts, effects and the page fill on devices', () => {
    const html = renderToStaticMarkup(<SceneRenderer scene={card()} />);
    expect(html).toContain('font-family:KaiTi');
    expect(html).toContain('font-style:italic');
    expect(html).toContain('line-height:1.5');
    expect(html).toContain('letter-spacing:2px');
    expect(html).toContain('border-style:dashed');
    expect(html).toContain('filter:drop-shadow(0px 8px 24px #00000066)');
    expect(html).toContain('background-image:linear-gradient(135deg, #2563eb, #9333ea)');
    expect(html).toContain('backdrop-filter:blur(12px)');
    expect(html).toContain('background:#0f172a');
  });

  it('does not render hidden layers or their children', () => {
    const scene = card({}, { hidden: true });
    expect(renderToStaticMarkup(<SceneRenderer scene={scene} />)).not.toContain('你好');
    const grouped: CanvasScene = {
      version: 1,
      elements: [
        { ...newSceneElement('group'), id: 'g', hidden: true },
        { ...newSceneElement('text'), id: 't', parent_id: 'g', text: '组内文字' },
      ],
    };
    expect(renderToStaticMarkup(<SceneRenderer scene={grouped} />)).not.toContain('组内文字');
  });
});
