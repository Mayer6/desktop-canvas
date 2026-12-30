import type { DeskBus } from './bus';
import { el, onModeChange, resolveAccent, watchSize } from './util';
import type { WidgetContext, WidgetHandle } from './types';

export type IconsProps = { variant?: string; size?: number; label?: boolean; accent?: string };
export const iconVariants = [
  ['hex', '全息六边形'],
  ['glass', '毛玻璃圆角'],
  ['list', '终端列表'],
  ['plain', '简洁'],
] as const;

/** Items are provided by the local host. Scenes cannot supply a path or command. */
export function mountIcons(
  root: HTMLElement,
  props: IconsProps,
  bus: DeskBus,
  ctx: WidgetContext,
): WidgetHandle {
  let p = props;
  const box = el('div', 'cdw-icons');
  root.append(box);
  let selected = '',
    W = 0,
    H = 0,
    lastDown = { id: '', at: 0 };
  const menu = el('div', 'cdw-menu');
  menu.hidden = true;
  root.append(menu);
  function layout() {
    const variant = iconVariants.some(([v]) => v === p.variant) ? p.variant! : 'glass';
    const size = Math.max(24, Math.min(96, p.size || 44));
    root.dataset.variant = variant;
    root.style.setProperty(
      '--cdw-accent',
      resolveAccent(
        p.accent,
        variant === 'hex' ? '#5ff0ff' : variant === 'list' ? '#3dff8e' : '#ffd65a',
        bus,
      ),
    );
    root.style.setProperty('--cdw-icon', size + 'px');
    const list = variant === 'list';
    const tw = list ? Math.min(Math.max(220, W), 360) : Math.round(size * 1.9 + 8),
      th = list
        ? Math.round(size * 0.55 + 12)
        : Math.round(size * 1.55 + (p.label === false ? 10 : 40));
    const rows = Math.max(1, Math.floor(H / th));
    box.replaceChildren();
    bus.items.forEach((it, i) => {
      const t = el('div', 'cdw-tile');
      t.dataset.id = it.id;
      const ico = el('div', 'cdw-ico');
      const img = el('img');
      img.alt = '';
      img.draggable = false;
      if (it.icon) img.src = it.icon;
      ico.append(img);
      t.append(ico);
      if (p.label !== false) t.append(el('span', '', it.name));
      const col = Math.floor(i / rows),
        row = i % rows;
      t.style.left = col * tw + 'px';
      t.style.top = row * th + 'px';
      t.style.width = tw + 'px';
      t.style.height = th + 'px';
      t.style.setProperty('--i', String(i));
      if (it.id === selected) t.classList.add('selected');
      if (ctx.interactive && bus.live) {
        t.addEventListener('mousedown', (e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          menu.hidden = true;
          const now = Date.now(),
            again = lastDown.id === it.id && now - lastDown.at < 500;
          lastDown = { id: it.id, at: again ? 0 : now };
          select(it.id);
          if (again || e.detail === 2) open(it.id);
        });
        t.addEventListener('dblclick', () => open(it.id));
        t.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          select(it.id);
          showMenu(e.clientX, e.clientY, it.id);
        });
      }
      box.append(t);
    });
  }
  function select(id: string) {
    selected = id;
    for (const t of box.children)
      (t as HTMLElement).classList.toggle('selected', (t as HTMLElement).dataset.id === id);
  }
  function open(id: string) {
    if (!bus.open(id) && bus.live) return;
    const tile = [...box.children].find((t) => (t as HTMLElement).dataset.id === id) as
      HTMLElement | undefined;
    const it = bus.items.find((x) => x.id === id);
    if (!tile) return;
    tile.classList.remove('launch');
    void tile.offsetWidth;
    tile.classList.add('launch');
    setTimeout(() => tile.classList.remove('launch'), 800);
    const r = tile.getBoundingClientRect(),
      ring = el('i', 'cdw-launch');
    ring.style.left = r.left + r.width / 2 + 'px';
    ring.style.top = r.top + r.height * 0.38 + 'px';
    document.body.append(ring);
    setTimeout(() => ring.remove(), 900);
    dispatchEvent(
      new CustomEvent('cd-desk-launch', {
        detail: { name: it?.name ?? '', x: r.left + r.width / 2, y: r.top + r.height * 0.38 },
      }),
    );
  }
  const press = (b: HTMLElement, f: () => void) => {
    let down = false;
    b.addEventListener('mousedown', (e) => {
      if (e.button === 0) down = true;
      e.stopPropagation();
    });
    b.addEventListener('mouseup', (e) => {
      if (e.button !== 0 || !down) return;
      down = false;
      f();
    });
  };
  function showMenu(x: number, y: number, id: string) {
    menu.replaceChildren();
    const o = el('button', '', '打开'),
      r = el('button', '', '刷新桌面');
    press(o, () => {
      menu.hidden = true;
      open(id);
    });
    press(r, () => {
      menu.hidden = true;
      bus.refresh();
    });
    menu.append(o, r);
    menu.hidden = false;
    const rb = root.getBoundingClientRect();
    const localX = ((x - rb.left) * W) / Math.max(1, rb.width);
    const localY = ((y - rb.top) * H) / Math.max(1, rb.height);
    menu.style.left = Math.max(0, Math.min(localX, W - 170)) + 'px';
    menu.style.top = Math.max(0, Math.min(localY, H - 90)) + 'px';
  }
  const outside = (e: MouseEvent) => {
    if (!menu.contains(e.target as Node)) menu.hidden = true;
    if (e.button === 0 && !(e.target as HTMLElement).closest?.('.cdw-tile')) select('');
  };
  if (ctx.interactive && bus.live) document.addEventListener('mousedown', outside);
  const off = bus.subscribe(() => {
    if (
      box.childElementCount !== bus.items.length ||
      [...box.children].some((t, i) => (t as HTMLElement).dataset.id !== bus.items[i]?.id)
    )
      layout();
  });
  const unsize = watchSize(root, (w, h) => {
    W = w;
    H = h;
    layout();
  });
  const offMode = onModeChange(() => {
    if (p.accent === 'mode') layout();
  });
  return {
    update(next) {
      p = next as IconsProps;
      layout();
    },
    destroy() {
      off();
      offMode();
      unsize();
      document.removeEventListener('mousedown', outside);
    },
  };
}
