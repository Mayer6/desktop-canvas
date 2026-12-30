// Helmet-view HUD pieces (original designs): visor reticle, radar, side arcs,
// the visor frame overlay and the work/entertainment mode switch.
import type { DeskBus, DeskMode } from './bus';
import { deskModeNames } from './bus';
import { diskPct } from './monitor';
import type { MonitorProps } from './monitor';
import type { WidgetContext, WidgetHandle } from './types';
import {
  animate,
  clamp,
  el,
  hexColor,
  memPct,
  num,
  onModeChange,
  pct,
  rate,
  resolveAccent,
  rgba,
  rnd,
  two,
  watchRasterSize,
} from './util';

type Canvas = {
  cv: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  size: () => { W: number; H: number; dpr: number };
  stop: () => void;
};
function canvasIn(root: HTMLElement): Canvas {
  const cv = el('canvas', 'cdw-fill');
  root.append(cv);
  const ctx = cv.getContext('2d')!;
  let W = 0,
    H = 0,
    dpr = 1;
  const stop = watchRasterSize(root, (w, h, scale) => {
    W = w;
    H = h;
    dpr = scale;
    cv.width = Math.max(1, Math.round(w * dpr));
    cv.height = Math.max(1, Math.round(h * dpr));
  });
  return { cv, ctx, size: () => ({ W, H, dpr }), stop };
}
const elapsed = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return two(Math.floor(s / 3600)) + ':' + two(Math.floor((s % 3600) / 60)) + ':' + two(s % 60);
};

/* ---------- 头盔准星 ---------- */
export function visor(root: HTMLElement, bus: DeskBus, accent: string): WidgetHandle {
  const c = canvasIn(root);
  const center = el('div', 'cdw-visor-center'),
    big = el('div', 'cdw-visor-clock', '--:--:--'),
    sub = el('div', 'cdw-visor-sub'),
    status = el('div', 'cdw-visor-status');
  center.append(big, sub);
  root.append(center, status);
  const val = { cpu: 0, gpu: 0, mem: 0, disk: 0 },
    tgt = { cpu: 0, gpu: 0, mem: 0, disk: 0 };
  const bars = Array.from({ length: 72 }, () => ({ v: 0, t: 0 }));
  const stop = animate(30, (now) => {
    const { W, H, dpr } = c.size(),
      ctx = c.ctx,
      t = now / 1000,
      cx = W / 2,
      cy = H / 2,
      R = Math.min(W, H) * 0.34,
      play = bus.mode === 'play';
    if (!W) return;
    for (const k of Object.keys(val) as (keyof typeof val)[]) val[k] += (tgt[k] - val[k]) * 0.08;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = 'round';
    const glow = (b: number) => {
      ctx.shadowColor = accent;
      ctx.shadowBlur = b;
    };
    // outer broken ring, rotating
    ctx.strokeStyle = rgba(accent, 0.75);
    ctx.lineWidth = 2;
    glow(10);
    for (let i = 0; i < 6; i++) {
      const a = t * 0.25 + (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.arc(cx, cy, R, a, a + 0.72);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    // tick ring
    for (let i = 0; i < 180; i++) {
      const a = (i / 180) * 6.283 - t * 0.08,
        long = i % 15 === 0,
        r1 = R * 0.9,
        r2 = r1 - (long ? 14 : 5);
      ctx.strokeStyle = rgba(accent, long ? 0.8 : 0.3);
      ctx.lineWidth = long ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }
    // left CPU and right GPU arcs, bottom memory arc
    const gauge = (a0: number, span: number, r: number, v: number, w: number, dir = 1) => {
      ctx.lineWidth = w;
      ctx.strokeStyle = rgba(accent, 0.13);
      ctx.beginPath();
      ctx.arc(cx, cy, r, a0, a0 + span * dir, dir < 0);
      ctx.stroke();
      ctx.strokeStyle = accent;
      glow(14);
      ctx.beginPath();
      ctx.arc(cx, cy, r, a0, a0 + span * dir * clamp(v / 100, 0, 1), dir < 0);
      ctx.stroke();
      ctx.shadowBlur = 0;
    };
    gauge(Math.PI * 0.75, Math.PI * 0.5, R * 1.18, val.cpu, 8);
    gauge(Math.PI * 0.25, Math.PI * 0.5, R * 1.18, val.gpu, 8, -1);
    gauge(Math.PI * 0.62, -Math.PI * 0.24, R * 1.32, val.mem, 4);
    gauge(Math.PI * 0.38, Math.PI * 0.24, R * 1.32, val.disk, 4);
    // crosshair with a gap and a centre diamond
    ctx.strokeStyle = rgba(accent, 0.8);
    ctx.lineWidth = 1.5;
    const g = R * 0.18,
      L = R * 0.62;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * g, cy + dy * g);
      ctx.lineTo(cx + dx * L, cy + dy * L);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx + 7, cy);
    ctx.lineTo(cx, cy + 7);
    ctx.lineTo(cx - 7, cy);
    ctx.closePath();
    ctx.stroke();
    // breathing target brackets
    const b = R * (0.5 + Math.sin(t * 2) * 0.03),
      bl = R * 0.12;
    ctx.lineWidth = 2;
    ctx.strokeStyle = accent;
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * b, cy + sy * (b - bl));
      ctx.lineTo(cx + sx * b, cy + sy * b);
      ctx.lineTo(cx + sx * (b - bl), cy + sy * b);
      ctx.stroke();
    }
    // heading tape across the top
    const ty = Math.max(4, cy - R * 1.42),
      tw = R * 1.6;
    ctx.strokeStyle = rgba(accent, 0.5);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - tw / 2, ty);
    ctx.lineTo(cx + tw / 2, ty);
    ctx.stroke();
    ctx.fillStyle = rgba(accent, 0.85);
    ctx.font = '600 11px Consolas, monospace';
    ctx.textAlign = 'center';
    const heading = (t * 6) % 360;
    for (let d = -60; d <= 60; d += 5) {
      const deg = Math.round(heading / 5) * 5 + d,
        x = cx + ((deg - heading) / 60) * (tw / 2);
      if (x < cx - tw / 2 || x > cx + tw / 2) continue;
      const major = ((deg % 30) + 30) % 30 === 0;
      ctx.fillRect(x, ty, 1, major ? 10 : 5);
      if (major) ctx.fillText(String(((deg % 360) + 360) % 360).padStart(3, '0'), x, ty + 24);
    }
    ctx.beginPath();
    ctx.moveTo(cx, ty - 2);
    ctx.lineTo(cx - 6, ty - 10);
    ctx.lineTo(cx + 6, ty - 10);
    ctx.fill();
    // entertainment mode: a spectrum ring around the reticle
    if (play) {
      bars.forEach((bar, i) => {
        if (t > bar.t) {
          bar.t = t + rnd(0.05, 0.25);
          bar.v = Math.pow(Math.random(), 1.6) * (0.6 + 0.4 * Math.sin(t * 2 + i * 0.3));
        }
        const a = (i / bars.length) * 6.283 + t * 0.1,
          r1 = R * 0.62,
          r2 = r1 + R * 0.22 * bar.v;
        ctx.strokeStyle = rgba(accent, 0.35 + 0.6 * bar.v);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        ctx.stroke();
      });
    }
    // labels on the side arcs
    ctx.textAlign = 'left';
    ctx.font = '300 22px "Segoe UI Light", "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(pct(bus.metrics?.cpu?.total), cx - R * 1.62, cy + 8);
    ctx.textAlign = 'right';
    ctx.fillText(pct(bus.metrics?.gpu?.util), cx + R * 1.62, cy + 8);
    ctx.font = '600 10px "Segoe UI", sans-serif';
    ctx.fillStyle = rgba(accent, 0.9);
    ctx.textAlign = 'left';
    ctx.fillText('CPU 处理器', cx - R * 1.62, cy - 18);
    ctx.textAlign = 'right';
    ctx.fillText('GPU 显卡', cx + R * 1.62, cy - 18);
    ctx.textAlign = 'center';
    ctx.fillText(
      '内存 ' + pct(memPct(bus.metrics?.mem)) + '    磁盘 ' + pct(diskPct(bus.metrics)),
      cx,
      cy + R * 1.45,
    );
    // clock and mode text
    const n = new Date();
    big.textContent = two(n.getHours()) + ':' + two(n.getMinutes()) + ':' + two(n.getSeconds());
    sub.textContent = play
      ? '娱乐模式 · 放松一下'
      : '工作模式 · 已专注 ' + elapsed(Date.now() - bus.modeAt);
  });
  const off = bus.subscribe(() => {
    const m = bus.metrics;
    tgt.cpu = num(m?.cpu?.total) ? m!.cpu!.total! : 0;
    tgt.gpu = num(m?.gpu?.util) ? m!.gpu!.util! : 0;
    tgt.mem = memPct(m?.mem) ?? 0;
    tgt.disk = diskPct(m) ?? 0;
    const busy = (num(m?.cpu?.total) && m!.cpu!.total! >= 90) || (memPct(m?.mem) ?? 0) >= 90;
    status.textContent = busy ? '⚠ 负载偏高' : '● 系统正常';
    status.classList.toggle('warn', busy);
  });
  return {
    update() {},
    destroy() {
      stop();
      off();
      c.stop();
    },
  };
}

/* ---------- 雷达扫描 ---------- */
export function radar(root: HTMLElement, bus: DeskBus, accent: string): WidgetHandle {
  const c = canvasIn(root);
  const label = el('div', 'cdw-radar-label');
  root.append(label);
  const blips = new Map<string, { a: number; r: number; hit: number; name: string }>();
  const stop = animate(30, (now) => {
    const { W, H, dpr } = c.size(),
      ctx = c.ctx,
      t = now / 1000,
      cx = W / 2,
      cy = H / 2,
      R = Math.min(W, H) * 0.44;
    if (!W) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    bg.addColorStop(0, rgba(accent, 0.14));
    bg.addColorStop(1, rgba(accent, 0.02));
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, 6.283);
    ctx.fill();
    ctx.strokeStyle = rgba(accent, 0.35);
    ctx.lineWidth = 1;
    for (let i = 1; i <= 4; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, (R * i) / 4, 0, 6.283);
      ctx.stroke();
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.283;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
      ctx.stroke();
    }
    const sweep = (t * 1.2) % 6.283;
    if (ctx.createConicGradient) {
      const sg = ctx.createConicGradient(sweep - 0.9, cx, cy);
      sg.addColorStop(0, rgba(accent, 0));
      sg.addColorStop(0.142, rgba(accent, 0.45));
      sg.addColorStop(0.1435, rgba(accent, 0));
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, 6.283);
      ctx.fill();
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(sweep) * R, cy + Math.sin(sweep) * R);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.font = '600 10px Consolas, monospace';
    for (const b of blips.values()) {
      const d = (sweep - b.a + 6.283) % 6.283;
      if (d < 0.1) b.hit = t;
      const fade = clamp(1 - (t - b.hit) / 3.2, 0, 1);
      if (!fade) continue;
      const x = cx + Math.cos(b.a) * b.r * R,
        y = cy + Math.sin(b.a) * b.r * R;
      ctx.fillStyle = rgba(accent, fade);
      ctx.shadowColor = accent;
      ctx.shadowBlur = 10 * fade;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, 6.283);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillText(b.name, x + 7, y - 6);
    }
  });
  const off = bus.subscribe(() => {
    const m = bus.metrics;
    const cores = m?.cpu?.cores ?? [];
    cores.slice(0, 32).forEach((v, i) => {
      const key = 'c' + i,
        b = blips.get(key) ?? {
          a: (i / Math.max(cores.length, 1)) * 6.283 + 0.3,
          r: 0.5,
          hit: -10,
          name: 'CORE' + (i + 1),
        };
      b.r = clamp(1 - (num(v) ? v : 0) / 110, 0.12, 0.95);
      blips.set(key, b);
    });
    const net = (m?.net?.down ?? 0) + (m?.net?.up ?? 0);
    const nb = blips.get('net') ?? { a: 4.2, r: 0.8, hit: -10, name: 'NET' };
    nb.r = clamp(1 - Math.log10(1 + net) / 8, 0.15, 0.95);
    blips.set('net', nb);
    label.textContent = 'CPU ' + pct(m?.cpu?.total) + '  ·  ↓ ' + rate(m?.net?.down);
  });
  return {
    update() {},
    destroy() {
      stop();
      off();
      c.stop();
    },
  };
}

/* ---------- 两侧弧形仪表 ---------- */
export function arcs(root: HTMLElement, bus: DeskBus, accent: string): WidgetHandle {
  const c = canvasIn(root);
  const val = { cpu: 0, gpu: 0, mem: 0, net: 0 };
  const stop = animate(30, (now) => {
    const { W, H, dpr } = c.size(),
      ctx = c.ctx,
      t = now / 1000;
    if (!W) return;
    const m = bus.metrics;
    val.cpu += ((m?.cpu?.total ?? 0) - val.cpu) * 0.08;
    val.gpu += ((m?.gpu?.util ?? 0) - val.gpu) * 0.08;
    val.mem += ((memPct(m?.mem) ?? 0) - val.mem) * 0.08;
    val.net += (clamp((Math.log10(1 + (m?.net?.down ?? 0)) / 8) * 100, 0, 100) - val.net) * 0.08;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const R = H * 0.9;
    // segmented peripheral arcs, as if curving around the edge of a visor
    const side = (s: number, outer: number, inner: number, title: string, sub: string) => {
      // a large circle whose near edge sits on this side of the widget
      const edge = W * 0.03,
        cx = s < 0 ? edge + R : W - edge - R,
        cy = H / 2;
      const span = 0.9,
        a0 = (s < 0 ? Math.PI : 0) - span / 2;
      for (const [r, v, w] of [
        [R, outer, 14],
        [R - 26, inner, 6],
      ] as [number, number, number][]) {
        const seg = 30;
        for (let i = 0; i < seg; i++) {
          const a = a0 + (span * i) / seg,
            on = i / seg < v / 100;
          ctx.strokeStyle = on ? accent : rgba(accent, 0.12);
          ctx.lineWidth = w;
          ctx.shadowColor = accent;
          ctx.shadowBlur = on ? 10 : 0;
          ctx.beginPath();
          ctx.arc(cx, cy, r, a, a + (span / seg) * 0.72);
          ctx.stroke();
        }
      }
      ctx.shadowBlur = 0;
      // moving ladder ticks
      ctx.strokeStyle = rgba(accent, 0.5);
      ctx.lineWidth = 1;
      for (let i = 0; i < 16; i++) {
        const a = a0 + ((((i / 16 + t * 0.02 * s) % 1) + 1) % 1) * span,
          r1 = R - 44,
          r2 = R - (i % 4 ? 50 : 58);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        ctx.stroke();
      }
      const lx = s < 0 ? edge + 78 : W - edge - 78;
      ctx.textAlign = s < 0 ? 'left' : 'right';
      ctx.fillStyle = '#fff';
      ctx.font = '200 40px "Segoe UI Light", "Segoe UI", sans-serif';
      ctx.fillText(Math.round(outer) + '%', lx, H / 2 + 12);
      ctx.fillStyle = rgba(accent, 0.95);
      ctx.font = '600 11px "Segoe UI", sans-serif';
      ctx.fillText(title, lx, H / 2 - 30);
      ctx.fillText(sub, lx, H / 2 + 36);
    };
    side(-1, val.cpu, val.mem, 'CPU 处理器', '内存 ' + Math.round(val.mem) + '%');
    side(1, val.gpu, val.net, 'GPU 显卡', '下行 ' + rate(m?.net?.down));
  });
  return {
    update() {},
    destroy() {
      stop();
      c.stop();
    },
  };
}

/* ---------- 头盔视野框 ---------- */
export type OverlayProps = { accent?: string; glyphs?: boolean };
export function mountOverlay(
  root: HTMLElement,
  props: OverlayProps,
  bus: DeskBus,
  _ctx: WidgetContext,
): WidgetHandle {
  let p = props;
  const c = canvasIn(root);
  const tl = el('div', 'cdw-ov-tl'),
    tr = el('div', 'cdw-ov-tr'),
    bl = el('div', 'cdw-ov-bl');
  root.append(tl, tr, bl);
  const cols = Array.from({ length: 6 }, () =>
    Array.from({ length: 18 }, () => Math.floor(Math.random() * 65536)),
  );
  let flash = 0;
  const offMode = onModeChange(() => (flash = 1));
  const stop = animate(30, (now) => {
    const { W, H, dpr } = c.size(),
      ctx = c.ctx,
      t = now / 1000,
      accent = resolveAccent(p.accent ?? 'mode', '#ff3b3b', bus);
    if (!W) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // the visor's curved edge: dark rim, tinted glass
    const vg = ctx.createRadialGradient(
      W / 2,
      H / 2,
      Math.min(W, H) * 0.42,
      W / 2,
      H / 2,
      Math.max(W, H) * 0.72,
    );
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(0.75, rgba(accent, 0.06));
    vg.addColorStop(1, 'rgba(0,0,0,.78)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    // curved frame lines top and bottom
    ctx.strokeStyle = rgba(accent, 0.55);
    ctx.lineWidth = 1.5;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(W * 0.18, H * 0.06);
    ctx.quadraticCurveTo(W / 2, -H * 0.02, W * 0.82, H * 0.06);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(W * 0.14, H * 0.94);
    ctx.quadraticCurveTo(W / 2, H * 1.03, W * 0.86, H * 0.94);
    ctx.stroke();
    ctx.shadowBlur = 0;
    // corner brackets
    ctx.lineWidth = 2;
    ctx.strokeStyle = accent;
    const k = Math.min(W, H) * 0.06,
      m = Math.min(W, H) * 0.03;
    for (const [x, y, sx, sy] of [
      [m, m, 1, 1],
      [W - m, m, -1, 1],
      [m, H - m, 1, -1],
      [W - m, H - m, -1, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(x, y + sy * k);
      ctx.lineTo(x, y);
      ctx.lineTo(x + sx * k, y);
      ctx.stroke();
    }
    // side glyph columns
    if (p.glyphs !== false) {
      ctx.font = '10px Consolas, monospace';
      ctx.fillStyle = rgba(accent, 0.35);
      cols.forEach((col, ci) => {
        if (Math.random() < 0.15) (col.unshift(Math.floor(Math.random() * 65536)), col.pop());
        const x = ci < 3 ? W * 0.012 + ci * 40 : W - W * 0.012 - (ci - 2) * 40;
        col.forEach((v, i) =>
          ctx.fillText(v.toString(16).toUpperCase().padStart(4, '0'), x, H * 0.3 + i * 14),
        );
      });
    }
    // slow scan band and glass glint
    const y = ((t * 60) % (H + 300)) - 150;
    const sb = ctx.createLinearGradient(0, y - 80, 0, y + 80);
    sb.addColorStop(0, rgba(accent, 0));
    sb.addColorStop(0.5, rgba(accent, 0.05));
    sb.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = sb;
    ctx.fillRect(0, y - 80, W, 160);
    const gl = ctx.createLinearGradient(W * 0.1, 0, W * 0.5, H);
    gl.addColorStop(0, 'rgba(255,255,255,0)');
    gl.addColorStop(0.48, 'rgba(255,255,255,.035)');
    gl.addColorStop(0.52, 'rgba(255,255,255,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(0, 0, W, H);
    // a flash of the new colour when the mode switches
    if (flash > 0) {
      flash = Math.max(0, flash - 0.03);
      ctx.fillStyle = rgba(accent, flash * 0.35);
      ctx.fillRect(0, 0, W, H);
    }
    const n = new Date(),
      mt = bus.metrics;
    root.style.setProperty('--cdw-accent', accent);
    tl.textContent = (bus.mode === 'work' ? 'WORK' : 'PLAY') + ' MODE · ' + deskModeNames[bus.mode];
    tr.textContent =
      two(n.getHours()) +
      ':' +
      two(n.getMinutes()) +
      ':' +
      two(n.getSeconds()) +
      '  ' +
      (mt?.user ?? '') +
      '@' +
      (mt?.host ?? '');
    bl.textContent =
      'SYS ' +
      pct(mt?.cpu?.total) +
      ' · MEM ' +
      pct(memPct(mt?.mem)) +
      ' · NET ↓' +
      rate(mt?.net?.down);
  });
  return {
    update(next) {
      p = next as OverlayProps;
    },
    destroy() {
      stop();
      offMode();
      c.stop();
    },
  };
}

/* ---------- 模式切换 ---------- */
export type ModeSwitchProps = {
  work_color?: string;
  play_color?: string;
  auto?: boolean;
  work_start?: number;
  work_end?: number;
};
export function mountModeSwitch(
  root: HTMLElement,
  props: ModeSwitchProps,
  bus: DeskBus,
  ctx: WidgetContext,
): WidgetHandle {
  let p = props;
  const pill = el('div', 'cdw-mode'),
    work = el('button', 'cdw-mode-btn', ''),
    play = el('button', 'cdw-mode-btn', ''),
    note = el('div', 'cdw-mode-note');
  work.append(el('b', '', '工作'), el('small', '', 'WORK'));
  play.append(el('b', '', '娱乐'), el('small', '', 'PLAY'));
  pill.append(work, play);
  root.append(pill, note);
  work.type = play.type = 'button';
  work.disabled = play.disabled = !ctx.interactive;
  const schedule = () => {
    const h = new Date().getHours(),
      s = num(p.work_start) ? p.work_start : 8,
      e = num(p.work_end) ? p.work_end : 18;
    return (s <= e ? h >= s && h < e : h >= s || h < e) ? 'work' : 'play';
  };
  let lastAuto = '';
  const apply = () => {
    bus.setModeColors({
      work: hexColor(p.work_color, '#ff3b3b'),
      play: hexColor(p.play_color, '#36c6ff'),
    });
    if (p.auto !== false) {
      const want = schedule();
      if (want !== lastAuto) {
        lastAuto = want;
        bus.setMode(want);
      }
    }
  };
  const paint = () => {
    root.style.setProperty('--cdw-work', bus.modeColors.work);
    root.style.setProperty('--cdw-play', bus.modeColors.play);
    work.classList.toggle('on', bus.mode === 'work');
    play.classList.toggle('on', bus.mode === 'play');
    work.setAttribute('aria-pressed', String(bus.mode === 'work'));
    play.setAttribute('aria-pressed', String(bus.mode === 'play'));
    const s = num(p.work_start) ? p.work_start : 8,
      e = num(p.work_end) ? p.work_end : 18;
    note.textContent =
      p.auto !== false ? `自动：${two(s)}:00–${two(e)}:00 工作，其余时间娱乐` : '手动切换';
  };
  const wash = (mode: DeskMode, from: HTMLElement) => {
    const r = from.getBoundingClientRect(),
      w = el('div', 'cdw-mode-wash'),
      banner = el('div', 'cdw-mode-banner');
    w.style.setProperty('--x', r.left + r.width / 2 + 'px');
    w.style.setProperty('--y', r.top + r.height / 2 + 'px');
    w.style.setProperty('--c', bus.modeColors[mode]);
    banner.style.setProperty('--c', bus.modeColors[mode]);
    banner.append(
      el('b', '', deskModeNames[mode]),
      el('small', '', mode === 'work' ? 'WORK MODE ENGAGED' : 'ENTERTAINMENT MODE'),
    );
    document.body.append(w, banner);
    setTimeout(() => w.remove(), 1100);
    setTimeout(() => banner.remove(), 1800);
  };
  const choose = (mode: DeskMode, b: HTMLElement) => {
    if (bus.mode === mode) return;
    bus.setMode(mode);
    wash(mode, b);
  };
  if (ctx.interactive) {
    for (const [b, m] of [
      [work, 'work'],
      [play, 'play'],
    ] as [HTMLElement, DeskMode][]) {
      b.addEventListener('mousedown', (e) => e.stopPropagation());
      b.addEventListener('click', () => choose(m, b));
    }
  }
  apply();
  paint();
  const off = bus.subscribe(paint);
  const timer = setInterval(apply, 30000);
  return {
    update(next) {
      p = next as ModeSwitchProps;
      lastAuto = '';
      apply();
      paint();
    },
    destroy() {
      off();
      clearInterval(timer);
    },
  };
}

export const modeAccentHint = (p: MonitorProps) => p.accent === 'mode';
