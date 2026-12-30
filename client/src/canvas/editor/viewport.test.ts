import { describe, expect, it } from 'vitest';
import { clampPan, fitRect, rulerTicks, stepZoom, toPage, toScreen, zoomAt } from './viewport';

describe('canvas editor viewport', () => {
  it('zooms around the pointer', () => {
    const view = { zoom: 0.5, x: 100, y: 50 },
      point = { x: 400, y: 300 };
    const before = toPage(view, point);
    const next = zoomAt(view, 2, point);
    expect(next.zoom).toBe(2);
    const after = toPage(next, point);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    expect(toScreen(next, after).x).toBeCloseTo(point.x);
    expect(zoomAt(view, 100, point).zoom).toBe(8);
  });

  it('fits and centers a page', () => {
    const view = fitRect(
      { x: 0, y: 0, width: 1920, height: 1080 },
      { width: 1000, height: 700 },
      40,
    );
    expect(view.zoom).toBeCloseTo(920 / 1920);
    expect(view.x + (1920 * view.zoom) / 2).toBeCloseTo(500);
    expect(view.y + (1080 * view.zoom) / 2).toBeCloseTo(350);
    expect(
      fitRect({ x: 0, y: 0, width: 100, height: 100 }, { width: 1000, height: 700 }).zoom,
    ).toBe(1);
  });

  it('steps through zoom presets and keeps the page reachable', () => {
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1, -1)).toBe(0.75);
    expect(stepZoom(0.6, -1)).toBe(0.5);
    const clamped = clampPan(
      { zoom: 1, x: 5000, y: -5000 },
      { width: 1920, height: 1080 },
      { width: 800, height: 600 },
    );
    expect(clamped.x).toBe(800 - 48);
    expect(clamped.y).toBe(48 - 1080);
  });

  it('labels ruler ticks in page pixels', () => {
    const ticks = rulerTicks(100, 0.5, 600);
    const majors = ticks.filter((t) => t.major);
    expect(majors[0].value).toBe(-200);
    expect(majors.map((t) => t.value)).toContain(0);
    const zero = ticks.find((t) => t.value === 0)!;
    expect(zero.position).toBe(100);
    expect(majors[1].value - majors[0].value).toBe(200);
  });
});
