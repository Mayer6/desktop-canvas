import { describe, expect, it } from 'vitest';
import type { CanvasElement, CanvasScene } from '../scene';
import { newSceneElement, validateScene } from '../sceneModel';
import * as ops from './sceneOps';

const el = (id: string, box: Partial<CanvasElement> = {}): CanvasElement => ({
  ...newSceneElement('shape'),
  id,
  x: 10,
  y: 10,
  width: 20,
  height: 20,
  style: { background: '#336699' },
  ...box,
});
const scene = (...elements: CanvasElement[]): CanvasScene => ({ version: 1, elements });
const square = (...elements: CanvasElement[]): CanvasScene => ({
  version: 1,
  pages: [{ id: 'p', name: 'P', width: 1000, height: 1000 }],
  active_page_id: 'p',
  elements: elements.map((e) => ({ ...e, page_id: 'p' })),
});
const hd = { width: 1920, height: 1080 },
  sq = { width: 1000, height: 1000 };
const find = (s: CanvasScene, id: string) => s.elements.find((e) => e.id === id)!;

describe('canvas editor scene operations', () => {
  it('moves a multi-selection rigidly and stops at the page edge', () => {
    const s = scene(el('a'), el('b', { x: 70 }));
    const moved = ops.translateElements(s, ['a', 'b'], 20, 0, hd);
    expect(find(moved, 'a').x).toBeCloseTo(20);
    expect(find(moved, 'b').x).toBeCloseTo(80);
    expect(ops.geometryProblem(moved)).toBeNull();
  });

  it('converts world deltas into a rotated parent frame', () => {
    const s = square(
      el('g', { type: 'group', x: 20, y: 20, width: 40, height: 40, style: { rotation: 90 } }),
      el('c', { parent_id: 'g', x: 10, y: 10 }),
    );
    const moved = ops.translateElements(s, ['c'], 0, 10, sq);
    expect(find(moved, 'c').x).toBeCloseTo(35);
    expect(find(moved, 'c').y).toBeCloseTo(10);
  });

  it('keeps start + size within 100 exactly', () => {
    expect(ops.clampStart(90, 10.1) + 10.1).toBeLessThanOrEqual(100);
    const b = ops.fitBox({ x: 99, y: -5, width: 33.33333333, height: 120 });
    expect(b.x + b.width).toBeLessThanOrEqual(100);
    expect(b).toMatchObject({ y: 0, height: 100 });
  });

  it('aligns to the selection and distributes equal gaps', () => {
    const s = scene(el('a'), el('b', { x: 50, y: 40, width: 10, height: 10 }));
    const left = ops.alignElements(s, ['a', 'b'], 'x', 'start', hd);
    expect(find(left, 'b').x).toBeCloseTo(10);
    const middle = ops.alignElements(s, ['a', 'b'], 'y', 'center', hd);
    expect(find(middle, 'a').y).toBeCloseTo(20);
    expect(find(middle, 'b').y).toBeCloseTo(25);
    const page = ops.alignElements(scene(el('a')), ['a'], 'x', 'end', hd);
    expect(find(page, 'a').x).toBeCloseTo(80);
    const d = ops.distributeElements(
      scene(
        el('a', { x: 0, width: 10 }),
        el('b', { x: 20, width: 10 }),
        el('c', { x: 80, width: 10 }),
      ),
      ['a', 'b', 'c'],
      'x',
      hd,
    );
    expect(find(d, 'b').x).toBeCloseTo(40);
  });

  it('reorders only among siblings and keeps other array slots', () => {
    const s = scene(el('g', { type: 'group' }), el('a'), el('child', { parent_id: 'g' }), el('b'));
    expect(ops.arrangeElements(s, ['a'], 'front').elements.map((e) => e.id)).toEqual([
      'g',
      'b',
      'child',
      'a',
    ]);
    expect(ops.arrangeElements(s, ['b'], 'back').elements.map((e) => e.id)).toEqual([
      'b',
      'g',
      'child',
      'a',
    ]);
    const abc = scene(el('a'), el('b'), el('c'));
    expect(ops.arrangeElements(abc, ['a'], 'forward').elements.map((e) => e.id)).toEqual([
      'b',
      'a',
      'c',
    ]);
    expect(ops.moveLayer(abc, 'a', 'c', 'above').elements.map((e) => e.id)).toEqual([
      'b',
      'c',
      'a',
    ]);
    expect(ops.moveLayer(abc, 'a', 'c', 'below').elements.map((e) => e.id)).toEqual([
      'b',
      'a',
      'c',
    ]);
    expect(ops.moveLayer(s, 'child', 'a', 'above')).toBe(s);
  });

  it('copies in world coordinates and pastes the same geometry as a root', () => {
    const s = square(
      el('g', { type: 'group', x: 20, y: 20, width: 40, height: 40, style: { rotation: 30 } }),
      el('c', { parent_id: 'g', x: 10, y: 10, style: { rotation: 15 } }),
    );
    const clip = ops.copyElements(s, ['c'], sq)!;
    expect(ops.readClipboard(JSON.stringify(clip))).toEqual(clip);
    expect(ops.readClipboard('{"marker":"other"}')).toBeNull();
    const pasted = ops.pasteElements(s, clip, 0);
    const before = ops.worldBox(s, 'c', sq),
      after = ops.worldBox(pasted.scene, pasted.ids[0], sq);
    for (const k of ['x', 'y', 'width', 'height', 'rotation'] as const)
      expect(after[k]).toBeCloseTo(before[k]);
    expect(find(pasted.scene, pasted.ids[0]).parent_id).toBeUndefined();
    expect(validateScene(pasted.scene)).toBeTruthy();
  });

  it('places inserted and pasted roots into the region under them', () => {
    const s: CanvasScene = {
      ...square(),
      regions: [
        {
          id: 'pub',
          page_id: 'p',
          kind: 'public',
          locked: true,
          x: 0,
          y: 0,
          width: 50,
          height: 100,
        },
        {
          id: 'own',
          page_id: 'p',
          kind: 'personal',
          locked: false,
          x: 50,
          y: 0,
          width: 50,
          height: 100,
        },
      ],
    };
    const wide = el('w', { width: 60, height: 10 });
    const next = ops.insertElement(s, wide, { x: 75, y: 50 });
    const w = find(next, 'w');
    expect(w.region_id).toBe('own');
    expect(w.x).toBeGreaterThanOrEqual(50 - 1e-9);
    expect(w.x + w.width).toBeLessThanOrEqual(100);
    expect(ops.geometryProblem(next)).toBeNull();
    const moved = ops.assignRegion(next, 'w', 'pub', sq);
    expect(find(moved, 'w').region_id).toBe('pub');
    expect(ops.geometryProblem(moved)).toBeNull();
  });

  it('duplicates inside the same parent just in front of the original', () => {
    const s = scene(
      el('g', { type: 'group', x: 10, y: 10, width: 40, height: 40 }),
      el('c', { parent_id: 'g', x: 10, y: 10 }),
      el('d'),
    );
    const result = ops.duplicateElements(s, ['c'], hd, 20);
    expect(result.scene.elements.map((e) => e.id).indexOf(result.ids[0])).toBe(2);
    const copy = find(result.scene, result.ids[0]);
    expect(copy.parent_id).toBe('g');
    expect(copy.x).toBeCloseTo(10 + (20 / ((40 * 1920) / 100)) * 100);
  });

  it('groups and ungroups rotated content without moving anything', () => {
    const s = square(
      el('a', { x: 10, y: 10, style: { rotation: 30, opacity: 0.5 } }),
      el('b', { x: 50, y: 40, width: 10 }),
    );
    const grouped = ops.groupElements(s, ['a', 'b'], sq);
    expect(ops.geometryProblem(grouped.scene)).toBeNull();
    const g = find(grouped.scene, grouped.id);
    const turned = ops.patchElements(grouped.scene, [g.id], (e) => ({
      ...e,
      style: { rotation: 45, opacity: 0.5, background: '#ff000080' },
    }));
    const before = ['a', 'b'].map((id) => ops.worldBox(turned, id, sq));
    const result = ops.ungroupElements(turned, [g.id], sq);
    expect(result.ids).toEqual(['a', 'b']);
    ['a', 'b'].forEach((id, i) => {
      const after = ops.worldBox(result.scene, id, sq);
      for (const k of ['x', 'y', 'width', 'height', 'rotation'] as const)
        expect(after[k]).toBeCloseTo(before[i][k]);
    });
    expect(find(result.scene, 'a').style.opacity).toBeCloseTo(0.25);
    // The filled group leaves its look behind as a shape below the children.
    const order = result.scene.elements.map((e) => e.type);
    expect(order[0]).toBe('shape');
    expect(result.scene.elements).toHaveLength(3);
  });

  it('selects at the clicked level and steps into groups', () => {
    const s = scene(
      el('g', { type: 'group' }),
      el('c', { parent_id: 'g' }),
      el('k', { parent_id: 'g' }),
    );
    expect(ops.pickTarget(s, 'c', [], false)).toBe('g');
    expect(ops.pickTarget(s, 'c', ['k'], false)).toBe('c');
    expect(ops.pickTarget(s, 'c', [], true)).toBe('c');
    expect(ops.enterTarget(s, 'c', ['g'])).toBe('c');
    expect(ops.enterTarget(s, 'c', [])).toBeNull();
  });

  it('marquee and select-all skip locked and hidden roots', () => {
    const s = scene(
      el('a'),
      el('b', { locked: true }),
      el('c', { hidden: true }),
      el('d', { x: 70 }),
    );
    expect(ops.marqueeHits(s, '', { x: 0, y: 0, width: 50, height: 50 }, hd)).toEqual(['a']);
    const backdrop = scene(el('bg', { x: 0, y: 0, width: 100, height: 100 }), el('a'));
    expect(ops.marqueeHits(backdrop, '', { x: 5, y: 5, width: 30, height: 30 }, hd)).toEqual(['a']);
    expect(ops.selectableRoots(s, '')).toEqual(['a', 'd']);
    expect(
      ops.isLocked(
        scene(el('g', { type: 'group', locked: true }), el('c', { parent_id: 'g' })),
        'c',
      ),
    ).toBe(true);
  });

  it('resizes with ratio lock and from the center', () => {
    const box = { x: 10, y: 10, width: 20, height: 10 };
    expect(ops.resizeBox(box, 'se', 10, 0, { keepRatio: true })).toEqual({
      x: 10,
      y: 10,
      width: 30,
      height: 15,
    });
    expect(ops.resizeBox(box, 'e', 5, 0, { fromCenter: true })).toMatchObject({ x: 5, width: 30 });
    expect(ops.resizeBox(box, 'w', 5, 0)).toMatchObject({ x: 15, width: 15 });
    const scaled = ops.scaleElements(
      scene(
        el('a', { x: 0, y: 0, width: 10, height: 10 }),
        el('b', { x: 20, y: 20, width: 10, height: 10 }),
      ),
      ['a', 'b'],
      { x: 0, y: 0, width: 30, height: 30 },
      { x: 0, y: 0, width: 60, height: 60 },
      hd,
    );
    expect(find(scaled, 'b')).toMatchObject({ x: 40, y: 40, width: 20, height: 20 });
  });

  it('separates geometry problems from content problems', () => {
    const image: CanvasElement = { ...newSceneElement('image'), id: 'img' };
    const s = scene(image);
    expect(ops.geometryProblem(s)).toBeNull();
    expect(ops.elementProblem(image)).toBe('尚未选择图片');
    expect(() => validateScene(s)).toThrow();
    expect(ops.geometryProblem(scene(el('a', { x: 90 })))).toMatch(/范围/);
  });

  it('flags, names and labels layers', () => {
    const s = ops.setFlag(scene(el('a')), ['a'], 'locked', true);
    expect(find(s, 'a').locked).toBe(true);
    expect('locked' in find(ops.setFlag(s, ['a'], 'locked', false), 'a')).toBe(false);
    const named = ops.renameElement(s, 'a', '  背景\n卡片 ');
    expect(find(named, 'a').name).toBe('背景 卡片');
    expect(ops.elementLabel(find(named, 'a'))).toBe('背景 卡片');
    expect('name' in find(ops.renameElement(named, 'a', ' '), 'a')).toBe(false);
    expect(ops.elementLabel({ ...newSceneElement('text'), id: 't', text: '第一行\n第二行' })).toBe(
      '第一行',
    );
  });

  it('edits uniform text in place and refuses mixed formatting', () => {
    const plain: CanvasElement = { ...newSceneElement('text'), id: 't', text: '旧' };
    expect(ops.inlineText(plain)).toBe('旧');
    expect(ops.withInlineText(plain, '新\r\n行').text).toBe('新\n行');
    const rich: CanvasElement = {
      ...plain,
      rich_text: {
        version: 1,
        blocks: [
          {
            type: 'bullet',
            align: 'center',
            runs: [{ text: '甲', marks: ['bold'], style: { color: '#ff0000' } }],
          },
        ],
      },
    };
    expect(ops.inlineText(rich)).toBe('甲');
    const edited = ops.withInlineText(rich, '一\n二');
    expect(edited.rich_text!.blocks).toHaveLength(2);
    expect(edited.rich_text!.blocks[1]).toEqual({
      type: 'bullet',
      align: 'center',
      runs: [{ text: '二', marks: ['bold'], style: { color: '#ff0000' } }],
    });
    expect(edited.text).toBe('一\n二');
    expect(validateScene(scene(edited))).toBeTruthy();
    const mixed: CanvasElement = {
      ...rich,
      rich_text: {
        version: 1,
        blocks: [{ type: 'paragraph', runs: [{ text: 'a', marks: ['bold'] }, { text: 'b' }] }],
      },
    };
    expect(ops.inlineText(mixed)).toBeNull();
    expect(ops.inlineText({ ...newSceneElement('image'), id: 'i' })).toBeNull();
    expect(ops.withInlineText({ ...newSceneElement('button'), id: 'b' }, '确\n定').text).toBe(
      '确 定',
    );
    expect(
      new TextEncoder().encode(ops.withInlineText(plain, '界'.repeat(2000)).text!).length,
    ).toBeLessThanOrEqual(4000);
  });

  it('manages pages, page fills and regions', () => {
    const base = scene(el('a'));
    const paged = ops.ensurePages(base);
    expect(paged.pages).toHaveLength(1);
    expect(paged.elements[0].page_id).toBe(paged.active_page_id);
    const two = ops.addPage(paged);
    expect(two.pages).toHaveLength(2);
    expect(two.active_page_id).toBe(two.pages![1].id);
    const split = ops.splitPageRegions({ ...two, active_page_id: two.pages![0].id });
    const copy = ops.duplicatePage(split, two.pages![0].id);
    expect(copy.pages).toHaveLength(3);
    expect(copy.regions).toHaveLength(4);
    const copied = copy.elements.filter((e) => e.page_id === copy.active_page_id);
    expect(copied).toHaveLength(1);
    expect(copy.regions!.some((r) => r.id === copied[0].region_id)).toBe(true);
    expect(validateScene(copy)).toBeTruthy();
    const filled = ops.updatePage(copy, copy.active_page_id!, { background: '#0f172a' });
    expect(filled.pages!.find((p) => p.id === filled.active_page_id)!.background).toBe('#0f172a');
    const cleared = ops.updatePage(filled, filled.active_page_id!, { background: null });
    expect('background' in cleared.pages!.find((p) => p.id === filled.active_page_id)!).toBe(false);
    const gone = ops.deletePage(cleared, cleared.active_page_id!);
    expect(gone.pages).toHaveLength(2);
    expect(gone.elements.every((e) => gone.pages!.some((p) => p.id === e.page_id))).toBe(true);
    expect(validateScene(ops.removePageRegions(split, split.active_page_id!))).toBeTruthy();
  });
});
