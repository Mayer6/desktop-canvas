export const NA = '不可用';
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const pct = (v: unknown) => (num(v) ? Math.round(clamp(v, 0, 100)) + '%' : NA);
export const gb = (v: unknown) =>
  num(v) ? (v / 1073741824).toFixed(v >= 1073741824 * 100 ? 0 : 1) + ' GB' : NA;
export const rate = (v: unknown) => {
  if (!num(v)) return NA;
  const u = ['B/s', 'KB/s', 'MB/s', 'GB/s'];
  let i = 0;
  let x = v;
  while (x >= 1024 && i < 3) {
    x /= 1024;
    i++;
  }
  return (i ? x.toFixed(x >= 100 ? 0 : 1) : Math.round(x)) + ' ' + u[i];
};
export const uptime = (s: unknown) => {
  if (!num(s)) return NA;
  const t = Math.floor(s),
    d = Math.floor(t / 86400),
    h = Math.floor((t % 86400) / 3600),
    m = Math.floor((t % 3600) / 60),
    x = t % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return (d ? d + '天 ' : '') + p(h) + ':' + p(m) + ':' + p(x);
};
export const two = (n: number) => String(n).padStart(2, '0');
export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
export const memPct = (m: { used: number; total: number } | null | undefined) =>
  m && m.total > 0 ? (m.used / m.total) * 100 : null;
export const hexColor = (v: unknown, fallback: string) =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
export function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Size of a widget's box, kept current; also gives the device pixel ratio. */
export function watchSize(node: HTMLElement, f: (w: number, h: number) => void) {
  const ro = new ResizeObserver(() => f(node.clientWidth, node.clientHeight));
  ro.observe(node);
  f(node.clientWidth, node.clientHeight);
  return () => ro.disconnect();
}

/** Keep drawing in logical page units, but allocate only the visible pixels.
 * A full 16K design, several HUD layers or a high-DPI display should not
 * allocate a separate full-size 16K bitmap for each layer. */
export function rasterScale(width: number, height: number, target: number, layers: number) {
  const maxPixels = Math.min(8_388_608, 24_000_000 / Math.max(1, layers));
  if (width <= 0 || height <= 0) return 1;
  return Math.min(
    Math.max(1 / 128, target),
    4096 / Math.max(width, height),
    Math.sqrt(maxPixels / (width * height)),
  );
}

export function watchRasterSize(
  node: HTMLElement,
  f: (w: number, h: number, scale: number) => void,
) {
  const scene = node.closest('.canvas-scene');
  const artboard = node.closest('.cv-artboard');
  const size = () => {
    const width = node.clientWidth,
      height = node.clientHeight;
    // The page is fitted with a CSS transform. A ResizeObserver on the
    // widget alone would miss changes to the playback window and zoom.
    const bounds = node.getBoundingClientRect();
    const fit = width && height ? Math.min(bounds.width / width, bounds.height / height) : 1;
    const layers =
      scene?.querySelectorAll(
        '[data-kind="system_monitor"], [data-kind="backdrop"], [data-kind="hud_overlay"]',
      ).length || 1;
    f(width, height, rasterScale(width, height, (window.devicePixelRatio || 1) * fit, layers));
  };
  const observer = new ResizeObserver(size);
  observer.observe(node);
  if (scene) observer.observe(scene);
  if (artboard) observer.observe(artboard);
  size();
  return () => observer.disconnect();
}

/** A requestAnimationFrame loop capped at fps that pauses while hidden. */
export function animate(fps: number, frame: (now: number, dt: number) => void) {
  let raf = 0,
    last = 0,
    prev = performance.now();
  const step = (now: number) => {
    raf = requestAnimationFrame(step);
    if (now - last < 1000 / fps - 2) return;
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    last = now;
    frame(now, dt);
  };
  const vis = () => {
    cancelAnimationFrame(raf);
    if (!document.hidden) {
      prev = performance.now();
      raf = requestAnimationFrame(step);
    }
  };
  document.addEventListener('visibilitychange', vis);
  vis();
  return () => {
    cancelAnimationFrame(raf);
    document.removeEventListener('visibilitychange', vis);
  };
}

/** An accent colour: '#rrggbb', or 'mode' for the current work/entertainment colour. */
export const resolveAccent = (v: unknown, fallback: string, bus: { modeColor(): string }) =>
  v === 'mode' ? bus.modeColor() : hexColor(v, fallback);
/** Calls f whenever the work/entertainment mode or its colours change. */
export function onModeChange(f: () => void) {
  addEventListener('cd-desk-mode', f);
  return () => removeEventListener('cd-desk-mode', f);
}
