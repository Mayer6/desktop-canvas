import type { DeskBus, DeskMetrics } from './bus';
import {
  NA,
  animate,
  clamp,
  el,
  gb,
  memPct,
  num,
  onModeChange,
  pct,
  rate,
  resolveAccent,
  rgba,
  two,
  uptime,
  watchSize,
  watchRasterSize,
} from './util';
import type { WidgetContext, WidgetHandle } from './types';
import { arcs, radar, visor } from './hud';

type Maker = (root: HTMLElement, bus: DeskBus, accent: string, p: MonitorProps) => WidgetHandle;

export type MonitorProps = { variant?: string; accent?: string; title?: string };
export const monitorVariants = [
  ['ring', '全息星环'],
  ['cards', '信息卡'],
  ['terminal', '字符终端'],
  ['mini', '迷你状态'],
  ['graph', '负载曲线'],
  ['visor', '头盔准星'],
  ['radar', '雷达扫描'],
  ['arcs', '两侧弧形仪表'],
] as const;

export const sysDisk = (m: DeskMetrics | null) =>
  (m?.disks ?? []).find((x) => x.system) ?? (m?.disks ?? [])[0];
export const diskPct = (m: DeskMetrics | null) => {
  const s = sysDisk(m);
  return s && s.total > 0 ? (s.used / s.total) * 100 : null;
};

/** This machine's CPU, GPU, memory, disks and network in one of several looks. */
export function mountMonitor(
  root: HTMLElement,
  props: MonitorProps,
  bus: DeskBus,
  _ctx: WidgetContext,
): WidgetHandle {
  let p = props,
    inner: WidgetHandle | null = null;
  function build() {
    inner?.destroy();
    root.replaceChildren();
    const variant = monitorVariants.some(([v]) => v === p.variant) ? p.variant! : 'ring';
    root.dataset.variant = variant;
    const accent = resolveAccent(
      p.accent,
      variant === 'terminal' ? '#3dff8e' : variant === 'mini' ? '#4f7dff' : '#3be3ff',
      bus,
    );
    root.style.setProperty('--cdw-accent', accent);
    const makers: Record<string, Maker> = {
      ring,
      cards,
      terminal,
      mini,
      graph,
      visor,
      radar,
      arcs,
    };
    const make = makers[variant] ?? ring;
    inner = make(root, bus, accent, p);
  }
  build();
  // An accent that follows the work/entertainment mode repaints on a switch.
  const offMode = onModeChange(() => {
    if (p.accent === 'mode') build();
  });
  return {
    update(next) {
      const v =
        (next as MonitorProps).variant !== p.variant || (next as MonitorProps).accent !== p.accent;
      p = next as MonitorProps;
      if (v) build();
    },
    destroy() {
      offMode();
      inner?.destroy();
    },
  };
}

/* ---------- 全息星环 ---------- */
function ring(root: HTMLElement, bus: DeskBus, accent: string): WidgetHandle {
  const cv = el('canvas', 'cdw-fill');
  root.append(cv);
  const ctx = cv.getContext('2d')!;
  const center = el('div', 'cdw-ring-center'),
    clock = el('div', 'cdw-ring-clock', '--:--'),
    date = el('div', 'cdw-ring-date'),
    host = el('div', 'cdw-ring-host');
  center.append(clock, date, host);
  root.append(center);
  const gauges: Record<string, HTMLElement> = {};
  for (const [k, label] of [
    ['cpu', 'CPU'],
    ['gpu', 'GPU'],
    ['mem', '内存'],
    ['disk', '磁盘'],
  ]) {
    const g = el('div', 'cdw-gauge');
    const b = el('b', '', NA);
    g.append(b, el('small', '', label));
    root.append(g);
    gauges[k] = g;
  }
  let W = 0,
    H = 0,
    dpr = 1;
  const g = { cpu: 0, gpu: 0, mem: 0, disk: 0 },
    target = { cpu: 0, gpu: 0, mem: 0, disk: 0 };
  const parts = Array.from({ length: 60 }, () => ({
    a: Math.random() * 6.283,
    r: 0.7 + Math.random() * 0.9,
    v: 0.0005 + Math.random() * 0.002,
    s: Math.random() * 1.4 + 0.3,
  }));
  const place = () => {
    const R = Math.min(W, H) * 0.3;
    const pos: Record<string, [number, number]> = {
      cpu: [-1, -1],
      gpu: [1, -1],
      mem: [-1, 1],
      disk: [1, 1],
    };
    for (const k in gauges) {
      const [sx, sy] = pos[k];
      gauges[k].style.left = W / 2 + sx * R * 1.55 + 'px';
      gauges[k].style.top = H / 2 + sy * R * 1.02 + 'px';
    }
  };
  const unsize = watchRasterSize(root, (w, h, scale) => {
    W = w;
    H = h;
    dpr = scale;
    cv.width = Math.max(1, Math.round(w * dpr));
    cv.height = Math.max(1, Math.round(h * dpr));
    place();
  });
  const arc = (r: number, a0: number, a1: number, color: string, width: number, glow = 0) => {
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, r, a0, a1);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.shadowColor = color;
    ctx.shadowBlur = glow;
    ctx.stroke();
    ctx.shadowBlur = 0;
  };
  const stop = animate(30, (now) => {
    const t = now / 1000,
      cx = W / 2,
      cy = H / 2,
      R = Math.min(W, H) * 0.3;
    for (const k of Object.keys(g) as (keyof typeof g)[]) g[k] += (target[k] - g[k]) * 0.08;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.9);
    bg.addColorStop(0, rgba(accent, 0.1));
    bg.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = rgba(accent, 0.25);
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 6]);
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.5, 0, 6.283);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * 6.283 + t * 0.05,
        long = i % 10 === 0,
        r1 = R * 1.38,
        r2 = r1 - (long ? 12 : 5);
      ctx.strokeStyle = rgba(accent, long ? 0.6 : 0.25);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }
    const base = -Math.PI * 0.75,
      span = Math.PI * 1.5;
    const rings: [keyof typeof g, number, string][] = [
      ['cpu', 1.12, accent],
      ['gpu', 0.98, '#34ffd2'],
      ['mem', 0.84, '#6a9bff'],
    ];
    for (const [k, rr, c] of rings) {
      arc(R * rr, base, base + span, rgba(accent, 0.12), 6);
      arc(R * rr, base, base + (span * clamp(g[k], 0, 100)) / 100, c, 5, 14);
    }
    arc(R * 0.66, t * 0.6, t * 0.6 + 1.2, rgba(accent, 0.7), 2, 8);
    arc(R * 0.66, t * 0.6 + 3.14, t * 0.6 + 3.9, rgba(accent, 0.45), 2);
    ctx.strokeStyle = rgba(accent, 0.35);
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.55, -t * 0.3, -t * 0.3 + 6.283);
    ctx.stroke();
    ctx.setLineDash([]);
    const sweep = (t * 0.9) % 6.283,
      sg = ctx.createConicGradient ? ctx.createConicGradient(sweep - 0.7, cx, cy) : null;
    if (sg) {
      sg.addColorStop(0, rgba(accent, 0));
      sg.addColorStop(0.11, rgba(accent, 0.22));
      sg.addColorStop(0.112, rgba(accent, 0));
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.36, 0, 6.283);
      ctx.fill();
    }
    for (const q of parts) {
      q.a += q.v;
      ctx.fillStyle = rgba(accent, 0.6);
      ctx.beginPath();
      ctx.arc(
        cx + Math.cos(q.a) * R * q.r * 1.4,
        cy + Math.sin(q.a) * R * q.r * 1.4,
        q.s,
        0,
        6.283,
      );
      ctx.fill();
    }
    ctx.strokeStyle = rgba(accent, 0.35);
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const a = Math.atan2(sy * 1.02, sx * 1.55),
        ex = cx + Math.cos(a) * R * 1.4,
        ey = cy + Math.sin(a) * R * 1.4,
        gx = cx + sx * R * 1.55 - sx * 42,
        gy = cy + sy * R * 1.02 + (sy < 0 ? 22 : -30);
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(ex, ey, 2.5, 0, 6.283);
      ctx.fill();
    }
    const n = new Date();
    clock.textContent = two(n.getHours()) + ':' + two(n.getMinutes()) + ':' + two(n.getSeconds());
    date.textContent =
      n.getFullYear() +
      '.' +
      two(n.getMonth() + 1) +
      '.' +
      two(n.getDate()) +
      '  周' +
      '日一二三四五六'[n.getDay()];
  });
  const off = bus.subscribe(() => {
    const m = bus.metrics;
    target.cpu = num(m?.cpu?.total) ? m!.cpu!.total! : 0;
    target.gpu = num(m?.gpu?.util) ? m!.gpu!.util! : 0;
    target.mem = memPct(m?.mem) ?? 0;
    target.disk = diskPct(m) ?? 0;
    gauges.cpu.firstChild!.textContent = pct(m?.cpu?.total);
    gauges.gpu.firstChild!.textContent = pct(m?.gpu?.util);
    gauges.mem.firstChild!.textContent = pct(memPct(m?.mem));
    gauges.disk.firstChild!.textContent = pct(diskPct(m));
    host.textContent = (m?.host ?? '').toUpperCase();
  });
  return {
    update() {},
    destroy() {
      stop();
      off();
      unsize();
    },
  };
}

/* ---------- 信息卡 ---------- */
function cards(root: HTMLElement, bus: DeskBus): WidgetHandle {
  const wrap = el('div', 'cdw-cards');
  root.append(wrap);
  const card = (title: string) => {
    const c = el('section', 'cdw-card');
    c.append(el('h3', '', title));
    wrap.append(c);
    return c;
  };
  const sys = card('SYSTEM 系统'),
    cores = card('CORES 核心'),
    net = card('NETWORK 网络'),
    disk = card('STORAGE 存储');
  const rows = (c: HTMLElement, list: [string, string, number?][]) => {
    c.replaceChildren(c.firstChild!);
    for (const [k, v, bar] of list) {
      const r = el('div', 'cdw-row');
      r.append(el('span', '', k), el('b', '', v));
      c.append(r);
      if (bar !== undefined) {
        const b = el('div', 'cdw-bar' + (num(bar) && bar >= 90 ? ' warn' : ''));
        const i = el('i');
        i.style.width = (num(bar) ? clamp(bar, 0, 100) : 0) + '%';
        b.append(i);
        c.append(b);
      }
    }
  };
  const off = bus.subscribe(() => {
    const m = bus.metrics;
    if (!m) return;
    rows(sys, [
      ['主机', m.host || NA],
      ['用户', m.user || NA],
      ['处理器', m.cpu?.name || NA],
      ['显卡', m.gpu?.name || NA],
      ['运行', uptime(m.uptime)],
      ['地址', m.net?.ip || NA],
    ]);
    cores.replaceChildren(cores.firstChild!);
    const grid = el('div', 'cdw-cores'),
      list = m.cpu?.cores ?? [];
    grid.style.gridTemplateColumns = `repeat(${clamp(list.length || 1, 1, 16)},1fr)`;
    for (const v of list.slice(0, 32)) {
      const i = el('i');
      i.style.height = (num(v) ? clamp(v, 2, 100) : 2) + '%';
      grid.append(i);
    }
    cores.append(grid);
    const cr = el('div', 'cdw-row');
    cr.append(el('span', '', (list.length || '?') + ' 线程'), el('b', '', pct(m.cpu?.total)));
    cores.append(cr);
    rows(net, [
      ['上行', rate(m.net?.up)],
      ['下行', rate(m.net?.down)],
    ]);
    rows(
      disk,
      (m.disks ?? [])
        .slice(0, 5)
        .map(
          (x) =>
            [
              x.name + (x.label ? ' ' + x.label : ''),
              gb(x.used) + ' / ' + gb(x.total),
              x.total > 0 ? (x.used / x.total) * 100 : undefined,
            ] as [string, string, number?],
        ),
    );
  });
  return { update() {}, destroy: off };
}

/* ---------- 字符终端 ---------- */
function terminal(root: HTMLElement, bus: DeskBus): WidgetHandle {
  const term = el('pre', 'cdw-term');
  root.append(term);
  const log: [string, string][] = [];
  let prev: DeskMetrics | null = null;
  const stamp = () => {
    const n = new Date();
    return '[' + two(n.getHours()) + ':' + two(n.getMinutes()) + ':' + two(n.getSeconds()) + '] ';
  };
  const note = (cls: string, t: string) => {
    log.push([cls, stamp() + t]);
    if (log.length > 6) log.shift();
  };
  note('dim', 'desktop canvas');
  const bar = (v: number | null | undefined, n: number) => {
    const f = num(v) ? Math.round((clamp(v, 0, 100) / 100) * n) : 0;
    return '[' + '█'.repeat(f) + '░'.repeat(n - f) + ']';
  };
  const spark = (a: (number | null)[]) =>
    a
      .slice(-24)
      .map((v) => (v === null ? ' ' : '▁▂▃▄▅▆▇█'[clamp(Math.round((v / 100) * 7), 0, 7)]))
      .join('');
  const line = (parts: [string, string][]) => {
    const l = el('div');
    for (const [cls, t] of parts) l.append(el('span', cls, t));
    term.append(l);
  };
  const draw = () => {
    const m = bus.metrics;
    term.replaceChildren();
    if (!m) {
      line([['dim', '等待本机数据…']]);
      return;
    }
    if (prev) {
      const c = m.cpu?.total,
        pc = prev.cpu?.total;
      if (num(c) && num(pc) && c >= 90 && pc < 90) note('warn', 'CPU 负载 ' + pct(c));
    }
    prev = m;
    const n = new Date(),
      mem = memPct(m.mem);
    line([
      ['dim', '┌─ '],
      ['hi', 'SYSTEM'],
      ['dim', ' ── '],
      ['', (m.host || '') + ' '],
      [
        'dim',
        '── ' +
          n.getFullYear() +
          '-' +
          two(n.getMonth() + 1) +
          '-' +
          two(n.getDate()) +
          ' ' +
          two(n.getHours()) +
          ':' +
          two(n.getMinutes()) +
          ':' +
          two(n.getSeconds()),
      ],
    ]);
    line([
      ['', 'CPU  '],
      [num(m.cpu?.total) && m.cpu!.total! >= 90 ? 'warn' : '', bar(m.cpu?.total, 24)],
      ['hi', ' ' + pct(m.cpu?.total).padStart(4)],
      ['dim', '  ' + (m.cpu?.name || NA)],
    ]);
    const cores = m.cpu?.cores ?? [];
    if (cores.length)
      line([
        ['dim', '     '],
        [
          '',
          cores
            .slice(0, 48)
            .map((v) => '▁▂▃▄▅▆▇█'[clamp(Math.round(((num(v) ? v : 0) / 100) * 7), 0, 7)])
            .join(''),
        ],
        ['dim', '  ' + cores.length + ' 线程'],
      ]);
    line([
      ['', 'GPU  '],
      ['', bar(m.gpu?.util, 24)],
      ['hi', ' ' + pct(m.gpu?.util).padStart(4)],
      [
        'dim',
        '  ' + (m.gpu?.name || NA) + (num(m.gpu?.memUsed) ? '  显存 ' + gb(m.gpu!.memUsed) : ''),
      ],
    ]);
    line([
      ['', 'MEM  '],
      [num(mem) && mem >= 90 ? 'warn' : '', bar(mem, 24)],
      ['hi', ' ' + pct(mem).padStart(4)],
      ['dim', '  ' + (m.mem ? gb(m.mem.used) + ' / ' + gb(m.mem.total) : NA)],
    ]);
    for (const x of (m.disks ?? []).slice(0, 4)) {
      const v = x.total > 0 ? (x.used / x.total) * 100 : null;
      line([
        ['', 'DISK '],
        [num(v) && v >= 90 ? 'warn' : '', bar(v, 24)],
        ['hi', ' ' + pct(v).padStart(4)],
        ['dim', '  ' + x.name + ' ' + gb(x.used) + ' / ' + gb(x.total)],
      ]);
    }
    line([
      ['', 'NET  '],
      ['', '↑ ' + rate(m.net?.up).padEnd(11) + ' ↓ ' + rate(m.net?.down).padEnd(11)],
      ['dim', '  IP ' + (m.net?.ip || NA)],
    ]);
    line([
      ['', 'LOAD '],
      ['', spark(bus.hist.cpu)],
      ['dim', '  cpu 2min'],
    ]);
    line([
      ['', 'UP   '],
      ['hi', uptime(m.uptime)],
      ['dim', '   USER ' + (m.user || NA)],
    ]);
    line([['', '']]);
    for (const [cls, t] of log) line([[cls, t]]);
    const pr = el('div');
    pr.append(
      el('span', 'dim', (m.user || 'user') + '@' + (m.host || 'desk').toLowerCase() + ':~$ '),
      el('span', 'cdw-cursor', ' '),
    );
    term.append(pr);
  };
  const unsize = watchSize(root, (width, height) => {
    term.style.fontSize = clamp(Math.min(width / 40, height / 22), 11, 23) + 'px';
  });
  const off = bus.subscribe(draw);
  return {
    update() {},
    destroy() {
      off();
      unsize();
    },
  };
}

/* ---------- 迷你状态 ---------- */
function mini(root: HTMLElement, bus: DeskBus, _accent: string, p: MonitorProps): WidgetHandle {
  const card = el('div', 'cdw-mini');
  const clock = el('div', 'cdw-mini-clock', '--:--'),
    date = el('div', 'cdw-mini-date'),
    bars = el('div', 'cdw-mini-bars');
  card.append(clock, date, bars);
  if (p.title) card.prepend(el('div', 'cdw-mini-title', p.title));
  root.append(card);
  const tick = () => {
    const n = new Date();
    clock.textContent = two(n.getHours()) + ':' + two(n.getMinutes());
    date.textContent =
      n.getMonth() + 1 + '月' + n.getDate() + '日 周' + '日一二三四五六'[n.getDay()];
  };
  tick();
  const timer = setInterval(tick, 1000);
  const off = bus.subscribe(() => {
    const m = bus.metrics;
    bars.replaceChildren();
    for (const [k, v] of [
      ['CPU', m?.cpu?.total],
      ['内存', memPct(m?.mem)],
      ['磁盘', diskPct(m)],
    ] as [string, number | null | undefined][]) {
      const r = el('div', 'cdw-mini-bar' + (num(v) && v >= 90 ? ' warn' : ''));
      const i = el('i');
      i.style.width = (num(v) ? clamp(v, 0, 100) : 0) + '%';
      r.append(el('span', '', k), el('b', '', pct(v)), i);
      bars.append(r);
    }
  });
  return {
    update() {},
    destroy() {
      clearInterval(timer);
      off();
    },
  };
}

/* ---------- 负载曲线 ---------- */
function graph(root: HTMLElement, bus: DeskBus, accent: string): WidgetHandle {
  const cv = el('canvas', 'cdw-fill');
  root.append(cv, el('div', 'cdw-graph-label', 'CPU · GPU  120s'));
  const ctx = cv.getContext('2d')!;
  let W = 0,
    H = 0,
    dpr = 1;
  const draw = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = rgba(accent, 0.25);
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
    ctx.strokeStyle = rgba(accent, 0.08);
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(0, (H * i) / 4);
      ctx.lineTo(W, (H * i) / 4);
      ctx.stroke();
    }
    const line = (a: (number | null)[], c: string) => {
      ctx.strokeStyle = c;
      ctx.shadowColor = c;
      ctx.shadowBlur = 8;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      let on = false;
      a.forEach((v, i) => {
        if (v === null) {
          on = false;
          return;
        }
        const x = (W * (i + 120 - a.length)) / 119,
          y = H - (H * clamp(v, 0, 100)) / 100;
        if (on) ctx.lineTo(x, y);
        else {
          ctx.moveTo(x, y);
          on = true;
        }
      });
      ctx.stroke();
      ctx.shadowBlur = 0;
    };
    line(bus.hist.gpu, '#34ffd2');
    line(bus.hist.cpu, accent);
  };
  const unsize = watchRasterSize(root, (w, h, scale) => {
    W = w;
    H = h;
    dpr = scale;
    cv.width = Math.max(1, Math.round(w * dpr));
    cv.height = Math.max(1, Math.round(h * dpr));
    draw();
  });
  const off = bus.subscribe(draw);
  return {
    update() {},
    destroy() {
      off();
      unsize();
    },
  };
}
