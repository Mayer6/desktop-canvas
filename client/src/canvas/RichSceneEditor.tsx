import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  BringToFront,
  CircleExclamationPoint,
  Eye,
  Files,
  Grid3x3,
  Group,
  Hand,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Blocks,
  Magnet,
  Maximize,
  Maximize2,
  Minimize2,
  MousePointer2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Ruler,
  SendToBack,
  Square,
  Type,
  Ungroup,
  ZoomIn,
  ZoomOut,
  X,
} from 'lucide-react';
import { SceneRenderer } from './SceneRenderer';
import type { CanvasScene } from './scene';
import { validateScene } from './sceneModel';
import { readCanvasImage } from './image';
import { snapCanvasBox, type CanvasBox, type CanvasEdge } from './editorGeometry';
import * as ops from './editor/sceneOps';
import {
  catalogElement,
  catalogMime,
  findCatalogItem,
  type CatalogItem,
} from './editor/insertCatalog';
import { Inspector, type EditorPrefs } from './editor/Inspector';
import { LayersPanel } from './editor/LayersPanel';
import {
  InsertPanel,
  Menu,
  PagesPanel,
  Rulers,
  ShortcutHelp,
  type MenuItem,
} from './editor/panels';
import { IconButton } from './editor/fields';
import { InlineText } from './editor/InlineText';
import {
  clampPan,
  fitRect,
  stepZoom,
  toPage,
  zoomAt,
  type Size,
  type View,
} from './editor/viewport';
import './richEditor.css';

type Prefs = EditorPrefs & { left: boolean; right: boolean };
const prefsKey = 'desktop-canvas.editor';
const defaultPrefs: Prefs = {
  snap: true,
  grid: false,
  gridSize: 20,
  rulers: true,
  left: true,
  right: true,
};
function readPrefs(): Prefs {
  try {
    return { ...defaultPrefs, ...JSON.parse(globalThis.localStorage?.getItem(prefsKey) ?? '{}') };
  } catch {
    return defaultPrefs;
  }
}
type Guide = { axis: 'x' | 'y'; value: number };
type Edge = Exclude<CanvasEdge, 'move'>;
type Drag =
  | { kind: 'pan'; x: number; y: number; view: View }
  | { kind: 'marquee'; x: number; y: number; base: string[] }
  | {
      kind: 'move';
      x: number;
      y: number;
      ids: string[];
      original: CanvasScene;
      bounds: CanvasBox;
      peers: CanvasBox[];
      moved: boolean;
      duplicate: boolean;
      click?: string;
      next?: CanvasScene;
    }
  | {
      kind: 'resize';
      x: number;
      y: number;
      edge: Edge;
      ids: string[];
      original: CanvasScene;
      bounds: CanvasBox;
      start: CanvasBox;
      single: boolean;
      straight: boolean;
      peers: CanvasBox[];
      next?: CanvasScene;
    }
  | {
      kind: 'rotate';
      id: string;
      cx: number;
      cy: number;
      angle: number;
      rotation: number;
      original: CanvasScene;
      next?: CanvasScene;
    };
const edges: Edge[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];
// Survives canvas switches inside this tab; the system clipboard carries it further.
let memoryClipboard: ops.CanvasClipboard | null = null;
const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  !!target.closest(
    'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),textarea,select,[contenteditable="true"]',
  );
const roundTo = (value: number, size: number, step: number) =>
  ((Math.round((value * size) / 100 / step) * step) / size) * 100;

export function RichSceneEditor({
  scene,
  onChange,
  disabled = false,
  onValidityChange,
  documentToolbar,
  policyToolbar,
}: {
  scene: CanvasScene;
  /** `coalesce` names a continuous edit; hosts may merge it into one undo step. */
  onChange: (next: CanvasScene, meta?: { coalesce?: string }) => void;
  disabled?: boolean;
  onValidityChange?: (valid: boolean) => void;
  documentToolbar?: ReactNode;
  policyToolbar?: ReactNode;
}) {
  const [prefs, setPrefsState] = useState(readPrefs);
  const setPrefs = useCallback((patch: Partial<Prefs>) => {
    setPrefsState((old) => {
      const next = { ...old, ...patch };
      try {
        localStorage.setItem(prefsKey, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);
  const [selected, setSelected] = useState<string[]>([]),
    [hover, setHover] = useState<string | null>(null),
    [tool, setTool] = useState<'select' | 'hand'>('select'),
    [spaceHeld, setSpaceHeld] = useState(false),
    [local, setLocal] = useState<CanvasScene | null>(null),
    [guides, setGuides] = useState<Guide[]>([]),
    [marquee, setMarquee] = useState<CanvasBox | null>(null),
    [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null),
    [menu, setMenu] = useState<{ x: number; y: number; kind: 'canvas' | 'zoom' } | null>(null),
    [help, setHelp] = useState(false),
    [focusMode, setFocusMode] = useState(false),
    [preview, setPreview] = useState(false),
    [leftTab, setLeftTab] = useState<'insert' | 'layers' | 'pages'>('insert'),
    [error, setError] = useState(''),
    [ratioLock, setRatioLock] = useState(false),
    [contentFocus, setContentFocus] = useState(0),
    [measured, setMeasured] = useState<Size | null>(null),
    [view, setViewState] = useState<View>({ zoom: 0.45, x: 64, y: 72 });
  const [jsonDrafts, setJSONDrafts] = useState<Record<string, { text: string; invalid: boolean }>>(
    {},
  );
  const [inline, setInline] = useState<{ id: string; text: string } | null>(null);
  const [width, setWidth] = useState(1400),
    [drawer, setDrawer] = useState<'left' | 'right' | null>(null);
  const root = useRef<HTMLDivElement>(null),
    viewport = useRef<HTMLDivElement>(null),
    pointerText = useRef<HTMLSpanElement>(null),
    drag = useRef<Drag | null>(null),
    fitted = useRef(''),
    pasteCount = useRef(0);
  const tabsID = useId();
  const closeMenu = useCallback(() => setMenu(null), []);

  const jsonInvalid = Object.values(jsonDrafts).some((v) => v.invalid);
  const currentScene = useRef(scene);
  useEffect(() => {
    currentScene.current = scene;
  }, [scene]);
  useEffect(() => {
    const ids = new Set(scene.elements.map((v) => v.id));
    setJSONDrafts((old) => {
      const next = Object.fromEntries(
        Object.entries(old).filter(([key]) => ids.has(key.split(':')[0])),
      );
      return Object.keys(next).length === Object.keys(old).length ? old : next;
    });
    setSelected((old) => {
      const next = old.filter((id) => ids.has(id));
      return next.length === old.length ? old : next;
    });
  }, [scene]);

  const shown = local ?? scene;
  const page = ops.activePage(shown),
    pageID = page.id,
    W = page.width,
    H = page.height;
  const size = measured ?? { width: 960, height: 620 };
  const nodes = ops.pageElements(shown, pageID);
  const active = selected.filter((id) => nodes.some((n) => n.id === id));
  const bounds = active.length ? ops.selectionBounds(shown, active, page) : null;
  const effectiveTool = spaceHeld ? 'hand' : tool;
  const roots = ops.selectionRoots(shown, active);
  const allLocked = !!active.length && active.every((id) => ops.findElement(shown, id)?.locked);
  const allHidden = !!active.length && active.every((id) => ops.findElement(shown, id)?.hidden);
  const groupSelected = active.some((id) => ops.findElement(shown, id)?.type === 'group');
  const pageRef = useRef(page);
  pageRef.current = page;
  const sizeRef = useRef(size);
  sizeRef.current = size;

  // Until the person zooms or pans, the page keeps fitting the workspace.
  const autoFit = useRef(true);
  const setView = useCallback((update: View | ((v: View) => View)) => {
    autoFit.current = false;
    setViewState((old) =>
      clampPan(
        typeof update === 'function' ? update(old) : update,
        pageRef.current,
        sizeRef.current,
      ),
    );
  }, []);

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const measure = () =>
      el.clientWidth > 40 && setMeasured({ width: el.clientWidth, height: el.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);
  // The editor adapts to its own width (an AI drawer or a narrow window shrinks it).
  const density = width < 820 ? 'narrow' : width < 1120 ? 'compact' : 'wide';
  const narrow = density === 'narrow';
  const showLeft = narrow ? drawer === 'left' : prefs.left,
    showRight = narrow ? drawer === 'right' : prefs.right;
  const panel = (side: 'left' | 'right', open: boolean) =>
    narrow ? setDrawer(open ? side : null) : setPrefs({ [side]: open });
  const pageKey = `${pageID}:${W}x${H}`;
  useEffect(() => {
    if (!measured || (fitted.current === pageKey && !autoFit.current)) return;
    fitted.current = pageKey;
    autoFit.current = true;
    setViewState(fitRect({ x: 0, y: 0, width: W, height: H }, measured, 48, 1));
  }, [pageKey, measured, W, H]);

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect(),
        point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
      if (event.ctrlKey || event.metaKey)
        setView((v) => zoomAt(v, v.zoom * Math.exp(-event.deltaY * unit * 0.0016), point));
      else {
        const horizontal = event.shiftKey && !event.deltaX;
        setView((v) => ({
          ...v,
          x: v.x - (horizontal ? event.deltaY : event.deltaX) * unit,
          y: v.y - (horizontal ? 0 : event.deltaY) * unit,
        }));
      }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    const release = (event: globalThis.KeyboardEvent) => event.key === ' ' && setSpaceHeld(false);
    const blur = () => setSpaceHeld(false);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', blur);
    return () => {
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', blur);
    };
  }, [setView]);

  // ---- commits ----
  function commit(next: CanvasScene, coalesce?: string) {
    if (disabled || next === scene) return;
    setError('');
    onChange(next, coalesce ? { coalesce } : undefined);
  }
  function commitGeometry(next: CanvasScene, coalesce?: string): boolean {
    const problem = ops.geometryProblem(next);
    if (problem) {
      setError(problem);
      return false;
    }
    commit(next, coalesce);
    return true;
  }
  function run(action: () => CanvasScene, coalesce?: string) {
    try {
      commitGeometry(action(), coalesce);
    } catch (e) {
      setError(e instanceof Error ? e.message : '修改未完成');
    }
  }

  // ---- view helpers ----
  const viewportPoint = (clientX: number, clientY: number) => {
    const r = viewport.current!.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top };
  };
  const pagePercent = (point: { x: number; y: number }) => {
    const p = toPage(view, point);
    return {
      x: Math.max(0, Math.min(100, (p.x / W) * 100)),
      y: Math.max(0, Math.min(100, (p.y / H) * 100)),
    };
  };
  const center = () => pagePercent({ x: size.width / 2, y: size.height / 2 });
  const zoomBy = (direction: 1 | -1) =>
    setView((v) =>
      zoomAt(v, stepZoom(v.zoom, direction), { x: size.width / 2, y: size.height / 2 }),
    );
  const zoomTo = (zoom: number) =>
    setView((v) => zoomAt(v, zoom, { x: size.width / 2, y: size.height / 2 }));
  const fit = () => {
    setViewState(fitRect({ x: 0, y: 0, width: W, height: H }, size, 48, 4));
    autoFit.current = true;
  };
  const zoomSelection = () =>
    bounds &&
    setView(
      fitRect(
        {
          x: (bounds.x * W) / 100,
          y: (bounds.y * H) / 100,
          width: (bounds.width * W) / 100,
          height: (bounds.height * H) / 100,
        },
        size,
        80,
        4,
      ),
    );

  // ---- editing actions ----
  function insert(item: CatalogItem, at?: { x: number; y: number }) {
    if (disabled) return;
    try {
      const element = catalogElement(item, page);
      let next = ops.insertElement(scene, element, at ?? center());
      if (item.back) next = ops.arrangeElements(next, [element.id], 'back');
      if (commitGeometry(next)) {
        setSelected([element.id]);
        if (ops.elementProblem(element)) {
          panel('right', true);
          setContentFocus((n) => n + 1);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '插入未完成');
    }
  }
  function insertText(text: string, at?: { x: number; y: number }) {
    const element = catalogElement(findCatalogItem('text')!, page);
    element.text = new TextDecoder().decode(new TextEncoder().encode(text).slice(0, 4000));
    try {
      if (commitGeometry(ops.insertElement(scene, element, at ?? center())))
        setSelected([element.id]);
    } catch (e) {
      setError(e instanceof Error ? e.message : '粘贴未完成');
    }
  }
  async function insertImage(file: File, at?: { x: number; y: number }) {
    if (disabled || preview) return;
    try {
      const element = catalogElement(findCatalogItem('image')!, page);
      element.url = await readCanvasImage(file);
      if (!root.current || scene !== currentScene.current) {
        setError('画布已经改变，请重新插入图片');
        return;
      }
      const next = ops.insertElement(scene, element, at ?? center());
      if (new TextEncoder().encode(JSON.stringify(next)).length > 256 * 1024) {
        setError('画布总大小不能超过 256 KB，请使用更小的图片');
        return;
      }
      if (commitGeometry(next)) setSelected([element.id]);
    } catch (e) {
      setError(e instanceof Error ? e.message : '插入图片失败');
    }
  }
  const remove = () => {
    if (!active.length) return;
    commit(ops.removeElements(scene, active));
    setSelected([]);
  };
  function copy(): ops.CanvasClipboard | null {
    const clip = ops.copyElements(scene, active, page);
    if (clip) {
      memoryClipboard = clip;
      pasteCount.current = 0;
    }
    return clip;
  }
  function paste(clip: ops.CanvasClipboard) {
    try {
      const sameSpot = clip.elements.every((e) =>
        scene.elements.some((o) => o.x === e.x && o.y === e.y),
      );
      pasteCount.current += 1;
      const result = ops.pasteElements(scene, clip, sameSpot ? 20 * pasteCount.current : 0);
      if (commitGeometry(result.scene)) setSelected(result.ids);
    } catch (e) {
      setError(e instanceof Error ? e.message : '粘贴未完成');
    }
  }
  function duplicate() {
    try {
      const result = ops.duplicateElements(scene, active, page, 20);
      if (result.ids.length && commitGeometry(result.scene)) setSelected(result.ids);
    } catch (e) {
      setError(e instanceof Error ? e.message : '创建副本未完成');
    }
  }
  function group() {
    try {
      const result = ops.groupElements(scene, active, page);
      if (commitGeometry(result.scene)) setSelected([result.id]);
    } catch (e) {
      setError(e instanceof Error ? e.message : '组合未完成');
    }
  }
  function ungroup() {
    const result = ops.ungroupElements(scene, active, page);
    if (result.ids.length && commitGeometry(result.scene)) setSelected(result.ids);
  }
  const arrange = (mode: 'forward' | 'backward' | 'front' | 'back') =>
    active.length && commit(ops.arrangeElements(scene, active, mode));
  const toggleFlag = (flag: 'locked' | 'hidden') => {
    if (!active.length) return;
    const on = active.every((id) => ops.findElement(scene, id)?.[flag]);
    commit(ops.setFlag(scene, active, flag, !on));
  };
  const nudge = (dx: number, dy: number) => {
    const movable = active.filter((id) => !ops.isLocked(scene, id));
    if (movable.length)
      run(
        () => ops.translateElements(scene, movable, (dx / W) * 100, (dy / H) * 100, page),
        'nudge:' + movable.join(','),
      );
  };
  const switchPage = (id: string) => {
    if (id === pageID || !scene.pages?.some((p) => p.id === id)) return;
    setSelected([]);
    commit({ ...scene, active_page_id: id });
  };

  // ---- pointer interaction ----
  /** Snap targets: every visible element outside the moving trees, plus regions. */
  function peersFor(source: CanvasScene, moving: string[]): CanvasBox[] {
    const set = new Set(moving);
    return [
      ...ops
        .pageElements(source, pageID)
        .filter(
          (e) =>
            !ops.ancestry(source, e.id).some((a) => set.has(a.id)) && !ops.isHidden(source, e.id),
        )
        .map((e) => ops.footprint(source, e.id, page)),
      ...(source.regions ?? []).filter((r) => r.page_id === pageID),
    ];
  }
  const tolerance = () => ({
    x: (6 / (W * view.zoom)) * 100,
    y: (6 / (H * view.zoom)) * 100,
  });
  function down(event: PointerEvent<HTMLDivElement>) {
    const el = viewport.current!;
    if (event.button === 2) {
      const hit = (event.target as HTMLElement)
        .closest('[data-canvas-hit]')
        ?.getAttribute('data-canvas-hit');
      if (hit && !preview) {
        const id = ops.pickTarget(shown, hit, active, event.ctrlKey || event.metaKey);
        if (!active.includes(id)) setSelected([id]);
      }
      return;
    }
    el.focus({ preventScroll: true });
    setMenu(null);
    const start = viewportPoint(event.clientX, event.clientY);
    if (event.button === 1 || effectiveTool === 'hand') {
      event.preventDefault();
      drag.current = { kind: 'pan', x: event.clientX, y: event.clientY, view };
      el.setPointerCapture(event.pointerId);
      return;
    }
    if (event.button !== 0 || preview) return;
    const target = event.target as HTMLElement;
    const edge = target.closest('[data-edge]')?.getAttribute('data-edge') as Edge | 'rotate' | null;
    if (edge && !disabled && active.length) {
      event.preventDefault();
      el.setPointerCapture(event.pointerId);
      if (edge === 'rotate') {
        const id = active[0],
          wb = ops.worldBox(scene, id, page),
          rect = el.getBoundingClientRect();
        const cx = rect.left + view.x + ((wb.x + wb.width / 2) * W * view.zoom) / 100,
          cy = rect.top + view.y + ((wb.y + wb.height / 2) * H * view.zoom) / 100;
        drag.current = {
          kind: 'rotate',
          id,
          cx,
          cy,
          angle: Math.atan2(event.clientY - cy, event.clientX - cx),
          rotation: ops.findElement(scene, id)?.style.rotation ?? 0,
          original: scene,
        };
        return;
      }
      const single = active.length === 1;
      const element = ops.findElement(scene, active[0])!;
      drag.current = {
        kind: 'resize',
        x: event.clientX,
        y: event.clientY,
        edge,
        ids: active.filter((id) => !ops.isLocked(scene, id)),
        original: scene,
        bounds: ops.selectionBounds(scene, active, page)!,
        start: { x: element.x, y: element.y, width: element.width, height: element.height },
        single,
        straight: ops.ancestry(scene, element.id).every((e) => !e.style.rotation),
        peers: peersFor(scene, active),
      };
      return;
    }
    const hit = target.closest('[data-canvas-hit]')?.getAttribute('data-canvas-hit');
    if (hit) {
      event.preventDefault();
      const id = ops.pickTarget(shown, hit, active, event.ctrlKey || event.metaKey);
      if (event.shiftKey) {
        setSelected(active.includes(id) ? active.filter((v) => v !== id) : [...active, id]);
        return;
      }
      const ids = active.includes(id) ? active : [id];
      setSelected(ids);
      const movable = ids.filter((v) => !ops.isLocked(scene, v));
      if (disabled || !movable.length || ops.isLocked(scene, id)) return;
      el.setPointerCapture(event.pointerId);
      drag.current = {
        kind: 'move',
        x: event.clientX,
        y: event.clientY,
        ids: movable,
        original: scene,
        bounds: ops.selectionBounds(scene, movable, page)!,
        peers: peersFor(scene, movable),
        moved: false,
        duplicate: event.altKey,
        click: active.includes(id) && active.length > 1 ? id : undefined,
      };
      return;
    }
    el.setPointerCapture(event.pointerId);
    drag.current = { kind: 'marquee', x: start.x, y: start.y, base: event.shiftKey ? active : [] };
    if (!event.shiftKey) setSelected([]);
  }
  function snapBox(box: CanvasBox, edge: CanvasEdge, peers: CanvasBox[], free: boolean) {
    if (!prefs.snap || free) return { box, guides: [] as Guide[] };
    const t = tolerance();
    const result = snapCanvasBox(box, peers, edge, t.x, t.y);
    const b = { ...result.box },
      step = prefs.grid ? prefs.gridSize : 1;
    const gx = result.guides.some((g) => g.axis === 'x'),
      gy = result.guides.some((g) => g.axis === 'y');
    if (edge === 'move') {
      if (!gx) b.x = roundTo(b.x, W, step);
      if (!gy) b.y = roundTo(b.y, H, step);
    } else {
      if (!gx && edge.includes('w')) {
        const right = b.x + b.width;
        b.x = roundTo(b.x, W, step);
        b.width = right - b.x;
      }
      if (!gx && edge.includes('e')) b.width = roundTo(b.x + b.width, W, step) - b.x;
      if (!gy && edge.includes('n')) {
        const bottom = b.y + b.height;
        b.y = roundTo(b.y, H, step);
        b.height = bottom - b.y;
      }
      if (!gy && edge.includes('s')) b.height = roundTo(b.y + b.height, H, step) - b.y;
    }
    return { box: b, guides: result.guides };
  }
  function moveHandler(event: PointerEvent<HTMLDivElement>) {
    const p = viewportPoint(event.clientX, event.clientY);
    if (pointerText.current) {
      const at = toPage(view, p);
      pointerText.current.textContent = `X ${Math.round(at.x)}  Y ${Math.round(at.y)}`;
    }
    const d = drag.current;
    if (!d) {
      const hit = (event.target as HTMLElement)
        .closest('[data-canvas-hit]')
        ?.getAttribute('data-canvas-hit');
      const id =
        hit && !preview ? ops.pickTarget(shown, hit, active, event.ctrlKey || event.metaKey) : null;
      if (id !== hover) setHover(id);
      return;
    }
    const free = event.ctrlKey || event.metaKey;
    switch (d.kind) {
      case 'pan':
        setView({
          ...d.view,
          x: d.view.x + event.clientX - d.x,
          y: d.view.y + event.clientY - d.y,
        });
        return;
      case 'marquee': {
        const rect = {
          x: Math.min(d.x, p.x),
          y: Math.min(d.y, p.y),
          width: Math.abs(p.x - d.x),
          height: Math.abs(p.y - d.y),
        };
        setMarquee(rect);
        const a = toPage(view, { x: rect.x, y: rect.y }),
          b = toPage(view, { x: rect.x + rect.width, y: rect.y + rect.height });
        const hits = ops.marqueeHits(
          scene,
          pageID,
          {
            x: (a.x / W) * 100,
            y: (a.y / H) * 100,
            width: ((b.x - a.x) / W) * 100,
            height: ((b.y - a.y) / H) * 100,
          },
          page,
        );
        const next = [...new Set([...d.base, ...hits])];
        if (next.join() !== active.join()) setSelected(next);
        return;
      }
      case 'move': {
        let sx = event.clientX - d.x,
          sy = event.clientY - d.y;
        if (!d.moved && Math.hypot(sx, sy) < 3) return;
        if (!d.moved) {
          d.moved = true;
          if (d.duplicate) {
            const clip = ops.copyElements(d.original, d.ids, page);
            if (clip) {
              try {
                const pasted = ops.pasteElements(d.original, clip, 0);
                d.original = pasted.scene;
                d.ids = pasted.ids;
                d.peers = peersFor(pasted.scene, pasted.ids);
                setSelected(pasted.ids);
              } catch (e) {
                setError(e instanceof Error ? e.message : '复制未完成');
              }
            }
          }
        }
        if (event.shiftKey) {
          if (Math.abs(sx) > Math.abs(sy)) sy = 0;
          else sx = 0;
        }
        const dx = (sx / (W * view.zoom)) * 100,
          dy = (sy / (H * view.zoom)) * 100;
        const snapped = snapBox(
          { ...d.bounds, x: d.bounds.x + dx, y: d.bounds.y + dy },
          'move',
          d.peers,
          free,
        );
        d.next = ops.translateElements(
          d.original,
          d.ids,
          snapped.box.x - d.bounds.x,
          snapped.box.y - d.bounds.y,
          page,
        );
        setLocal(d.next);
        setGuides(snapped.guides);
        const moved = ops.selectionBounds(d.next, d.ids, page);
        if (moved)
          setTip({
            x: p.x,
            y: p.y,
            text: `X ${Math.round((moved.x * W) / 100)}  Y ${Math.round((moved.y * H) / 100)}`,
          });
        return;
      }
      case 'resize': {
        const dx = ((event.clientX - d.x) / (W * view.zoom)) * 100,
          dy = ((event.clientY - d.y) / (H * view.zoom)) * 100;
        const options = { keepRatio: event.shiftKey, fromCenter: event.altKey };
        let next: CanvasScene;
        let found: Guide[] = [];
        if (d.single) {
          const id = d.ids[0];
          if (!id) return;
          next = ops.resizeElement(d.original, id, d.start, d.edge, dx, dy, page, options);
          if (next === d.original) return;
          if (d.straight && !options.keepRatio) {
            const snapped = snapBox(ops.footprint(next, id, page), d.edge, d.peers, free);
            found = snapped.guides;
            const element = ops.findElement(next, id)!;
            const frame = ops.frameOf(next, element, page);
            next = ops.replace(
              next,
              new Map([
                [id, ops.fitBox(ops.localBox(frame, { ...snapped.box, rotation: 0 }, page))],
              ]),
            );
          }
        } else {
          let to = ops.resizeBox(d.bounds, d.edge, dx, dy, options);
          if (!options.keepRatio) {
            const snapped = snapBox(to, d.edge, d.peers, free);
            to = snapped.box;
            found = snapped.guides;
          }
          next = ops.scaleElements(d.original, d.ids, d.bounds, to, page);
        }
        d.next = next;
        setLocal(next);
        setGuides(found);
        const b = d.single
          ? ops.worldBox(next, d.ids[0], page)
          : ops.selectionBounds(next, d.ids, page);
        if (b)
          setTip({
            x: p.x,
            y: p.y,
            text: `${Math.round((b.width * W) / 100)} × ${Math.round((b.height * H) / 100)}`,
          });
        return;
      }
      case 'rotate': {
        const angle = Math.atan2(event.clientY - d.cy, event.clientX - d.cx);
        const raw = d.rotation + ((angle - d.angle) * 180) / Math.PI;
        const value = event.shiftKey ? Math.round(raw / 15) * 15 : Math.round(raw);
        d.next = ops.rotateElement(d.original, d.id, value);
        setLocal(d.next);
        setTip({ x: p.x, y: p.y, text: `${ops.normalizeAngle(value)}°` });
        return;
      }
    }
  }
  function finish(cancel = false) {
    const d = drag.current;
    drag.current = null;
    setGuides([]);
    setTip(null);
    setMarquee(null);
    setLocal(null);
    if (!d || cancel) return;
    if (d.kind === 'move' && !d.moved) {
      if (d.click) setSelected([d.click]);
      return;
    }
    if ((d.kind === 'move' || d.kind === 'resize' || d.kind === 'rotate') && d.next)
      commitGeometry(d.next);
  }
  /** Edit text on the canvas when the element's formatting survives it. */
  function startInline(id: string): boolean {
    const e = ops.findElement(scene, id);
    const text = e && !disabled && !preview && !ops.isLocked(scene, id) ? ops.inlineText(e) : null;
    if (text === null) return false;
    setSelected([id]);
    setInline({ id, text });
    return true;
  }
  function commitInline(text: string) {
    const current = inline;
    setInline(null);
    if (current && text !== current.text && ops.findElement(scene, current.id))
      commit(ops.patchElements(scene, [current.id], (n) => ops.withInlineText(n, text)));
    viewport.current?.focus({ preventScroll: true });
  }
  function doubleClick(event: React.MouseEvent<HTMLDivElement>) {
    if (preview || disabled) return;
    // Pointer capture retargets click events to the viewport; look under the pointer.
    const hit = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest('[data-canvas-hit]')
      ?.getAttribute('data-canvas-hit');
    if (!hit) return;
    const inner = ops.enterTarget(shown, hit, active);
    if (inner) {
      setSelected([inner]);
      return;
    }
    const target = active.length === 1 ? active[0] : hit;
    if (startInline(target)) return;
    setSelected([target]);
    panel('right', true);
    setContentFocus((n) => n + 1);
  }
  function drop(event: DragEvent<HTMLDivElement>) {
    const key = event.dataTransfer.getData(catalogMime);
    const text =
      event.dataTransfer.getData('text/uri-list') || event.dataTransfer.getData('text/plain');
    if (!key && !text && !event.dataTransfer.files.length) return;
    event.preventDefault();
    const at = pagePercent(viewportPoint(event.clientX, event.clientY));
    const item = key ? findCatalogItem(key) : undefined;
    if (disabled || preview) return;
    if (event.dataTransfer.files.length) void insertImage(event.dataTransfer.files[0], at);
    else if (item) insert(item, at);
    else if (text && !disabled) insertText(text.split('\n')[0], at);
  }

  // ---- keyboard and clipboard ----
  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (typing(event.target) || event.defaultPrevented) return;
    const mod = event.ctrlKey || event.metaKey,
      key = event.key.toLowerCase(),
      code = event.code;
    const handled = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (key === 'escape') {
      if (drag.current) finish(true);
      else if (menu) setMenu(null);
      else setSelected([]);
      return;
    }
    if (key === ' ' && !mod) {
      if (!(event.target as HTMLElement).closest('button')) {
        handled();
        setSpaceHeld(true);
      }
      return;
    }
    if (mod && (key === '=' || key === '+')) return (handled(), zoomBy(1));
    if (mod && key === '-') return (handled(), zoomBy(-1));
    if ((mod && key === '0') || (event.shiftKey && !mod && code === 'Digit1'))
      return (handled(), fit());
    if ((mod && key === '1') || (event.shiftKey && !mod && code === 'Digit0'))
      return (handled(), zoomTo(1));
    if (event.shiftKey && !mod && code === 'Digit2') return (handled(), zoomSelection());
    if (key === '?' || (event.shiftKey && code === 'Slash')) return (handled(), setHelp(true));
    if (!mod && !event.altKey && key === 'v') return setTool('select');
    if (!mod && !event.shiftKey && key === 'h') return setTool('hand');
    if (mod && key === 'a') return (handled(), setSelected(ops.selectableRoots(scene, pageID)));
    if (disabled || preview) return;
    if (!mod && !event.altKey && ['t', 'r', 'o'].includes(key)) {
      const item = findCatalogItem(key === 't' ? 'text' : key === 'r' ? 'shape' : 'circle');
      return item && (handled(), insert(item));
    }
    if (key === 'enter' && active.length) {
      handled();
      if (event.shiftKey) {
        const parents = [
          ...new Set(active.map((id) => ops.findElement(scene, id)?.parent_id).filter(Boolean)),
        ] as string[];
        if (parents.length) setSelected(parents);
      } else {
        const children = scene.elements.filter((e) => e.parent_id && active.includes(e.parent_id));
        if (children.length) setSelected(children.map((e) => e.id));
        else if (active.length === 1 && !startInline(active[0])) {
          panel('right', true);
          setContentFocus((n) => n + 1);
        }
      }
      return;
    }
    if (!active.length) return;
    if (mod && key === 'd') return (handled(), duplicate());
    if (mod && key === 'g') return (handled(), event.shiftKey ? ungroup() : group());
    if (mod && (code === 'BracketRight' || key === ']'))
      return (handled(), arrange(event.shiftKey ? 'front' : 'forward'));
    if (mod && (code === 'BracketLeft' || key === '['))
      return (handled(), arrange(event.shiftKey ? 'back' : 'backward'));
    if (mod && event.shiftKey && key === 'l') return (handled(), toggleFlag('locked'));
    if (mod && event.shiftKey && key === 'h') return (handled(), toggleFlag('hidden'));
    if (key === 'delete' || key === 'backspace') return (handled(), remove());
    const arrows: Record<string, [number, number]> = {
      arrowleft: [-1, 0],
      arrowright: [1, 0],
      arrowup: [0, -1],
      arrowdown: [0, 1],
    };
    if (arrows[key] && !mod) {
      handled();
      const step = event.shiftKey ? 10 : 1;
      nudge(arrows[key][0] * step, arrows[key][1] * step);
    }
  }
  function onCopy(event: ClipboardEvent<HTMLDivElement>, cut = false) {
    if (typing(event.target) || preview || !active.length) return;
    const clip = copy();
    if (!clip) return;
    event.preventDefault();
    const json = JSON.stringify(clip);
    event.clipboardData.setData(ops.clipboardMime, json);
    event.clipboardData.setData('text/plain', json);
    if (cut && !disabled) remove();
  }
  function onPaste(event: ClipboardEvent<HTMLDivElement>) {
    if (typing(event.target) || preview || disabled) return;
    if (event.clipboardData.files.length) {
      event.preventDefault();
      void insertImage(event.clipboardData.files[0]);
      return;
    }
    const data =
      event.clipboardData.getData(ops.clipboardMime) || event.clipboardData.getData('text/plain');
    const clip = ops.readClipboard(data);
    event.preventDefault();
    if (clip) paste(clip);
    else if (data.trim()) insertText(data.trim());
    else if (memoryClipboard) paste(memoryClipboard);
  }
  async function menuPaste() {
    if (memoryClipboard) return paste(memoryClipboard);
    try {
      const text = await navigator.clipboard.readText();
      const clip = ops.readClipboard(text);
      if (clip) paste(clip);
      else if (text.trim()) insertText(text.trim());
    } catch {
      setError('浏览器未允许读取剪贴板，请按 Ctrl+V 粘贴');
    }
  }
  function menuCopy(cut = false) {
    const clip = copy();
    if (!clip) return;
    void navigator.clipboard?.writeText(JSON.stringify(clip)).catch(() => undefined);
    if (cut) remove();
  }

  const issue = useMemo(() => {
    try {
      validateScene(scene);
      return null;
    } catch {
      for (const e of scene.elements) {
        const problem = ops.elementProblem(e);
        if (problem)
          return { id: e.id, page: e.page_id ?? '', text: `「${ops.elementLabel(e)}」${problem}` };
      }
      if (new TextEncoder().encode(JSON.stringify(scene)).length > 256 * 1024)
        return { id: '', page: '', text: '画布超过 256 KB，请减少图片或内容' };
      const geometry = ops.geometryProblem(scene);
      return { id: '', page: '', text: geometry ?? '画布中有无效内容，保存前请检查' };
    }
  }, [scene]);

  useEffect(() => {
    onValidityChange?.(!jsonInvalid && !issue);
  }, [jsonInvalid, issue, onValidityChange]);

  const canvasMenu: MenuItem[] = [
    {
      label: '剪切',
      shortcut: 'Ctrl+X',
      disabled: !active.length || disabled,
      onSelect: () => menuCopy(true),
    },
    { label: '复制', shortcut: 'Ctrl+C', disabled: !active.length, onSelect: () => menuCopy() },
    { label: '粘贴', shortcut: 'Ctrl+V', disabled, onSelect: () => void menuPaste() },
    {
      label: '创建副本',
      shortcut: 'Ctrl+D',
      disabled: !active.length || disabled,
      onSelect: duplicate,
    },
    {
      label: '删除',
      shortcut: 'Delete',
      danger: true,
      disabled: !active.length || disabled,
      onSelect: remove,
    },
    'separator',
    {
      label: '置于顶层',
      shortcut: 'Ctrl+Shift+]',
      disabled: !active.length || disabled,
      onSelect: () => arrange('front'),
    },
    {
      label: '上移一层',
      shortcut: 'Ctrl+]',
      disabled: !active.length || disabled,
      onSelect: () => arrange('forward'),
    },
    {
      label: '下移一层',
      shortcut: 'Ctrl+[',
      disabled: !active.length || disabled,
      onSelect: () => arrange('backward'),
    },
    {
      label: '置于底层',
      shortcut: 'Ctrl+Shift+[',
      disabled: !active.length || disabled,
      onSelect: () => arrange('back'),
    },
    'separator',
    { label: '组合', shortcut: 'Ctrl+G', disabled: roots.length < 2 || disabled, onSelect: group },
    {
      label: '解组',
      shortcut: 'Ctrl+Shift+G',
      disabled: !groupSelected || disabled,
      onSelect: ungroup,
    },
    {
      label: allLocked ? '解锁' : '锁定',
      shortcut: 'Ctrl+Shift+L',
      disabled: !active.length || disabled,
      onSelect: () => toggleFlag('locked'),
    },
    {
      label: allHidden ? '显示' : '隐藏',
      shortcut: 'Ctrl+Shift+H',
      disabled: !active.length || disabled,
      onSelect: () => toggleFlag('hidden'),
    },
    'separator',
    {
      label: '全选',
      shortcut: 'Ctrl+A',
      onSelect: () => setSelected(ops.selectableRoots(scene, pageID)),
    },
    { label: '缩放到所选', shortcut: 'Shift+2', disabled: !active.length, onSelect: zoomSelection },
    { label: '适合窗口', shortcut: 'Shift+1', onSelect: fit },
  ];
  const zoomMenu: MenuItem[] = [
    { label: '放大', shortcut: 'Ctrl+=', onSelect: () => zoomBy(1) },
    { label: '缩小', shortcut: 'Ctrl+-', onSelect: () => zoomBy(-1) },
    { label: '适合窗口', shortcut: 'Shift+1', onSelect: fit },
    { label: '缩放到所选', shortcut: 'Shift+2', disabled: !active.length, onSelect: zoomSelection },
    'separator',
    ...[0.5, 1, 2].map((z) => ({
      label: `${z * 100}%`,
      shortcut: z === 1 ? 'Shift+0' : undefined,
      checked: Math.abs(view.zoom - z) < 0.001,
      onSelect: () => zoomTo(z),
    })),
    'separator',
    { label: '标尺', checked: prefs.rulers, onSelect: () => setPrefs({ rulers: !prefs.rulers }) },
    { label: '网格', checked: prefs.grid, onSelect: () => setPrefs({ grid: !prefs.grid }) },
    { label: '吸附', checked: prefs.snap, onSelect: () => setPrefs({ snap: !prefs.snap }) },
  ];

  // ---- rendering ----
  const z = view.zoom;
  const screenBox = (b: CanvasBox) => ({
    left: view.x + (b.x * W * z) / 100,
    top: view.y + (b.y * H * z) / 100,
    width: (b.width * W * z) / 100,
    height: (b.height * H * z) / 100,
  });
  const rotatedStyle = (id: string) => {
    const b = ops.worldBox(shown, id, page);
    return { ...screenBox(b), transform: b.rotation ? `rotate(${b.rotation}deg)` : undefined };
  };
  const single = active.length === 1 ? active[0] : null;
  const singleLocked = single ? ops.isLocked(shown, single) : false;
  const handles = !preview && !disabled && !(single && singleLocked) && active.length > 0;
  const renderScene = shown.pages?.length
    ? shown
    : { ...shown, pages: [{ id: '', name: '画布', width: W, height: H }] };
  const rows = ops.layerRows(shown, pageID);
  const gridPx = prefs.gridSize * z;
  const dragging = !!drag.current && drag.current.kind !== 'marquee';
  const tabs = [
    { id: 'insert', label: '插入', icon: Blocks },
    { id: 'layers', label: '图层', icon: Layers },
    { id: 'pages', label: '页面', icon: Files },
  ] as const;

  return (
    <div
      ref={root}
      className={`cv-editor rich-editor density-${density}${focusMode ? ' is-focus' : ''}`}
      onKeyDown={keyDown}
      onCopy={(e) => onCopy(e)}
      onCut={(e) => onCopy(e, true)}
      onPaste={onPaste}
    >
      <header
        className={`cv-topbar rich-ribbon${policyToolbar != null ? ' has-policy' : ''}`}
        aria-label="绘图工具"
      >
        {documentToolbar != null && (
          <div className="cv-doc rich-document-tools" role="group" aria-label="文档工具">
            {documentToolbar}
          </div>
        )}
        <div className="cv-tools rich-tools" role="toolbar" aria-label="画布工具">
          <div className="cv-tool-group" role="group" aria-label="工具">
            <IconButton
              label="选择"
              icon={MousePointer2}
              shortcut="V"
              pressed={effectiveTool === 'select'}
              onClick={() => setTool('select')}
            />
            <IconButton
              label="抓手"
              icon={Hand}
              shortcut="H 或按住空格"
              pressed={effectiveTool === 'hand'}
              onClick={() => setTool('hand')}
            />
          </div>
          <div className="cv-tool-group" role="group" aria-label="快速添加">
            <IconButton
              label="添加文字"
              icon={Type}
              shortcut="T"
              disabled={disabled || scene.elements.length >= ops.elementLimit}
              onClick={() => insert(findCatalogItem('text')!)}
            />
            <IconButton
              label="添加矩形"
              icon={Square}
              shortcut="R"
              disabled={disabled || scene.elements.length >= ops.elementLimit}
              onClick={() => insert(findCatalogItem('shape')!)}
            />
            <IconButton
              label="添加图片"
              icon={ImageIcon}
              disabled={disabled || scene.elements.length >= ops.elementLimit}
              onClick={() => insert(findCatalogItem('image')!)}
            />
          </div>
          <div className="cv-tool-group" role="group" aria-label="排列">
            <IconButton
              label="组合"
              icon={Group}
              shortcut="Ctrl+G"
              disabled={disabled || roots.length < 2}
              onClick={group}
            />
            <IconButton
              label="解组"
              icon={Ungroup}
              shortcut="Ctrl+Shift+G"
              disabled={disabled || !groupSelected}
              onClick={ungroup}
            />
            <IconButton
              label="置于顶层"
              icon={BringToFront}
              shortcut="Ctrl+Shift+]"
              disabled={disabled || !active.length}
              onClick={() => arrange('front')}
            />
            <IconButton
              label="置于底层"
              icon={SendToBack}
              shortcut="Ctrl+Shift+["
              disabled={disabled || !active.length}
              onClick={() => arrange('back')}
            />
          </div>
          <span className="cv-spacer" />
          <div className="cv-tool-group" role="group" aria-label="缩放">
            <IconButton label="缩小" icon={ZoomOut} shortcut="Ctrl+-" onClick={() => zoomBy(-1)} />
            <button
              type="button"
              className="cv-zoom"
              aria-label="画布缩放"
              title="缩放选项"
              aria-haspopup="menu"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setMenu({ x: r.left, y: r.bottom + 4, kind: 'zoom' });
              }}
            >
              {Math.round(z * 100)}%
            </button>
            <IconButton label="放大" icon={ZoomIn} shortcut="Ctrl+=" onClick={() => zoomBy(1)} />
            <IconButton label="适合窗口" icon={Maximize} shortcut="Shift+1" onClick={fit} />
          </div>
          <div className="cv-tool-group" role="group" aria-label="辅助">
            <IconButton
              label="吸附"
              icon={Magnet}
              pressed={prefs.snap}
              onClick={() => setPrefs({ snap: !prefs.snap })}
            />
            <IconButton
              label="网格"
              icon={Grid3x3}
              pressed={prefs.grid}
              onClick={() => setPrefs({ grid: !prefs.grid })}
            />
            <IconButton
              label="标尺"
              icon={Ruler}
              pressed={prefs.rulers}
              onClick={() => setPrefs({ rulers: !prefs.rulers })}
            />
          </div>
          <div className="cv-tool-group" role="group" aria-label="模式">
            <IconButton
              label={preview ? '返回编辑' : '预览'}
              icon={preview ? Pencil : Eye}
              pressed={preview}
              onClick={() => {
                setPreview(!preview);
                setSelected([]);
                setInline(null);
              }}
            />
            <IconButton
              label={focusMode ? '退出专注模式' : '专注模式'}
              icon={focusMode ? Minimize2 : Maximize2}
              pressed={focusMode}
              onClick={() => {
                fitted.current = '';
                setFocusMode(!focusMode);
              }}
            />
            <IconButton label="快捷键" icon={Keyboard} shortcut="?" onClick={() => setHelp(true)} />
          </div>
        </div>
        {policyToolbar != null && (
          <div className="cv-policy rich-policy-tools" role="group" aria-label="策略工具">
            {policyToolbar}
          </div>
        )}
      </header>
      <div className="cv-body" data-left={showLeft} data-right={showRight}>
        {showLeft && (
          <aside className="cv-left" aria-label="插入、图层与页面">
            <div className="cv-tabs" role="tablist" aria-label="左侧面板">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  id={`${tabsID}-${t.id}-tab`}
                  aria-controls={`${tabsID}-${t.id}`}
                  aria-selected={leftTab === t.id}
                  title={t.label}
                  onClick={() => setLeftTab(t.id)}
                >
                  <t.icon aria-hidden="true" />
                  {t.label}
                </button>
              ))}
              <IconButton
                className="cv-collapse"
                label="收起左侧面板"
                icon={PanelLeftClose}
                onClick={() => panel('left', false)}
              />
            </div>
            <div
              id={`${tabsID}-insert`}
              role="tabpanel"
              aria-labelledby={`${tabsID}-insert-tab`}
              hidden={leftTab !== 'insert'}
              className="cv-panel"
            >
              <InsertPanel
                disabled={disabled}
                full={scene.elements.length >= ops.elementLimit}
                onInsert={(item) => insert(item)}
              />
            </div>
            <div
              id={`${tabsID}-layers`}
              role="tabpanel"
              aria-labelledby={`${tabsID}-layers-tab`}
              hidden={leftTab !== 'layers'}
              className="cv-panel"
            >
              <LayersPanel
                scene={shown}
                pageID={pageID}
                selected={active}
                hover={hover}
                disabled={disabled}
                onSelect={setSelected}
                onHover={setHover}
                onFlag={(id, flag, value) => commit(ops.setFlag(scene, [id], flag, value))}
                onRename={(id, name) => commit(ops.renameElement(scene, id, name))}
                onMove={(id, target, place) => commit(ops.moveLayer(scene, id, target, place))}
              />
            </div>
            <div
              id={`${tabsID}-pages`}
              role="tabpanel"
              aria-labelledby={`${tabsID}-pages-tab`}
              hidden={leftTab !== 'pages'}
              className="cv-panel"
            >
              <PagesPanel
                scene={scene}
                disabled={disabled}
                onSelect={switchPage}
                onAdd={() => run(() => ops.addPage(scene))}
                onDuplicate={(id) => run(() => ops.duplicatePage(scene, id))}
                onDelete={(id) => {
                  setSelected([]);
                  run(() => ops.deletePage(scene, id));
                }}
                onRename={(id, name) => commit(ops.updatePage(scene, id, { name }))}
                onMove={(id, direction) => commit(ops.movePage(scene, id, direction))}
              />
            </div>
          </aside>
        )}
        <section className="cv-workspace" aria-label="场景工作区">
          <div
            ref={viewport}
            className={`cv-viewport tool-${effectiveTool}${dragging ? ' is-dragging' : ''}`}
            tabIndex={0}
            role="application"
            aria-label="画布：拖动空白处框选，滚轮平移，Ctrl+滚轮缩放"
            onPointerDown={down}
            onPointerMove={moveHandler}
            onPointerUp={() => finish()}
            onPointerCancel={() => finish(true)}
            onPointerLeave={() => !drag.current && hover && setHover(null)}
            onDoubleClick={doubleClick}
            onContextMenu={(e) => {
              e.preventDefault();
              if (!preview) setMenu({ x: e.clientX, y: e.clientY, kind: 'canvas' });
            }}
            onDragOver={(e) => {
              const types = [...e.dataTransfer.types];
              if (
                types.includes(catalogMime) ||
                types.includes('text/uri-list') ||
                types.includes('Files')
              ) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
              }
            }}
            onDrop={drop}
          >
            <div className="cv-page-label" style={{ left: view.x, top: view.y - 22 }}>
              {page.paged ? page.name : '画布'} · {W} × {H}
            </div>
            <div
              className="cv-artboard"
              style={{ left: view.x, top: view.y, width: W * z, height: H * z }}
            >
              <div className="cv-render" style={{ width: W, height: H, transform: `scale(${z})` }}>
                <SceneRenderer scene={renderScene} pageID={pageID} interactive={preview} />
              </div>
              {prefs.grid && !preview && gridPx >= 6 && (
                <div className="cv-grid" style={{ backgroundSize: `${gridPx}px ${gridPx}px` }} />
              )}
              {!preview &&
                shown.regions
                  ?.filter((r) => r.page_id === pageID)
                  .map((r) => (
                    <div
                      key={r.id}
                      className={`cv-region ${r.kind}`}
                      style={{
                        left: `${r.x}%`,
                        top: `${r.y}%`,
                        width: `${r.width}%`,
                        height: `${r.height}%`,
                      }}
                    >
                      <span>{r.kind === 'public' ? '公共 · 锁定' : '个人区域'}</span>
                    </div>
                  ))}
              {!preview && (
                <div className="cv-hits" aria-hidden="true">
                  {rows
                    .filter((r) => !ops.isHidden(shown, r.element.id))
                    .map(({ element: e }) => {
                      const b = ops.worldBox(shown, e.id, page);
                      const problem = ops.elementProblem(e);
                      return (
                        <div
                          key={e.id}
                          className={`cv-hit${ops.isLocked(shown, e.id) ? ' locked' : ''}${problem ? ' problem' : ''}`}
                          data-canvas-hit={e.id}
                          style={{
                            left: `${b.x}%`,
                            top: `${b.y}%`,
                            width: `${b.width}%`,
                            height: `${b.height}%`,
                            transform: b.rotation ? `rotate(${b.rotation}deg)` : undefined,
                          }}
                        >
                          {problem && <span>{problem}</span>}
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
            {!preview && (
              <div className="cv-overlay">
                {hover && !active.includes(hover) && nodes.some((n) => n.id === hover) && (
                  <div className="cv-outline hover" style={rotatedStyle(hover)} />
                )}
                {active.length > 1 &&
                  active.map((id) => (
                    <div key={id} className="cv-outline member" style={rotatedStyle(id)} />
                  ))}
                {single && !inline && (
                  <div
                    className={`cv-selection${singleLocked ? ' locked' : ''}`}
                    style={rotatedStyle(single)}
                  >
                    {handles &&
                      edges.map((edge) => (
                        <span key={edge} className={`cv-handle ${edge}`} data-edge={edge} />
                      ))}
                    {handles && (
                      <span
                        className="cv-rotate"
                        data-edge="rotate"
                        title="旋转（按住 Shift 每次 15°）"
                      />
                    )}
                  </div>
                )}
                {active.length > 1 && bounds && (
                  <div className="cv-selection multi" style={screenBox(bounds)}>
                    {handles &&
                      edges.map((edge) => (
                        <span key={edge} className={`cv-handle ${edge}`} data-edge={edge} />
                      ))}
                  </div>
                )}
                {bounds && !tip && (
                  <div
                    className="cv-size-label"
                    style={{
                      left: screenBox(bounds).left + screenBox(bounds).width / 2,
                      top: screenBox(bounds).top + screenBox(bounds).height + 8,
                    }}
                  >
                    {single
                      ? `${Math.round((ops.worldBox(shown, single, page).width * W) / 100)} × ${Math.round((ops.worldBox(shown, single, page).height * H) / 100)}`
                      : `${Math.round((bounds.width * W) / 100)} × ${Math.round((bounds.height * H) / 100)}`}
                  </div>
                )}
                {inline && nodes.some((n) => n.id === inline.id) && (
                  <>
                    <style>{`.cv-render [data-canvas-element="${inline.id}"]{visibility:hidden}`}</style>
                    <InlineText
                      key={inline.id}
                      element={ops.findElement(shown, inline.id)!}
                      initial={inline.text}
                      box={rotatedStyle(inline.id)}
                      zoom={z}
                      onCommit={commitInline}
                      onCancel={() => {
                        setInline(null);
                        viewport.current?.focus({ preventScroll: true });
                      }}
                    />
                  </>
                )}
                {guides.map((g, i) => (
                  <div
                    key={i}
                    className={`cv-guide ${g.axis}`}
                    style={
                      g.axis === 'x'
                        ? { left: view.x + (g.value * W * z) / 100 }
                        : { top: view.y + (g.value * H * z) / 100 }
                    }
                  />
                ))}
                {marquee && (
                  <div
                    className="cv-marquee"
                    style={{
                      left: marquee.x,
                      top: marquee.y,
                      width: marquee.width,
                      height: marquee.height,
                    }}
                  />
                )}
                {tip && (
                  <div className="cv-tip" style={{ left: tip.x + 14, top: tip.y + 18 }}>
                    {tip.text}
                  </div>
                )}
              </div>
            )}
          </div>
          {prefs.rulers && !preview && (
            <Rulers
              view={view}
              size={size}
              mark={
                bounds && {
                  x: (bounds.x * W) / 100,
                  y: (bounds.y * H) / 100,
                  width: (bounds.width * W) / 100,
                  height: (bounds.height * H) / 100,
                }
              }
            />
          )}
          {!showLeft && (
            <IconButton
              className="cv-reveal left"
              label="展开左侧面板"
              icon={PanelLeftOpen}
              onClick={() => panel('left', true)}
            />
          )}
          {!showRight && (
            <IconButton
              className="cv-reveal right"
              label="展开属性面板"
              icon={PanelRightOpen}
              onClick={() => panel('right', true)}
            />
          )}
          {error && (
            <div className="cv-toast" role="alert">
              {error}
              <button type="button" aria-label="关闭提示" onClick={() => setError('')}>
                <X aria-hidden="true" />
              </button>
            </div>
          )}
          <footer className="cv-status">
            {scene.pages && scene.pages.length > 1 ? (
              <select
                aria-label="当前页面"
                value={pageID}
                onChange={(e) => switchPage(e.target.value)}
              >
                {scene.pages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            ) : (
              <span>{page.paged ? page.name : '画布'}</span>
            )}
            <span>
              {W} × {H}
            </span>
            <span ref={pointerText} className="cv-pointer">
              X — Y —
            </span>
            <span>
              {bounds
                ? `已选 ${active.length} · ${Math.round((bounds.width * W) / 100)} × ${Math.round((bounds.height * H) / 100)}`
                : '未选择'}
            </span>
            <span className={scene.elements.length >= ops.elementLimit ? 'warn' : ''}>
              元素 {scene.elements.length}/{ops.elementLimit}
            </span>
            <span className="cv-spacer" />
            {issue && (
              <button
                type="button"
                className="cv-issue"
                title="点击定位"
                onClick={() => {
                  if (!issue.id) return;
                  if (issue.page && issue.page !== pageID) switchPage(issue.page);
                  setSelected([issue.id]);
                  panel('right', true);
                }}
              >
                <CircleExclamationPoint aria-hidden="true" />
                {issue.text}
              </button>
            )}
            <span>{Math.round(z * 100)}%</span>
          </footer>
        </section>
        {showRight && (
          <aside className="cv-right" aria-label="属性">
            <div className="cv-right-head">
              <strong>{active.length ? '属性' : '页面设置'}</strong>
              <IconButton
                className="cv-collapse"
                label="收起属性面板"
                icon={PanelRightClose}
                onClick={() => panel('right', false)}
              />
            </div>
            <Inspector
              scene={shown}
              selected={active}
              page={page}
              disabled={disabled || preview}
              commit={commit}
              commitGeometry={commitGeometry}
              run={run}
              jsonDrafts={jsonDrafts}
              setJSONDrafts={setJSONDrafts}
              prefs={prefs}
              setPrefs={setPrefs}
              ratioLock={ratioLock}
              setRatioLock={setRatioLock}
              contentFocus={contentFocus}
              onGroup={group}
              onUngroup={ungroup}
              onSplitRegions={() => run(() => ops.splitPageRegions(scene))}
              onRemoveRegions={() => run(() => ops.removePageRegions(scene, pageID))}
            />
          </aside>
        )}
      </div>
      {menu && (
        <Menu
          x={menu.x}
          y={menu.y}
          label={menu.kind === 'zoom' ? '缩放' : '画布操作'}
          items={menu.kind === 'zoom' ? zoomMenu : canvasMenu}
          onClose={closeMenu}
        />
      )}
      {help && <ShortcutHelp onClose={() => setHelp(false)} />}
    </div>
  );
}
