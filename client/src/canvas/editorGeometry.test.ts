import { describe, it, expect } from 'vitest';
import { transformCanvasBox, canvasAligned, reorderedCanvas } from './editorGeometry';
describe('canvas editing geometry', () => {
  const box = { x: 10, y: 20, width: 30, height: 40 };
  it('keeps all eight resize edges inside canvas without inversion', () => {
    for (const edge of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const)
      for (const delta of [-200, 200]) {
        const r = transformCanvasBox(box, edge, delta, delta, true);
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.width).toBeGreaterThanOrEqual(1);
        expect(r.height).toBeGreaterThanOrEqual(1);
        expect(r.x + r.width).toBeLessThanOrEqual(100);
        expect(r.y + r.height).toBeLessThanOrEqual(100);
      }
  });
  it('snaps movement but allows precise Alt movement', () => {
    expect(transformCanvasBox(box, 'move', 1.24, 2.31, true).x).toBe(11);
    expect(transformCanvasBox(box, 'move', 1.24, 2.31, false).x).toBe(11.24);
  });
  it('aligns and reorders without mutating original', () => {
    expect(canvasAligned(box, 'x', 'center').x).toBe(35);
    const rows = [{ id: 'a' }, { id: 'b' }];
    expect(reorderedCanvas(rows, 'a', 1).map((r) => r.id)).toEqual(['b', 'a']);
    expect(rows[0].id).toBe('a');
  });
});
