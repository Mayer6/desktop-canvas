import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SceneRenderer } from './SceneRenderer';
import {
  canvasTemplate,
  canvasVariable,
  changeCanvas,
  undoCanvas,
  redoCanvas,
  type CanvasScene,
  type CanvasVariables,
} from './scene';
const now = Date.parse('2026-11-14T00:00:00Z');
const vars: CanvasVariables = {
  'device.name': {
    state: 'available',
    value: '管理名',
    observed_at: new Date(now).toISOString(),
    expires_at: new Date(now + 30000).toISOString(),
  },
};
const scene: CanvasScene = {
  version: 1,
  elements: [
    {
      id: 't',
      type: 'text',
      x: 64.1,
      y: 5.52,
      width: 30,
      height: 20,
      text: '{{device.hostname}} / {{device.name}}',
      style: { color: '#ffffff', font_size: 32 },
    },
  ],
};
describe('shared scene model and renderer', () => {
  it('shows unavailable rather than an apparently current element when a style binding expires', () => {
    const copy = structuredClone(scene);
    copy.elements[0].text = 'online';
    copy.elements[0].bindings = { color: 'api.status.color' };
    const html = renderToStaticMarkup(<SceneRenderer scene={copy} now={now} />);
    expect(html).toContain('不可用');
    expect(html).not.toContain('>online<');
  });
  it('does not substitute the management label for unknown hostname or expired data', () => {
    expect(canvasTemplate(scene.elements[0].text!, vars, now)).toBe('不可用 / 管理名');
    expect(canvasVariable(vars, 'device.name', now + 30000)).toBeUndefined();
    expect(canvasVariable(vars, '__proto__', now)).toBeUndefined();
  });
  it('preserves relative layout and escapes rather than executing text', () => {
    const copy = structuredClone(scene);
    copy.elements[0].text = '<script>alert(1)</script>';
    const html = renderToStaticMarkup(<SceneRenderer scene={copy} now={now} />);
    expect(html).toContain('left:64.1%');
    expect(html).toContain('top:5.52%');
    expect(html).toContain('background:transparent');
    expect(html).not.toContain('<script>');
  });
  it('requires explicit interaction authorization and emits no embedded command API', () => {
    const copy = structuredClone(scene);
    copy.elements[0] = {
      ...copy.elements[0],
      type: 'button',
      action_id: 'review',
      text: '申请审核',
    };
    expect(renderToStaticMarkup(<SceneRenderer scene={copy} now={now} />)).toContain('disabled');
    expect(renderToStaticMarkup(<SceneRenderer scene={copy} now={now} interactive />)).toContain(
      'disabled',
    );
    expect(
      renderToStaticMarkup(<SceneRenderer scene={copy} now={now} interactive onEvent={() => {}} />),
    ).not.toContain('disabled');
  });
  it('keeps local editing undo and redo immutable without publishing', () => {
    const next = structuredClone(scene);
    next.elements[0].x = 50;
    const changed = changeCanvas({ past: [], present: scene, future: [] }, next);
    next.elements[0].x = 1;
    expect(changed.present.elements[0].x).toBe(50);
    expect(undoCanvas(changed).present.elements[0].x).toBe(64.1);
    expect(redoCanvas(undoCanvas(changed)).present.elements[0].x).toBe(50);
    const branch = changeCanvas(undoCanvas(changed), { version: 1, elements: [] });
    expect(branch.future).toEqual([]);
  });
});
