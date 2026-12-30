import type { DeskBus } from './bus';
import { animate, el, lerp, resolveAccent, rgba, rnd, watchRasterSize } from './util';
import type { WidgetContext, WidgetHandle } from './types';

export type BackdropProps = { variant?: string; accent?: string; motion?: string };
export const backdropVariants = [
  ['deepspace', '深空全息'],
  ['sky', '昼夜天空'],
  ['aurora', '极光'],
  ['scanline', '终端扫描'],
  ['warp', '星际跃迁'],
  ['hologrid', '全息网格舱'],
] as const;

const hex = (c: string) => [
  parseInt(c.slice(1, 3), 16),
  parseInt(c.slice(3, 5), 16),
  parseInt(c.slice(5, 7), 16),
];
const mix = (a: string, b: string, k: number) => {
  const x = hex(a),
    y = hex(b);
  return `rgb(${Math.round(lerp(x[0], y[0], k))},${Math.round(lerp(x[1], y[1], k))},${Math.round(lerp(x[2], y[2], k))})`;
};

/** Animated page background drawn on a canvas; follows the time of day for 昼夜天空. */
export function mountBackdrop(
  root: HTMLElement,
  props: BackdropProps,
  bus: DeskBus,
  _ctx: WidgetContext,
): WidgetHandle {
  let p = props;
  const cv = el('canvas', 'cdw-fill');
  root.append(cv);
  const ctx = cv.getContext('2d')!;
  let W = 0,
    H = 0,
    dpr = 1;
  const unsize = watchRasterSize(root, (w, h, scale) => {
    W = w;
    H = h;
    dpr = scale;
    cv.width = Math.max(1, Math.round(w * dpr));
    cv.height = Math.max(1, Math.round(h * dpr));
  });
  const scenes = {
    deepspace: deepspace(),
    sky: sky(),
    aurora: aurora(),
    scanline: scanline(),
    warp: warp(),
    hologrid: hologrid(),
  };
  const stop = animate(30, (now) => {
    if (!W || !H) return;
    const variant = (
      backdropVariants.some(([v]) => v === p.variant) ? p.variant : 'deepspace'
    ) as keyof typeof scenes;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    scenes[variant](
      ctx,
      W,
      H,
      now / 1000,
      resolveAccent(
        p.accent,
        variant === 'scanline' ? '#3dff8e' : variant === 'aurora' ? '#58ffb5' : '#3be3ff',
        bus,
      ),
      p.motion === 'low' ? 0.3 : 1,
    );
  });
  return {
    update(next) {
      p = next as BackdropProps;
    },
    destroy() {
      stop();
      unsize();
    },
  };
}

type Scene = (
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  t: number,
  accent: string,
  motion: number,
) => void;

function deepspace(): Scene {
  const dust = Array.from({ length: 140 }, () => ({
    x: Math.random(),
    y: Math.random(),
    v: rnd(0.00002, 0.00012),
    r: rnd(0.3, 1.6),
    a: rnd(0.2, 0.8),
  }));
  return (ctx, W, H, t, accent, motion) => {
    const g = ctx.createRadialGradient(
      W * 0.58,
      H * 0.46,
      0,
      W * 0.58,
      H * 0.46,
      Math.max(W, H) * 0.8,
    );
    g.addColorStop(0, '#062238');
    g.addColorStop(0.55, '#020c18');
    g.addColorStop(1, '#01050b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const neb = ctx.createRadialGradient(W * 0.2, H * 0.8, 0, W * 0.2, H * 0.8, W * 0.5);
    neb.addColorStop(0, rgba(accent, 0.08));
    neb.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = rgba(accent, 0.09);
    for (let x = 24; x < W; x += 48) for (let y = 24; y < H; y += 48) ctx.fillRect(x, y, 1.2, 1.2);
    for (const d of dust) {
      d.y -= d.v * 33 * motion;
      if (d.y < 0) d.y = 1;
      ctx.fillStyle = rgba(accent, d.a * (0.6 + 0.4 * Math.sin(t * 2 + d.x * 40)));
      ctx.beginPath();
      ctx.arc(d.x * W, d.y * H, d.r, 0, 6.283);
      ctx.fill();
    }
    const y = ((t * 40 * motion) % (H + 200)) - 100;
    const sl = ctx.createLinearGradient(0, y - 60, 0, y + 60);
    sl.addColorStop(0, rgba(accent, 0));
    sl.addColorStop(0.5, rgba(accent, 0.04));
    sl.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = sl;
    ctx.fillRect(0, y - 60, W, 120);
  };
}

function aurora(): Scene {
  const stars = Array.from({ length: 160 }, () => ({
    x: Math.random(),
    y: Math.random() * 0.7,
    r: rnd(0.3, 1.3),
    p: rnd(0, 6.28),
  }));
  return (ctx, W, H, t, accent, motion) => {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#020818');
    g.addColorStop(1, '#0b1d33');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (const s of stars) {
      ctx.globalAlpha = 0.3 + 0.7 * Math.abs(Math.sin(t * 0.8 + s.p));
      ctx.fillStyle = '#fff';
      ctx.fillRect(s.x * W, s.y * H, s.r, s.r);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter';
    for (let band = 0; band < 3; band++) {
      const base = H * (0.25 + band * 0.09),
        c = band === 1 ? '#7a6bff' : accent;
      for (let x = 0; x < W; x += 6) {
        const y =
          base +
          Math.sin(x / 210 + t * 0.35 * motion + band) * 46 +
          Math.sin(x / 90 + t * 0.6 * motion) * 14;
        const h = 120 + Math.sin(x / 130 + t * 0.5 * motion + band * 2) * 70;
        const lg = ctx.createLinearGradient(0, y - h, 0, y);
        lg.addColorStop(0, rgba(c, 0));
        lg.addColorStop(1, rgba(c, 0.09));
        ctx.fillStyle = lg;
        ctx.fillRect(x, y - h, 7, h);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#06101c';
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 20)
      ctx.lineTo(x, H * 0.86 + Math.sin(x / 160) * 18 + Math.sin(x / 47) * 6);
    ctx.lineTo(W, H);
    ctx.fill();
  };
}

function scanline(): Scene {
  const cols = Array.from({ length: 60 }, () => ({ y: Math.random(), v: rnd(0.002, 0.008) }));
  return (ctx, W, H, _t, accent, motion) => {
    ctx.fillStyle = '#030805';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = rgba(accent, 0.05);
    ctx.font = '14px Consolas, monospace';
    cols.forEach((c, i) => {
      c.y += c.v * motion;
      if (c.y > 1.1) c.y = -0.1;
      const x = (i / cols.length) * W;
      for (let k = 0; k < 10; k++)
        ctx.fillText(
          String.fromCharCode(0x30a0 + ((i * 7 + k * 13) % 90)),
          x,
          (c.y - k * 0.02) * H,
        );
    });
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
  };
}

function sky(): Scene {
  const SKY: [number, string, string, number][] = [
    [0, '#070d26', '#16224a', 1],
    [4.5, '#0b1640', '#243463', 1],
    [6, '#3d4f8f', '#f2a27a', 0.45],
    [7.5, '#6fa8e6', '#ffd6b0', 0.05],
    [10, '#3f9be8', '#bfe6ff', 0],
    [15.5, '#4aa0e8', '#cfeaff', 0],
    [17.5, '#5767b8', '#ffb070', 0.1],
    [19, '#2b2f6e', '#d0748a', 0.5],
    [20.5, '#0d1638', '#2a2f62', 0.95],
    [24, '#070d26', '#16224a', 1],
  ];
  const at = (h: number) => {
    for (let i = 0; i < SKY.length - 1; i++) {
      const a = SKY[i],
        b = SKY[i + 1];
      if (h >= a[0] && h <= b[0]) {
        const k = (h - a[0]) / (b[0] - a[0]);
        return { top: mix(a[1], b[1], k), bottom: mix(a[2], b[2], k), night: lerp(a[3], b[3], k) };
      }
    }
    return { top: SKY[0][1], bottom: SKY[0][2], night: 1 };
  };
  const stars = Array.from({ length: 180 }, () => ({
    x: Math.random(),
    y: Math.random() * 0.62,
    r: rnd(0.3, 1.5),
    p: rnd(0, 6.28),
    s: rnd(0.5, 1.6),
  }));
  const clouds = Array.from({ length: 7 }, () => ({
    x: Math.random() * 1.2,
    y: rnd(0.06, 0.34),
    s: rnd(0.6, 1.4),
    v: rnd(0.000006, 0.000016),
    puffs: Array.from({ length: 6 }, (_, i) => [
      i * 0.32 + rnd(-0.08, 0.08),
      rnd(-0.18, 0.12),
      rnd(0.42, 0.7),
    ]),
  }));
  const flies = Array.from({ length: 26 }, () => ({
    x: Math.random(),
    y: rnd(0.62, 0.95),
    p: rnd(0, 6.28),
    v: rnd(0.3, 0.9),
  }));
  const butterflies = Array.from({ length: 3 }, (_, i) => ({
    x: Math.random(),
    y: rnd(0.6, 0.8),
    p: rnd(0, 6.28),
    c: ['#ff8fb1', '#ffd35c', '#8fd3ff'][i],
  }));
  const birds = Array.from({ length: 5 }, (_, i) => ({
    x: -0.1 - i * 0.04,
    y: 0.22 + i * 0.015,
    v: rnd(0.00003, 0.00005),
  }));
  const trees = Array.from({ length: 9 }, () => ({ x: Math.random(), s: rnd(0.7, 1.25) }));
  const blades = Array.from({ length: 160 }, () => ({
    x: Math.random(),
    h: rnd(8, 20),
    p: rnd(0, 6.28),
  }));
  let shooting: { x: number; y: number; life: number } | null = null;
  const ridge = (H: number, y0: number, amp: number, len: number, shift: number, x: number) =>
    y0 * H +
    Math.sin(x / len + shift) * amp +
    Math.sin(x / (len * 0.37) + shift * 2.3) * amp * 0.32;
  return (ctx, W, H, t, _accent, motion) => {
    const n = new Date(),
      h = n.getHours() + n.getMinutes() / 60,
      s = at(h),
      night = s.night,
      day = 1 - night;
    const fill = (
      y0: number,
      amp: number,
      len: number,
      shift: number,
      f: string | CanvasGradient,
    ) => {
      ctx.fillStyle = f;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x < W; x += 12) ctx.lineTo(x, ridge(H, y0, amp, len, shift, x));
      ctx.lineTo(W, ridge(H, y0, amp, len, shift, W));
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
    };
    const g = ctx.createLinearGradient(0, 0, 0, H * 0.8);
    g.addColorStop(0, s.top);
    g.addColorStop(1, s.bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    if (night > 0.05) {
      for (const st of stars) {
        ctx.globalAlpha = night * (0.3 + 0.7 * Math.abs(Math.sin(t * st.s + st.p)));
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(st.x * W, st.y * H, st.r, 0, 6.283);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (!shooting && Math.random() < 0.002 * night * motion)
        shooting = { x: rnd(0.2, 0.9) * W, y: rnd(0.05, 0.3) * H, life: 0 };
      if (shooting) {
        shooting.life += 0.033;
        const k = shooting.life,
          x = shooting.x - k * 520,
          y = shooting.y + k * 220;
        const sg = ctx.createLinearGradient(x, y, x + 120, y - 50);
        sg.addColorStop(0, `rgba(255,255,255,${1 - k})`);
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = sg;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 120, y - 50);
        ctx.stroke();
        if (k >= 1) shooting = null;
      }
    }
    const isDay = h >= 6 && h < 19,
      arc = isDay ? (h - 6) / 13 : (h >= 19 ? h - 19 : h + 5) / 11,
      bx = W * (0.12 + 0.76 * arc),
      by = H * (0.5 - 0.36 * Math.sin(Math.PI * arc));
    const halo = ctx.createRadialGradient(bx, by, 0, bx, by, isDay ? 160 : 120);
    halo.addColorStop(0, isDay ? 'rgba(255,240,190,.75)' : 'rgba(220,230,255,.45)');
    halo.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(bx, by, isDay ? 160 : 120, 0, 6.283);
    ctx.fill();
    if (isDay) {
      const sg = ctx.createRadialGradient(bx - 10, by - 10, 4, bx, by, 40);
      sg.addColorStop(0, '#fffbe6');
      sg.addColorStop(1, '#ffd36b');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(bx, by, 38, 0, 6.283);
      ctx.fill();
    } else {
      ctx.fillStyle = '#fff6d8';
      ctx.beginPath();
      ctx.arc(bx, by, 30, 0, 6.283);
      ctx.fill();
      ctx.fillStyle = 'rgba(200,190,160,.35)';
      for (const [dx, dy, r] of [
        [-9, -6, 6],
        [8, 6, 4.5],
        [2, -12, 3.2],
      ]) {
        ctx.beginPath();
        ctx.arc(bx + dx, by + dy, r, 0, 6.283);
        ctx.fill();
      }
    }
    for (const c of clouds) {
      c.x = (c.x + c.v * 33 * motion) % 1.4;
      const x = (c.x - 0.2) * W,
        y = c.y * H,
        sz = c.s * 70;
      ctx.globalAlpha = 0.55 + 0.4 * day;
      for (const [dx, dy, r] of c.puffs) {
        const px = x + dx * sz * 2.2,
          py = y + dy * sz,
          rr = r * sz;
        const cg = ctx.createRadialGradient(px, py - rr * 0.3, rr * 0.1, px, py, rr);
        cg.addColorStop(0, night > 0.5 ? '#8d97c4' : '#ffffff');
        cg.addColorStop(1, night > 0.5 ? 'rgba(80,90,140,0)' : 'rgba(255,255,255,0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(px, py, rr, 0, 6.283);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    if ((h > 16.5 && h < 19.5) || (h > 5.5 && h < 8)) {
      ctx.strokeStyle = 'rgba(40,30,60,.7)';
      ctx.lineWidth = 1.6;
      for (const b of birds) {
        b.x += b.v * 33 * motion;
        if (b.x > 1.1) b.x = -0.1;
        const x = b.x * W,
          y = b.y * H + Math.sin(t * 2 + b.x * 20) * 4,
          w = 8 + Math.sin(t * 9 + b.x * 30) * 3;
        ctx.beginPath();
        ctx.moveTo(x - 9, y - w * 0.4);
        ctx.quadraticCurveTo(x - 4, y - 1, x, y);
        ctx.quadraticCurveTo(x + 4, y - 1, x + 9, y - w * 0.4);
        ctx.stroke();
      }
    }
    fill(0.62, 38, 260, 0.4, night > 0.5 ? '#1a2550' : '#9db8e0');
    const hg = ctx.createLinearGradient(0, H * 0.66, 0, H);
    hg.addColorStop(0, night > 0.5 ? '#1d3352' : mix('#7ccf7a', '#2c4a52', night));
    hg.addColorStop(1, night > 0.5 ? '#13233d' : mix('#4fa85c', '#1a2c3a', night));
    fill(0.72, 24, 190, 1.3, hg);
    for (const tr of trees) {
      const x = tr.x * W,
        y = ridge(H, 0.72, 24, 190, 1.3, x),
        sz = tr.s * 20;
      ctx.fillStyle = night > 0.5 ? '#203a4a' : mix('#6b4a2e', '#233040', night);
      ctx.fillRect(x - sz * 0.12, y - sz * 1.2, sz * 0.24, sz * 1.3);
      ctx.fillStyle = night > 0.5 ? '#1b3a3e' : mix('#3f9a52', '#1b3a3e', night);
      for (const [dx, dy, r] of [
        [0, -1.9, 0.9],
        [-0.55, -1.4, 0.7],
        [0.55, -1.4, 0.7],
      ]) {
        ctx.beginPath();
        ctx.arc(x + dx * sz, y + dy * sz, r * sz, 0, 6.283);
        ctx.fill();
      }
    }
    const ng = ctx.createLinearGradient(0, H * 0.8, 0, H);
    ng.addColorStop(0, night > 0.5 ? '#17324a' : mix('#8fd77f', '#1f3a48', night));
    ng.addColorStop(1, night > 0.5 ? '#0f2236' : mix('#5cb85f', '#122434', night));
    fill(0.84, 14, 130, 2.1, ng);
    ctx.strokeStyle = night > 0.5 ? 'rgba(60,110,120,.55)' : mix('#4ea956', '#2a5a5a', night);
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    for (const b of blades) {
      const x = b.x * W,
        y = ridge(H, 0.84, 14, 130, 2.1, x) + 6,
        sw = Math.sin(t * 1.6 * motion + b.p) * 4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + sw * 0.4, y - b.h * 0.6, x + sw, y - b.h);
      ctx.stroke();
    }
    if (night > 0.3) {
      for (const f of flies) {
        f.p += 0.02 * f.v * motion;
        const x = (f.x + Math.sin(f.p * 0.7) * 0.03) * W,
          y = (f.y + Math.cos(f.p) * 0.02) * H,
          a = (0.4 + 0.6 * Math.abs(Math.sin(f.p * 2.3))) * night;
        const fg = ctx.createRadialGradient(x, y, 0, x, y, 10);
        fg.addColorStop(0, `rgba(255,245,150,${a})`);
        fg.addColorStop(1, 'rgba(255,245,150,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(x, y, 10, 0, 6.283);
        ctx.fill();
      }
    } else {
      for (const b of butterflies) {
        b.p += 0.04 * motion;
        b.x += Math.sin(b.p * 0.3) * 0.0008 * motion;
        if (b.x > 1.05) b.x = -0.05;
        if (b.x < -0.05) b.x = 1.05;
        const x = b.x * W,
          y = b.y * H + Math.sin(b.p * 0.8) * 18,
          f = Math.abs(Math.sin(b.p * 3));
        ctx.fillStyle = b.c;
        for (const sd of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(x + sd * 5 * f, y, 6 * f + 1, 8, sd * 0.4, 0, 6.283);
          ctx.fill();
        }
        ctx.fillStyle = '#3a2a2a';
        ctx.fillRect(x - 0.8, y - 5, 1.6, 10);
      }
    }
    const vg = ctx.createRadialGradient(
      W / 2,
      H * 0.45,
      Math.min(W, H) * 0.3,
      W / 2,
      H * 0.5,
      Math.max(W, H) * 0.75,
    );
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(0,0,0,${0.12 + 0.2 * night})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  };
}

function warp(): Scene {
  const stars = Array.from({ length: 420 }, () => ({
    x: rnd(-1, 1),
    y: rnd(-1, 1),
    z: rnd(0.05, 1),
  }));
  return (ctx, W, H, t, accent, motion) => {
    const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.7);
    g.addColorStop(0, '#0a1020');
    g.addColorStop(1, '#010206');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const core = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.min(W, H) * 0.45);
    core.addColorStop(0, rgba(accent, 0.16));
    core.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = core;
    ctx.fillRect(0, 0, W, H);
    const speed = 0.006 * motion,
      f = Math.min(W, H) * 0.5;
    ctx.lineCap = 'round';
    for (const s of stars) {
      const pz = s.z;
      s.z -= speed;
      if (s.z <= 0.02) {
        s.x = rnd(-1, 1);
        s.y = rnd(-1, 1);
        s.z = 1;
        continue;
      }
      const x1 = W / 2 + (s.x / pz) * f * 0.3,
        y1 = H / 2 + (s.y / pz) * f * 0.3,
        x2 = W / 2 + (s.x / s.z) * f * 0.3,
        y2 = H / 2 + (s.y / s.z) * f * 0.3;
      const a = Math.min(1, (1 - s.z) * 1.4);
      ctx.strokeStyle = s.z < 0.3 ? rgba(accent, a) : `rgba(220,235,255,${a})`;
      ctx.lineWidth = (1 - s.z) * 2.6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.strokeStyle = rgba(accent, 0.08 + 0.04 * Math.sin(t * 2));
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, ((t * 80 * motion + i * 140) % 700) * (Math.min(W, H) / 700), 0, 6.283);
      ctx.stroke();
    }
  };
}

function hologrid(): Scene {
  const pillars = Array.from({ length: 9 }, () => ({
    x: rnd(0.05, 0.95),
    h: rnd(0.15, 0.5),
    p: rnd(0, 6.28),
  }));
  return (ctx, W, H, t, accent, motion) => {
    const horizon = H * 0.55;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#02050c');
    g.addColorStop(0.55, '#06101e');
    g.addColorStop(1, '#010308');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createLinearGradient(0, horizon - 120, 0, horizon + 40);
    glow.addColorStop(0, rgba(accent, 0));
    glow.addColorStop(0.75, rgba(accent, 0.22));
    glow.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, horizon - 120, W, 160);
    ctx.strokeStyle = rgba(accent, 0.35);
    ctx.lineWidth = 1;
    // receding floor grid
    const off = (t * 0.6 * motion) % 1;
    for (let i = 0; i < 24; i++) {
      const z = (i + off) / 24,
        y = horizon + (H - horizon) * z * z;
      ctx.globalAlpha = z;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (let i = -20; i <= 20; i++) {
      ctx.beginPath();
      ctx.moveTo(W / 2 + i * 12, horizon);
      ctx.lineTo(W / 2 + i * W * 0.09, H);
      ctx.stroke();
    }
    // a mirrored ceiling grid, fainter
    ctx.strokeStyle = rgba(accent, 0.1);
    for (let i = 0; i < 12; i++) {
      const z = (i + off) / 12,
        y = horizon - 140 - (horizon - 140) * z * z;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    // light pillars
    for (const p of pillars) {
      const x = p.x * W,
        h = H * p.h * (0.8 + 0.2 * Math.sin(t + p.p)),
        pg = ctx.createLinearGradient(0, horizon - h, 0, horizon);
      pg.addColorStop(0, rgba(accent, 0));
      pg.addColorStop(1, rgba(accent, 0.25));
      ctx.fillStyle = pg;
      ctx.fillRect(x - 2, horizon - h, 4, h);
    }
  };
}
