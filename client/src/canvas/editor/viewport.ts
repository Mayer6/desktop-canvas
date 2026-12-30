// Screen <-> page mapping for the editor workspace. The artboard origin sits at
// (x, y) screen pixels inside the viewport and is drawn at `zoom` screen pixels
// per page pixel. Pure functions: no DOM access.
export type View = { zoom: number; x: number; y: number };
export type Size = { width: number; height: number };
export type Rect = { x: number; y: number; width: number; height: number };
export type Point = { x: number; y: number };

export const minZoom = 0.05;
export const maxZoom = 8;
export const zoomPresets = [0.25, 0.5, 0.75, 1, 1.5, 2, 4] as const;
const steps = [0.05, 0.1, 0.25, 0.33, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];

export const clampZoom = (zoom: number) =>
  Number.isFinite(zoom) ? Math.min(maxZoom, Math.max(minZoom, zoom)) : 1;

/** Zoom while keeping the page point under `point` (viewport pixels) fixed. */
export function zoomAt(view: View, zoom: number, point: Point): View {
  const next = clampZoom(zoom),
    k = next / view.zoom;
  return { zoom: next, x: point.x - (point.x - view.x) * k, y: point.y - (point.y - view.y) * k };
}

/** Center `rect` (page pixels) in the viewport, never enlarging beyond `limit`. */
export function fitRect(rect: Rect, viewport: Size, margin = 40, limit = 1): View {
  const width = Math.max(1, viewport.width - margin * 2),
    height = Math.max(1, viewport.height - margin * 2);
  const zoom = clampZoom(
    Math.min(width / Math.max(1, rect.width), height / Math.max(1, rect.height), limit),
  );
  return {
    zoom,
    x: (viewport.width - rect.width * zoom) / 2 - rect.x * zoom,
    y: (viewport.height - rect.height * zoom) / 2 - rect.y * zoom,
  };
}

export function stepZoom(zoom: number, direction: 1 | -1): number {
  if (direction > 0) return steps.find((s) => s > zoom * 1.001) ?? maxZoom;
  return [...steps].reverse().find((s) => s < zoom * 0.999) ?? minZoom;
}

export const toPage = (view: View, point: Point): Point => ({
  x: (point.x - view.x) / view.zoom,
  y: (point.y - view.y) / view.zoom,
});
export const toScreen = (view: View, point: Point): Point => ({
  x: view.x + point.x * view.zoom,
  y: view.y + point.y * view.zoom,
});

/** Keep at least `keep` pixels of the artboard inside the viewport. */
export function clampPan(view: View, page: Size, viewport: Size, keep = 48): View {
  const w = page.width * view.zoom,
    h = page.height * view.zoom;
  return {
    ...view,
    x: Math.min(viewport.width - keep, Math.max(keep - w, view.x)),
    y: Math.min(viewport.height - keep, Math.max(keep - h, view.y)),
  };
}

export type RulerTick = { position: number; value: number; major: boolean };
const nice = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000];

/** Ruler ticks for the screen range [0, length); `origin` is page 0 in screen px. */
export function rulerTicks(origin: number, zoom: number, length: number): RulerTick[] {
  const major = nice.find((n) => n * zoom >= 64) ?? 10000;
  const minor = major / (major * zoom >= 160 ? 10 : major % 5 === 0 ? 5 : 2);
  const first = Math.ceil(-origin / zoom / minor) * minor,
    last = (length - origin) / zoom;
  const ticks: RulerTick[] = [];
  for (let value = first, i = 0; value <= last && i < 2000; value += minor, i++) {
    const rounded = Math.round(value * 1000) / 1000;
    ticks.push({
      position: origin + rounded * zoom,
      value: rounded,
      major: Math.abs(rounded / major - Math.round(rounded / major)) < 1e-6,
    });
  }
  return ticks;
}
