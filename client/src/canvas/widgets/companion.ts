import type { DeskBus, DeskMetrics } from './bus';
import { animate, clamp, el, num, pct, rnd, two, lerp, watchSize } from './util';
import type { WidgetContext, WidgetHandle } from './types';

export type CompanionProps = {
  character?: string;
  name?: string;
  lines?: string[];
  greet?: boolean;
  break_minutes?: number;
  system_alerts?: boolean;
  scale?: number;
};
export const companionCharacters = [['xiaoxing', '小星（原创）']] as const;
export const defaultCompanionLines = [
  '嘿嘿，被你发现啦！',
  '今天也一起加油吧！',
  '要不要喝口水，休息一下？',
  '我会一直帮你盯着电脑状态的～',
  '戳戳——收到！',
  '你的桌面是我的小花园哦。',
  '拖动我，找个喜欢的位置吧！',
];

/** 小星: an original companion that lives inside its box; drag, click, pet, idle life, reminders. */
export function mountCompanion(
  root: HTMLElement,
  props: CompanionProps,
  bus: DeskBus,
  ctx: WidgetContext,
): WidgetHandle {
  let props_ = props;
  const P = () => ({
    name: (props_.name || '小星').slice(0, 12),
    lines:
      Array.isArray(props_.lines) && props_.lines.length
        ? props_.lines.filter((x) => typeof x === 'string' && x.trim()).slice(0, 30)
        : defaultCompanionLines,
    greet: props_.greet !== false,
    break_minutes: num(props_.break_minutes) ? props_.break_minutes : 45,
    system_alerts: props_.system_alerts !== false,
    scale: num(props_.scale) ? clamp(props_.scale, 0.5, 1.8) : 1,
  });
  const NS = 'http://www.w3.org/2000/svg';
  type Attrs = Record<string, string | number>;
  type Stops = [number, string, number?][];
  const sv = (tag: keyof SVGElementTagNameMap, attrs: Attrs, parent?: SVGElement) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, String(attrs[k]));
    if (parent) parent.append(e);
    return e;
  };
  const uid = 'p' + Math.random().toString(36).slice(2, 8);
  let W = 0,
    H = 0;
  let BW = Math.round(200 * P().scale),
    BH = Math.round(230 * P().scale);
  const local = (e: Pick<MouseEvent, 'clientX' | 'clientY'>) => {
    const r = root.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * W) / Math.max(1, r.width),
      y: ((e.clientY - r.top) * H) / Math.max(1, r.height),
    };
  };
  const TAPS = () => {
    const lines = P().lines;
    return lines.length ? lines : defaultCompanionLines;
  };
  /* ---------- the character ---------- */
  const host = el('div', 'pal');
  const svg = sv('svg', { viewBox: '0 0 200 230', width: String(BW), height: String(BH) });
  host.append(svg);
  const defs = sv('defs', {}, svg);
  const rg = (id: string, stops: Stops, attrs?: Attrs) => {
    const g = sv('radialGradient', Object.assign({ id }, attrs || {}), defs);
    for (const [o, c, a] of stops)
      sv('stop', { offset: o, 'stop-color': c, 'stop-opacity': a === undefined ? 1 : a }, g);
  };
  const lg = (id: string, stops: Stops, attrs?: Attrs) => {
    const g = sv(
      'linearGradient',
      Object.assign({ id, x1: 0, y1: 0, x2: 0, y2: 1 }, attrs || {}),
      defs,
    );
    for (const [o, c] of stops) sv('stop', { offset: o, 'stop-color': c }, g);
  };
  rg(
    uid + 'palBody',
    [
      [0, '#ffffff'],
      [0.55, '#fff6e8'],
      [1, '#f3dcc0'],
    ],
    { cx: '40%', cy: '32%', r: '75%' },
  );
  rg(
    uid + 'palBelly',
    [
      [0, '#fffdf8'],
      [1, '#ffeedd', 0],
    ],
    { cx: '50%', cy: '40%', r: '60%' },
  );
  lg(uid + 'palStar', [
    [0, '#fff3a6'],
    [1, '#ffb52e'],
  ]);
  rg(
    uid + 'palIris',
    [
      [0, '#6b5bd6'],
      [0.6, '#3a2e7a'],
      [1, '#1f1840'],
    ],
    { cx: '50%', cy: '60%', r: '60%' },
  );
  rg(uid + 'palGlow', [
    [0, '#fff6b0', 0.9],
    [1, '#fff6b0', 0],
  ]);
  const flt = sv(
    'filter',
    { id: uid + 'palSoft', x: '-30%', y: '-30%', width: '160%', height: '160%' },
    defs,
  );
  sv('feGaussianBlur', { stdDeviation: '3' }, flt);
  const shadow = sv('ellipse', { cx: 100, cy: 222, rx: 52, ry: 7, fill: 'rgba(0,0,0,.22)' }, svg);
  const rig = sv('g', {}, svg); // whole-body transform: tilt, squash, facing
  const antenna = sv('g', {}, rig);
  sv(
    'circle',
    { cx: 100, cy: 22, r: 26, fill: 'url(#' + uid + 'palGlow)', class: 'pal-glow' },
    antenna,
  );
  sv(
    'path',
    {
      d: 'M100 64 C98 50 102 40 100 30',
      stroke: '#e6b64a',
      'stroke-width': 4,
      fill: 'none',
      'stroke-linecap': 'round',
    },
    antenna,
  );
  sv(
    'path',
    {
      d: 'M100 4 l6.5 12.6 13.9 2 -10 9.8 2.4 13.8 -12.8-6.7 -12.8 6.7 2.4-13.8 -10-9.8 13.9-2z',
      fill: 'url(#' + uid + 'palStar)',
      stroke: '#f0a12a',
      'stroke-width': 1.8,
      'stroke-linejoin': 'round',
    },
    antenna,
  );
  sv('ellipse', { cx: 95, cy: 16, rx: 4, ry: 2.4, fill: '#fff', opacity: 0.8 }, antenna);
  const armL = sv(
    'path',
    {
      d: 'M36 146 q-20 4 -18 26',
      stroke: '#efd8bd',
      'stroke-width': 11,
      fill: 'none',
      'stroke-linecap': 'round',
    },
    rig,
  );
  const armR = sv(
    'path',
    {
      d: 'M164 146 q20 4 18 26',
      stroke: '#efd8bd',
      'stroke-width': 11,
      fill: 'none',
      'stroke-linecap': 'round',
    },
    rig,
  );
  sv('ellipse', { cx: 74, cy: 212, rx: 18, ry: 9, fill: '#efd8bd' }, rig);
  sv('ellipse', { cx: 126, cy: 212, rx: 18, ry: 9, fill: '#efd8bd' }, rig);
  sv(
    'ellipse',
    {
      cx: 100,
      cy: 138,
      rx: 76,
      ry: 74,
      fill: 'url(#' + uid + 'palBody)',
      stroke: '#e7cfae',
      'stroke-width': 2.5,
    },
    rig,
  );
  sv('ellipse', { cx: 100, cy: 162, rx: 46, ry: 34, fill: 'url(#' + uid + 'palBelly)' }, rig);
  sv(
    'ellipse',
    { cx: 66, cy: 96, rx: 20, ry: 11, fill: '#fff', opacity: 0.7, transform: 'rotate(-28 66 96)' },
    rig,
  );
  const blush = sv('g', {}, rig);
  for (const x of [56, 144])
    sv(
      'ellipse',
      {
        cx: x,
        cy: 148,
        rx: 13,
        ry: 8,
        fill: '#ff9fae',
        opacity: 0.55,
        filter: 'url(#' + uid + 'palSoft)',
      },
      blush,
    );
  const brows = sv('g', {}, rig);
  const browL = sv(
      'path',
      {
        d: 'M58 92 q12 -7 24 -2',
        stroke: '#4a3b2e',
        'stroke-width': 3.4,
        fill: 'none',
        'stroke-linecap': 'round',
      },
      brows,
    ),
    browR = sv(
      'path',
      {
        d: 'M118 90 q12 -5 24 2',
        stroke: '#4a3b2e',
        'stroke-width': 3.4,
        fill: 'none',
        'stroke-linecap': 'round',
      },
      brows,
    );
  // eye sets
  const eyes: Record<string, SVGElement> = {};
  const set = (n: string) => {
    eyes[n] = sv('g', { opacity: 0 }, rig);
    return eyes[n];
  };
  const open_ = set('open');
  const pupils: SVGElement[] = [];
  for (const x of [72, 128]) {
    const g = sv('g', {}, open_);
    sv('ellipse', { cx: x, cy: 120, rx: 16, ry: 19, fill: 'url(#' + uid + 'palIris)' }, g);
    const p = sv('g', {}, g);
    sv('circle', { cx: x + 5, cy: 113, r: 6, fill: '#fff' }, p);
    sv('circle', { cx: x - 5, cy: 127, r: 2.8, fill: '#fff', opacity: 0.9 }, p);
    pupils.push(p);
  }
  const happy = set('happy');
  for (const x of [72, 128])
    sv(
      'path',
      {
        d: `M${x - 15} 124 q15 -18 30 0`,
        stroke: '#3a2e5a',
        'stroke-width': 5,
        fill: 'none',
        'stroke-linecap': 'round',
      },
      happy,
    );
  const closed = set('closed');
  for (const x of [72, 128])
    sv(
      'path',
      {
        d: `M${x - 15} 120 q15 10 30 0`,
        stroke: '#3a2e5a',
        'stroke-width': 4.5,
        fill: 'none',
        'stroke-linecap': 'round',
      },
      closed,
    );
  const heart = set('heart');
  for (const x of [72, 128])
    sv(
      'path',
      { d: `M${x} 132 l-13 -13 a7.5 7.5 0 0 1 13 -8 a7.5 7.5 0 0 1 13 8z`, fill: '#ff5c8a' },
      heart,
    );
  const dizzy = set('dizzy');
  for (const x of [72, 128])
    sv(
      'path',
      {
        d: `M${x} 120 m-2 0 a2 2 0 1 1 4 0 a5 5 0 1 1 -9 0 a8 8 0 1 1 15 0 a11 11 0 1 1 -21 0`,
        stroke: '#3a2e5a',
        'stroke-width': 2.6,
        fill: 'none',
      },
      dizzy,
    );
  const big = set('big');
  for (const x of [72, 128]) {
    sv('ellipse', { cx: x, cy: 120, rx: 19, ry: 22, fill: 'url(#' + uid + 'palIris)' }, big);
    sv('circle', { cx: x + 6, cy: 112, r: 7, fill: '#fff' }, big);
  }
  const mouth = sv(
    'path',
    {
      d: '',
      stroke: '#3a2e5a',
      'stroke-width': 4,
      fill: 'none',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    },
    rig,
  );
  const tongue = sv('path', { d: 'M93 162 q7 6 14 0', fill: '#ff8a9a', opacity: 0 }, rig);
  const sweat = sv(
    'path',
    { d: 'M166 98 q8 13 0 18 q-8 -5 0 -18z', fill: '#8fd3ff', opacity: 0 },
    rig,
  );
  const zz = sv(
    'text',
    { x: 158, y: 60, 'font-size': 24, 'font-weight': 800, fill: '#9aa6e8', opacity: 0 },
    svg,
  );
  zz.textContent = 'z';
  const bubble = el('div', 'pal-bubble');
  bubble.hidden = true;
  const fxLayer = el('div', 'pal-fx');
  root.append(fxLayer, host, bubble);
  /* state */
  const S = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    ground: 0,
    face: 1,
    tilt: 0,
    squash: 0,
    blinkAt: 0,
    blink: 0,
    eye: 'open',
    eyeX: 0,
    eyeY: 0,
    mouth: 'smile',
    until: 0,
    mood: '',
    look: { x: 0, y: 0 },
    lookTarget: null as { x: number; y: number } | null,
    lookUntil: 0,
    asleep: false,
    lastPointer: Date.now(),
    drag: null as { dx: number; dy: number; moved: number; at: number } | null,
    walk: null as { tx: number } | null,
    nextIdle: Date.now() + 6000,
    pet: { n: 0, lastDir: 0, lastX: 0, since: 0 },
    shake: { n: 0, lastDir: 0 },
    wave: 0,
    spin: 0,
    hop: 0,
  };
  function ground() {
    return Math.max(0, H - BH);
  }
  function home() {
    S.x = Math.max(0, W - BW - W * 0.08);
    S.ground = ground();
    S.y = S.ground;
  }
  function express(eye: string, mouthShape: string, ms: number, mood: string) {
    S.eye = eye;
    S.mouth = mouthShape;
    S.until = Date.now() + (ms || 2000);
    S.mood = mood || '';
  }
  const MOUTH: Record<string, string> = {
    smile: 'M88 158 q12 11 24 0',
    grin: 'M84 154 q16 20 32 0 z',
    open: 'M92 158 a8 9 0 1 0 16 0 a8 9 0 1 0 -16 0',
    flat: 'M90 160 h20',
    wobble: 'M86 162 q5 -5 10 0 t10 0 t10 0',
    small: 'M95 158 q5 4 10 0',
    yawn: 'M90 156 a10 13 0 1 0 20 0 a10 13 0 1 0 -20 0',
  };
  function face() {
    const now = Date.now();
    let eye = S.eye,
      m = S.mouth;
    if (now > S.until) {
      S.mood = '';
      eye = S.asleep ? 'closed' : 'open';
      m = S.asleep ? 'small' : 'smile';
    }
    if (eye === 'open' && S.blink > 0) eye = 'closed';
    for (const k in eyes) eyes[k].setAttribute('opacity', String(k === eye ? 1 : 0));
    mouth.setAttribute('d', MOUTH[m] || MOUTH.smile);
    mouth.setAttribute('fill', m === 'grin' || m === 'open' || m === 'yawn' ? '#5a2a3a' : 'none');
    tongue.setAttribute('opacity', String(m === 'grin' ? 1 : 0));
    sweat.setAttribute('opacity', String(S.mood === 'worried' ? 1 : 0));
    blush.setAttribute('opacity', String(S.mood === 'love' ? 1 : S.mood === 'happy' ? 0.8 : 0.55));
    const worried = S.mood === 'worried' || S.mood === 'dizzy';
    browL.setAttribute(
      'transform',
      worried ? 'rotate(12 70 90)' : S.mood === 'surprised' ? 'translate(0 -6)' : '',
    );
    browR.setAttribute(
      'transform',
      worried ? 'rotate(-12 130 90)' : S.mood === 'surprised' ? 'translate(0 -6)' : '',
    );
    zz.setAttribute('opacity', String(S.asleep && now > S.until ? 1 : 0));
  }
  /* bubble with typing */
  let typing = 0,
    sayTimer = 0;
  function say(text: string, ms?: number) {
    clearInterval(typing);
    clearTimeout(sayTimer);
    bubble.textContent = '';
    bubble.hidden = false;
    let i = 0;
    typing = window.setInterval(() => {
      bubble.textContent = text.slice(0, ++i);
      if (i >= text.length) clearInterval(typing);
    }, 32);
    sayTimer = window.setTimeout(
      () => {
        bubble.hidden = true;
      },
      (ms || 4200) + text.length * 32,
    );
  }
  /* particles */
  function burst(kind: string, x: number, y: number, n: number) {
    for (let i = 0; i < (n || 7); i++) {
      const p = el('i', 'pal-p pal-' + kind, kind === 'heart' ? '♥' : kind === 'note' ? '♪' : '✦');
      p.style.left = x + 'px';
      p.style.top = y + 'px';
      p.style.setProperty('--dx', rnd(-70, 70).toFixed(0) + 'px');
      p.style.setProperty('--dy', rnd(-130, -50).toFixed(0) + 'px');
      p.style.setProperty('--r', rnd(-40, 40).toFixed(0) + 'deg');
      p.style.animationDelay = i * 40 + 'ms';
      fxLayer.append(p);
      setTimeout(() => p.remove(), 1600);
    }
  }
  function ripple(x: number, y: number) {
    const r = el('i', 'pal-ripple');
    r.style.left = x + 'px';
    r.style.top = y + 'px';
    fxLayer.append(r);
    setTimeout(() => r.remove(), 700);
  }
  const head = () => ({ x: S.x + BW / 2, y: S.y + 60 });
  /* lines */
  const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)];
  function greet() {
    const h = new Date().getHours(),
      who = (!bus.sample && bus.metrics?.user) || '';
    say(
      (h < 5 ? '夜深了' : h < 11 ? '早上好' : h < 13 ? '中午好' : h < 18 ? '下午好' : '晚上好') +
        (who ? '，' + who : '') +
        '！我是' +
        P().name +
        '，今天也请多关照～',
      5000,
    );
    express('happy', 'grin', 2600, 'happy');
    S.wave = 1.4;
    burst('spark', head().x, head().y - 40, 6);
  }
  /* pointer */
  const onMove = (e: MouseEvent) => {
    const now = Date.now();
    S.lastPointer = now;
    if (S.asleep) {
      S.asleep = false;
      express('big', 'open', 1300, 'surprised');
      say('唔……啊，你回来啦！');
      S.vy = -320;
    }
    const L = local(e);
    S.look = L;
    if (S.drag) {
      const nx = clamp(L.x - S.drag.dx, 0, W - BW),
        ny = clamp(L.y - S.drag.dy, 0, H - BH);
      const dx = nx - S.x;
      S.vx = dx * 30;
      S.vy = (ny - S.y) * 30;
      const dir = Math.sign(dx);
      if (dir && dir !== S.shake.lastDir && Math.abs(dx) > 6) {
        S.shake.n++;
        S.shake.lastDir = dir;
      }
      S.drag.moved += Math.abs(dx) + Math.abs(ny - S.y);
      S.x = nx;
      S.y = ny;
      return;
    }
    // petting: rubbing back and forth over the body
    const r = host.getBoundingClientRect();
    if (
      e.clientX > r.left + 20 &&
      e.clientX < r.right - 20 &&
      e.clientY > r.top + 40 &&
      e.clientY < r.bottom - 20
    ) {
      const dir = Math.sign(e.clientX - S.pet.lastX);
      if (dir && dir !== S.pet.lastDir) {
        if (now - S.pet.since > 1500) {
          S.pet.n = 0;
          S.pet.since = now;
        }
        S.pet.n++;
        S.pet.lastDir = dir;
      }
      S.pet.lastX = e.clientX;
      if (S.pet.n >= 5) {
        S.pet.n = 0;
        express('heart', 'grin', 2600, 'love');
        burst('heart', head().x, head().y - 20, 8);
        say(pick(['好舒服～', '嘿嘿，再摸摸～', '最喜欢你啦！']));
      }
    }
  };
  const onDown = (e: MouseEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const L = local(e);
    S.drag = { dx: L.x - S.x, dy: L.y - S.y, moved: 0, at: Date.now() };
    S.shake = { n: 0, lastDir: 0 };
    S.walk = null;
    express('big', 'open', 60000, 'surprised');
    host.classList.add('held');
  };
  let clickAt = 0,
    clickTimer = 0;
  const onUp = (e: MouseEvent) => {
    if (e.button !== 0) return;
    if (!S.drag) {
      if (
        e.target instanceof Element &&
        !host.contains(e.target) &&
        !e.target.closest('.cdw-tile,.cdw-menu,.cdw-mode')
      ) {
        const L = local(e);
        if (L.x >= 0 && L.y >= 0 && L.x <= W && L.y <= H) ripple(L.x, L.y);
        S.lookTarget = L;
        S.lookUntil = Date.now() + 1200;
      }
      return;
    }
    const moved = S.drag.moved,
      shook = S.shake.n;
    S.drag = null;
    host.classList.remove('held');
    S.until = 0;
    if (moved > 10) {
      S.vy = Math.max(S.vy, 0);
      if (shook >= 6) {
        express('dizzy', 'wobble', 2600, 'dizzy');
        say('哇……天旋地转……');
      } else {
        express('happy', 'smile', 1200, 'happy');
        if (S.y < S.ground - 30) say('呀——要掉下去啦！');
        else say(pick(['这里视野不错～', '新家！', '就站这儿吧。']));
      }
      return;
    }
    const now = Date.now();
    if (now - clickAt < 420) {
      clearTimeout(clickTimer);
      clickAt = 0;
      S.spin = 1;
      express('happy', 'grin', 1800, 'happy');
      burst('star', head().x, head().y - 30, 10);
      say('看我转一圈！');
      return;
    }
    clickAt = now;
    clickTimer = window.setTimeout(() => {
      S.vy = -760;
      S.squash = 0.25;
      express('happy', 'grin', 1800, 'happy');
      burst('spark', head().x, head().y - 30, 7);
      say(pick(TAPS()));
    }, 430);
  };
  if (ctx.interactive) {
    host.addEventListener('mousedown', onDown);
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }
  const onLaunch = (e: Event) => {
    if (!(e instanceof CustomEvent)) return;
    const v0 = e.detail;
    if (!v0 || !num(v0.x) || !num(v0.y) || typeof v0.name !== 'string') return;
    const v = local({ clientX: v0.x, clientY: v0.y });
    S.lookTarget = { x: v.x, y: v.y };
    S.lookUntil = Date.now() + 1800;
    S.face = v.x < S.x + BW / 2 ? -1 : 1;
    express('happy', 'grin', 1600, 'happy');
    if (v0.name) say('打开「' + v0.name.slice(0, 48) + '」啦～');
    if (S.y >= S.ground - 1) S.vy = -380;
  };
  addEventListener('cd-desk-launch', onLaunch);
  /* idle behaviours */
  function idle(now: number) {
    if (S.drag || S.asleep || now < S.nextIdle || S.y < S.ground - 1) return;
    S.nextIdle = now + rnd(7000, 16000);
    const a = Math.random();
    if (a < 0.38) {
      const tx = clamp(S.x + rnd(-260, 260), 0, W - BW);
      S.walk = { tx };
      S.face = tx < S.x ? -1 : 1;
    } else if (a < 0.55) {
      S.wave = 1.4;
      express('happy', 'smile', 1600, 'happy');
    } else if (a < 0.7) {
      S.lookTarget = { x: S.x + (Math.random() < 0.5 ? -400 : 600), y: S.y - rnd(0, 200) };
      S.lookUntil = now + 1600;
    } else if (a < 0.8 && new Date().getHours() >= 21) {
      express('closed', 'yawn', 1500, '');
      say('哈——欠……有点困了。', 2600);
    } else if (a < 0.9) {
      S.vy = -420;
      S.squash = 0.2;
      burst('note', head().x + 30, head().y - 20, 3);
    }
  }
  /* loop: character every frame, scene at 30 fps */
  function step(now: number, dt: number) {
    const ms = Date.now();
    // physics
    S.ground = ground();
    if (!S.drag) {
      if (S.walk) {
        const d0 = S.walk.tx - S.x;
        if (Math.abs(d0) < 4) S.walk = null;
        else {
          S.x += Math.sign(d0) * Math.min(Math.abs(d0), 70 * dt);
          S.hop += dt * 6;
        }
      }
      S.vy += 2200 * dt;
      S.y += S.vy * dt;
      S.x = clamp(S.x + S.vx * dt, 0, W - BW);
      S.vx *= Math.pow(0.02, dt);
      if (S.y >= S.ground) {
        if (S.vy > 380) {
          S.squash = Math.min(0.3, S.vy / 2600);
          S.vy = -S.vy * 0.28;
        } else S.vy = 0;
        S.y = S.ground;
      }
    }
    S.squash *= Math.pow(0.02, dt);
    S.tilt = lerp(S.tilt, clamp((S.drag ? S.vx : S.walk ? S.face * 120 : 0) / 40, -18, 18), 0.15);
    const walkBob = S.walk ? Math.abs(Math.sin(S.hop)) * 10 : 0,
      breathe = Math.sin(now / 600) * (S.asleep ? 0.035 : 0.02);
    let spinDeg = 0;
    if (S.spin > 0) {
      S.spin = Math.max(0, S.spin - dt * 1.6);
      spinDeg = (1 - S.spin) * 360;
      if (S.spin === 0) spinDeg = 0;
    }
    const sy = 1 - S.squash + breathe,
      sx = 1 + S.squash * 0.8 - breathe * 0.5;
    rig.setAttribute(
      'transform',
      `translate(100 220) rotate(${(S.tilt + spinDeg).toFixed(2)}) scale(${(sx * (S.face < 0 ? -1 : 1)).toFixed(3)} ${sy.toFixed(3)}) translate(-100 -220)`,
    );
    // antenna wobble from motion, arm wave
    const wob =
      Math.sin(now / 180) * (Math.abs(S.vx) / 90 + Math.abs(S.vy) / 220 + (S.walk ? 4 : 0)) +
      Math.sin(now / 900) * 3;
    antenna.setAttribute('transform', `rotate(${clamp(wob, -25, 25).toFixed(2)} 100 64)`);
    if (S.wave > 0) {
      S.wave = Math.max(0, S.wave - dt);
      armR.setAttribute(
        'transform',
        `rotate(${(-60 - Math.sin(now / 90) * 30).toFixed(1)} 164 146)`,
      );
    } else armR.setAttribute('transform', S.drag ? 'rotate(-70 164 146)' : '');
    armL.setAttribute('transform', S.drag ? 'rotate(70 36 146)' : '');
    host.style.transform = `translate(${S.x.toFixed(1)}px,${(S.y - walkBob).toFixed(1)}px)`;
    const lift = clamp((S.ground - S.y) / 300, 0, 1);
    shadow.setAttribute(
      'transform',
      `translate(0 ${((S.ground - S.y) / 1).toFixed(1)}) translate(100 222) scale(${(1 - lift * 0.5).toFixed(2)}) translate(-100 -222)`,
    );
    shadow.setAttribute('opacity', (1 - lift * 0.6).toFixed(2));
    // eyes follow, blink
    const target = S.lookTarget && ms < S.lookUntil ? S.lookTarget : S.look;
    const hx = S.x + BW / 2,
      hy = S.y + 120;
    const dx = (target.x || hx) - hx,
      dy = (target.y || hy) - hy,
      dist = Math.hypot(dx, dy) || 1,
      k = Math.min(6, dist / 50);
    S.eyeX = lerp(S.eyeX || 0, (dx / dist) * k * S.face, 0.2);
    S.eyeY = lerp(S.eyeY || 0, (dy / dist) * k, 0.2);
    for (const p of pupils)
      p.setAttribute('transform', `translate(${S.eyeX.toFixed(2)} ${S.eyeY.toFixed(2)})`);
    if (ms > S.blinkAt) {
      S.blink = 0.14;
      S.blinkAt = ms + rnd(2500, 5500);
    }
    S.blink = Math.max(0, S.blink - dt);
    if (!S.asleep && !S.drag && ms - S.lastPointer > 90000 && S.y >= S.ground - 1) {
      S.asleep = true;
      S.walk = null;
    }
    idle(ms);
    face();
    if (!bubble.hidden) {
      const bw = bubble.offsetWidth;
      bubble.style.left = clamp(hx - bw / 2, 8, W - bw - 8) + 'px';
      bubble.style.top = Math.max(8, S.y - bubble.offsetHeight - 6) + 'px';
    }
  }
  let lastBreak = Date.now(),
    lastHour = new Date().getHours();
  const tick = window.setInterval(() => {
    const n = new Date();
    if (P().break_minutes > 0 && Date.now() - lastBreak > P().break_minutes * 60000) {
      lastBreak = Date.now();
      S.wave = 1.6;
      express('happy', 'grin', 2200, 'happy');
      say('已经工作 ' + P().break_minutes + ' 分钟啦，起来伸个懒腰、看看远处吧！', 8000);
    }
    if (n.getMinutes() === 0 && lastHour !== n.getHours()) {
      lastHour = n.getHours();
      S.vy = -600;
      burst('note', head().x, head().y - 20, 5);
      say('叮——现在 ' + two(n.getHours()) + ':00 啦。', 5000);
    }
  }, 1000);
  let prev: DeskMetrics | null = null;
  let diskReminder = 0;
  function update() {
    const m = bus.metrics;
    if (!m) return;
    const mem = m.mem && m.mem.total > 0 ? (m.mem.used / m.mem.total) * 100 : null,
      cpu = m.cpu && m.cpu.total,
      sys = (m.disks || []).find((x) => x.system),
      disk = sys && sys.total > 0 ? (sys.used / sys.total) * 100 : null;
    if (!P().system_alerts) {
      prev = m;
      return;
    }
    if (prev) {
      const pc = prev.cpu && prev.cpu.total,
        pm = prev.mem && prev.mem.total > 0 ? (prev.mem.used / prev.mem.total) * 100 : null;
      if (num(cpu) && cpu >= 90 && !(num(pc) && pc >= 90)) {
        express('open', 'wobble', 6000, 'worried');
        say('CPU 好忙呀（' + pct(cpu) + '），要不要关掉一些不用的程序？', 6000);
      } else if (num(mem) && mem >= 90 && !(num(pm) && pm >= 90)) {
        express('open', 'wobble', 6000, 'worried');
        say('内存快满了，可以关掉一些窗口哦。', 6000);
      }
    } else if (num(disk) && disk >= 90) {
      diskReminder = window.setTimeout(() => {
        express('open', 'flat', 5000, 'worried');
        say((sys?.name || '系统盘') + ' 空间快不够了，记得清理一下。', 6000);
      }, 8000);
    }
    prev = m;
  }
  let stopLoop = () => {};
  const unsize = watchSize(root, (w, h) => {
    const first = !W;
    W = w;
    H = h;
    if (first) home();
    S.ground = ground();
    S.x = clamp(S.x, 0, Math.max(0, W - BW));
    if (S.y > S.ground) S.y = S.ground;
  });
  stopLoop = animate(60, step);
  face();
  const offBus = bus.subscribe(update);
  let greetTimer = 0;
  if (ctx.interactive && P().greet) greetTimer = window.setTimeout(greet, 1000);
  return {
    update(next) {
      props_ = next as CompanionProps;
      const width = Math.round(200 * P().scale);
      if (width !== BW) {
        const onGround = S.y >= S.ground - 1;
        BW = width;
        BH = Math.round(230 * P().scale);
        svg.setAttribute('width', String(BW));
        svg.setAttribute('height', String(BH));
        S.ground = ground();
        S.x = clamp(S.x, 0, Math.max(0, W - BW));
        if (onGround) S.y = S.ground;
      }
    },
    destroy() {
      stopLoop();
      unsize();
      offBus();
      clearInterval(tick);
      clearInterval(typing);
      clearTimeout(sayTimer);
      clearTimeout(clickTimer);
      clearTimeout(greetTimer);
      clearTimeout(diskReminder);
      removeEventListener('cd-desk-launch', onLaunch);
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    },
  };
}
