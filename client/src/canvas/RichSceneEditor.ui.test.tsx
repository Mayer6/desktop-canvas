import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { standalone } from '../edition';
import { RichSceneEditor } from './RichSceneEditor';
import {
  addScenePage,
  canvasScene,
  componentLabels,
  componentTypes,
  newSceneElement,
} from './sceneModel';
import type { CanvasScene } from './scene';

const insertableTypes = componentTypes.filter((t) => standalone || t !== 'web_game');
const empty = (): CanvasScene => canvasScene({ elements: [] });
const noop = () => {};
const header = (html: string) =>
  html.match(/<header\b[^>]*aria-label="绘图工具"[\s\S]*?<\/header>/)![0];
const button = (html: string, label: string) =>
  [...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)]
    .map((v) => v[0])
    .find((v) => v.includes(`aria-label="${label}"`))!;

describe('RichSceneEditor workspace UI', () => {
  it('puts the caller slots in the top bar around the drawing tools', () => {
    const html = renderToStaticMarkup(
      <RichSceneEditor
        scene={empty()}
        onChange={noop}
        documentToolbar={<button aria-label="保存文档">保存</button>}
        policyToolbar={
          <button role="switch" aria-checked={false} aria-label="测试策略">
            策略
          </button>
        }
      />,
    );
    const top = header(html);
    expect(top).toContain('aria-label="保存文档"');
    expect(top).toContain('aria-label="测试策略"');
    expect(top.indexOf('rich-document-tools')).toBeLessThan(top.indexOf('rich-tools'));
    expect(top.indexOf('rich-tools')).toBeLessThan(top.indexOf('rich-policy-tools'));
    for (const label of [
      '选择',
      '抓手',
      '画布缩放',
      '适合窗口',
      '吸附',
      '网格',
      '标尺',
      '预览',
      '专注模式',
    ])
      expect(top, label).toContain(`aria-label="${label}"`);
    expect(top).not.toContain('aria-label="插入静态 HTML"');
  });

  it('opens on the insert panel with one control per component, including static HTML', () => {
    const html = renderToStaticMarkup(<RichSceneEditor scene={empty()} onChange={noop} />);
    expect(html).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*title="插入"/);
    expect(html.includes('aria-label="插入网页游戏"')).toBe(standalone);
    for (const type of insertableTypes) {
      const label = `插入${componentLabels[type]}`;
      expect(html.split(`aria-label="${label}"`), label).toHaveLength(2);
      expect(button(html, label)).toContain('<svg');
      expect(button(html, label)).toContain('draggable="true"');
    }
    expect(button(html, '插入静态 HTML')).toContain('<svg');
    for (const preset of ['插入标题', '插入圆形', '插入玻璃卡片', '插入渐变背景'])
      expect(html).toContain(`aria-label="${preset}"`);
    expect(html).not.toContain('rich-policy-tools');
    expect(html).not.toContain('rich-document-tools');
    // No selection: the inspector shows page settings and the status bar counts elements.
    expect(html).toContain('aria-label="页面尺寸"');
    expect(html).toContain('aria-label="页面背景"');
    expect(html).toContain('元素 0/200');
  });

  it('names icon actions and keeps editing disabled while busy', () => {
    const html = renderToStaticMarkup(<RichSceneEditor scene={empty()} onChange={noop} disabled />);
    for (const label of [
      '组合',
      '解组',
      '置于顶层',
      '置于底层',
      '添加文字',
      '添加矩形',
      '添加图片',
    ]) {
      const action = button(header(html), label);
      expect(action, label).toContain('<svg');
      expect(action, label).toContain('aria-hidden="true"');
      expect(action, label).toContain('disabled=""');
      expect(action, label).toMatch(new RegExp(`title="${label}[^"]*"`));
    }
    for (const label of [
      '添加页面',
      ...insertableTypes.map((type) => `插入${componentLabels[type]}`),
      '插入静态 HTML',
    ])
      expect(button(html, label), label).toContain('disabled=""');
    for (const label of ['适合窗口', '放大', '缩小', '选择', '抓手'])
      expect(button(html, label), label).not.toContain('disabled');
  });

  it('keeps the 200 element cap and the region guard', () => {
    const scene = addScenePage(empty());
    scene.elements = Array.from({ length: 200 }, (_, i) => ({
      ...newSceneElement('text', scene.active_page_id),
      id: `test-${i}`,
    }));
    scene.regions = [
      {
        id: 'public-test',
        page_id: scene.active_page_id!,
        kind: 'public',
        locked: true,
        x: 0,
        y: 0,
        width: 50,
        height: 100,
      },
    ];
    const html = renderToStaticMarkup(<RichSceneEditor scene={scene} onChange={noop} />);
    for (const label of [
      ...insertableTypes.map((type) => `插入${componentLabels[type]}`),
      '插入静态 HTML',
      '添加文字',
    ])
      expect(button(html, label), label).toContain('disabled=""');
    expect(button(html, '添加页面')).not.toContain('disabled');
    expect(html).toContain('移除区域划分');
    expect(html).not.toContain('>划分公共 / 个人区域<');
    expect(html).toContain('元素 200/200');
  });
});
