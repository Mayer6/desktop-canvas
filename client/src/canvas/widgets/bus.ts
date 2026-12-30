export type DeskItem = { id: string; name: string; icon: string };
export type DeskDisk = {
  name: string;
  label?: string;
  system?: boolean;
  used: number;
  total: number;
  read?: number | null;
  write?: number | null;
};
export type DeskMetrics = {
  host?: string;
  user?: string;
  uptime?: number;
  cpu?: { total?: number | null; cores?: number[]; name?: string };
  gpu?: { util?: number | null; name?: string; memUsed?: number | null };
  mem?: { used: number; total: number } | null;
  disks?: DeskDisk[];
  net?: { up?: number | null; down?: number | null; ip?: string | null };
};

type Listener = () => void;
type WebView = {
  postMessage(m: unknown): void;
  addEventListener(t: 'message', f: (e: { data: unknown }) => void): void;
};

export function desktopBridge(): WebView | undefined {
  if (typeof window === 'undefined') return undefined;
  const host = window as unknown as {
    desktopCanvas?: { webview?: WebView };
    chrome?: { webview?: WebView };
  };
  return host.desktopCanvas?.webview ?? host.chrome?.webview;
}

export type DeskMode = 'work' | 'play';
export const deskModeNames: Record<DeskMode, string> = { work: '工作模式', play: '娱乐模式' };

export class DeskBus {
  /** Work or entertainment mode; widgets whose accent is "mode" follow its colour. */
  mode: DeskMode = 'work';
  modeAt = Date.now();
  modeColors: Record<DeskMode, string> = { work: '#ff3b3b', play: '#36c6ff' };
  items: DeskItem[] = [];
  metrics: DeskMetrics | null = null;
  readonly hist = { cpu: [] as (number | null)[], gpu: [] as (number | null)[] };
  readonly sample: boolean;
  private listeners = new Set<Listener>();
  private lastOpen = 0;
  private webview: WebView | null;
  constructor(sample: boolean) {
    this.sample = sample;
    this.webview = sample ? null : (desktopBridge() ?? null);
    if (this.webview) {
      this.webview.addEventListener('message', (e) => this.receive(e.data));
      this.send({ type: 'cd-desk-ready' });
      const ask = setInterval(() => {
        if (this.metrics) clearInterval(ask);
        else this.send({ type: 'cd-desk-ready' });
      }, 3000);
    } else if (sample) this.startSample();
  }
  get live() {
    return Boolean(this.webview);
  }
  subscribe(f: Listener) {
    f();
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  }
  private emit() {
    for (const f of this.listeners) f();
  }
  send(m: unknown) {
    try {
      this.webview?.postMessage(m);
    } catch {
      /* the helper is gone; widgets keep their last data */
    }
  }
  /** Opens a desktop item by the id the helper issued; at most every 400 ms. */
  open(id: string) {
    const t = Date.now();
    if (t - this.lastOpen < 400) return false;
    this.lastOpen = t;
    this.send({ type: 'cd-desk-open', id });
    return true;
  }
  modeColor() {
    return this.modeColors[this.mode];
  }
  setMode(mode: DeskMode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.modeAt = Date.now();
    this.emit();
    dispatchEvent(new CustomEvent('cd-desk-mode', { detail: { mode } }));
  }
  setModeColors(colors: Partial<Record<DeskMode, string>>) {
    const next = { ...this.modeColors, ...colors };
    if (next.work === this.modeColors.work && next.play === this.modeColors.play) return;
    this.modeColors = next;
    this.emit();
    dispatchEvent(new CustomEvent('cd-desk-mode', { detail: { mode: this.mode } }));
  }
  refresh() {
    this.send({ type: 'cd-desk-ready' });
  }
  private receive(m: unknown) {
    if (!m || typeof m !== 'object') return;
    const msg = m as { type?: string; items?: unknown; metrics?: unknown };
    if (msg.type === 'cd-desk-items' && Array.isArray(msg.items)) {
      this.items = msg.items
        .filter((x): x is DeskItem => !!x && typeof x.id === 'string' && typeof x.name === 'string')
        .slice(0, 500)
        .map((x) => ({
          id: x.id,
          name: x.name,
          icon: typeof x.icon === 'string' && x.icon.startsWith('data:image/') ? x.icon : '',
        }));
      this.emit();
    } else if (msg.type === 'cd-desk-metrics' && msg.metrics && typeof msg.metrics === 'object') {
      this.setMetrics(msg.metrics as DeskMetrics);
    }
  }
  private setMetrics(m: DeskMetrics) {
    this.metrics = m;
    push(this.hist.cpu, m.cpu?.total);
    push(this.hist.gpu, m.gpu?.util);
    this.emit();
  }
  private startSample() {
    this.items = sampleItems();
    // Seed only the preview chart, so opening a new design shows a full
    // history without waiting two minutes. Live data starts empty.
    let k = 0;
    const w = (v: number) => Math.round(v * 10) / 10;
    const sampleCPU = (t: number) => w(38 + 22 * Math.sin(t / 5) + 5 * Math.sin(t * 1.1));
    const sampleGPU = (t: number) => w(22 + 14 * Math.sin(t / 7) + 4 * Math.cos(t * 0.8));
    for (let i = -118; i <= 0; i++) {
      push(this.hist.cpu, sampleCPU(i));
      push(this.hist.gpu, sampleGPU(i));
    }
    const tick = () => {
      k++;
      this.setMetrics({
        host: '示例桌面',
        user: '预览',
        uptime: 9000 + k,
        cpu: {
          total: sampleCPU(k),
          cores: Array.from({ length: 8 }, (_, i) => w(34 + 30 * Math.sin(k / 4 + i))),
          name: '示例处理器',
        },
        gpu: { util: sampleGPU(k), name: '示例显卡', memUsed: 2.1e9 },
        mem: { used: 10.5e9, total: 32e9 },
        disks: [
          {
            name: 'C:',
            label: '系统',
            system: true,
            used: 300e9,
            total: 476e9,
            read: 1.2e6,
            write: 3e5,
          },
          {
            name: 'D:',
            label: '数据',
            system: false,
            used: 900e9,
            total: 1863e9,
            read: 0,
            write: 0,
          },
        ],
        net: {
          up: 1.2e5 + 4e4 * Math.sin(k / 3),
          down: 2.3e6 + 6e5 * Math.sin(k / 4),
          ip: '本地示例',
        },
      });
    };
    tick();
    setInterval(tick, 1000);
  }
}

const push = (a: (number | null)[], v: unknown) => {
  a.push(typeof v === 'number' && Number.isFinite(v) ? v : null);
  if (a.length > 120) a.shift();
};

let deviceBus: DeskBus | null = null,
  sampleBus: DeskBus | null = null;
/** One bus per page: the device's helper data, or sample data at design time. */
export function deskBus(sample: boolean): DeskBus {
  if (sample) return (sampleBus ??= new DeskBus(true));
  return (deviceBus ??= new DeskBus(false));
}

/* ---------- sample desktop items: drawn app icons ---------- */
const C = '<' + '/';
const svg = (body: string) =>
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">' +
      body +
      C +
      'svg>',
  );
const grad = (id: string, a: string, b: string) =>
  `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/>${C}linearGradient>${C}defs>`;
const page = (a: string, b: string, mark: string) =>
  grad('p', '#ffffff', '#e8eef7') +
  '<path d="M16 6h22l12 12v38a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3z" fill="url(#p)" stroke="#c9d3e3"/><path d="M38 6v10a2 2 0 0 0 2 2h10" fill="#dde5f1"/>' +
  grad('m', a, b) +
  '<rect x="8" y="30" width="26" height="22" rx="4" fill="url(#m)"/>' +
  mark;
function sampleItems(): DeskItem[] {
  const icons: [string, string][] = [
    [
      '此电脑',
      svg(
        grad('g', '#4fa3ff', '#1f63e0') +
          '<rect x="6" y="10" width="52" height="34" rx="5" fill="url(#g)"/><rect x="10" y="14" width="44" height="26" rx="2" fill="#bfe0ff" opacity=".9"/><path d="M10 34 L24 24 L34 31 L42 26 L54 34 V40 H10z" fill="#6fb6ff"/><rect x="26" y="44" width="12" height="7" fill="#8aa3c2"/><rect x="18" y="51" width="28" height="4" rx="2" fill="#6b85a8"/>',
      ),
    ],
    [
      '回收站',
      svg(
        grad('g', '#e9f1fb', '#b8c8de') +
          '<path d="M16 20h32l-3 36a3 3 0 0 1-3 3H22a3 3 0 0 1-3-3z" fill="url(#g)" stroke="#8ea4c2" stroke-width="1.5"/><rect x="12" y="13" width="40" height="7" rx="3" fill="#9fb3cf"/><rect x="26" y="8" width="12" height="6" rx="2" fill="#7f95b5"/><path d="M27 29v22M32 29v22M37 29v22" stroke="#8ea4c2" stroke-width="2" stroke-linecap="round"/>',
      ),
    ],
    [
      '浏览器',
      svg(
        grad('g', '#3fd6c6', '#1677d8') +
          '<circle cx="32" cy="32" r="25" fill="url(#g)"/><ellipse cx="32" cy="32" rx="11" ry="25" fill="none" stroke="#e8fbff" stroke-width="2.2" opacity=".85"/><path d="M8 32h48M12 20h40M12 44h40" stroke="#e8fbff" stroke-width="2.2" opacity=".85"/><ellipse cx="24" cy="20" rx="9" ry="5" fill="#fff" opacity=".25"/>',
      ),
    ],
    [
      '应用商店',
      svg(
        grad('g', '#ffb547', '#f0702a') +
          '<path d="M12 22h40l-3 32a4 4 0 0 1-4 4H19a4 4 0 0 1-4-4z" fill="url(#g)"/><path d="M23 26v-6a9 9 0 0 1 18 0v6" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><path d="M26 40l4 4 9-9" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>',
      ),
    ],
    [
      '桌面画布',
      svg(
        grad('g', '#7c8cff', '#4a3fd6') +
          '<rect x="6" y="10" width="52" height="36" rx="6" fill="url(#g)"/><rect x="11" y="15" width="42" height="26" rx="3" fill="#1e1a5a" opacity=".55"/><path d="M28 20l14 8-6 1.5 4 7-3 1.6-4-7-5 4z" fill="#fff"/><rect x="22" y="50" width="20" height="5" rx="2.5" fill="#6d75e8"/>',
      ),
    ],
    [
      '项目资料',
      svg(
        grad('g', '#ffd35c', '#f5a623') +
          '<path d="M6 18a4 4 0 0 1 4-4h14l5 6h25a4 4 0 0 1 4 4v28a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" fill="url(#g)"/><path d="M6 26h52v26a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" fill="#ffe08a" opacity=".7"/>',
      ),
    ],
    [
      '速记.docx',
      svg(
        page(
          '#4f8df7',
          '#2257c9',
          '<path d="M12 35l3.5 13 3.5-9 3.5 9 3.5-13" fill="none" stroke="#fff" stroke-width="2.6" stroke-linejoin="round"/><path d="M38 30h8M38 36h8M38 42h8M38 48h6" stroke="#9db6dc" stroke-width="2" stroke-linecap="round"/>',
        ),
      ),
    ],
    [
      '项目清单.xlsx',
      svg(
        page(
          '#2fbf71',
          '#14834a',
          '<path d="M13 36l10 12M23 36l-10 12" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/><path d="M38 30h9v18h-9zM38 36h9M38 42h9M42.5 30v18" fill="none" stroke="#7fcca2" stroke-width="1.6"/>',
        ),
      ),
    ],
  ];
  return icons.map(([name, icon], i) => ({ id: 'sample-' + i, name, icon }));
}
