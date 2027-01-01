import { gameSlot } from '../gameSlot';
// Pure scene operations used by the editor. Coordinates follow the scene
// contract: percentages of the parent box (roots: of the page). "World"
// boxes are page percentages; transforms that cross parents convert through
// physical page pixels so rotated groups stay exact.
import type { CanvasElement, CanvasRegion, CanvasScene } from '../scene';
import {
  rotatedCanvasBounds,
  resizeRotatedCanvasBox,
  sceneWorldBox,
  type CanvasBox,
  type CanvasEdge,
  type SceneBox,
} from '../editorGeometry';
import { isCanvasImage } from '../image';
import { componentLabels, subtree, validateScene, newCanvasID } from '../sceneModel';
import { richTextPlainText, type RichTextDocument } from '../richText';

export type Point = { x: number; y: number };
export type PageInfo = {
  id: string;
  name: string;
  width: number;
  height: number;
  background?: string;
  paged: boolean;
};
export const elementLimit = 200;

export function activePage(scene: CanvasScene): PageInfo {
  const id = scene.active_page_id ?? '';
  const page = scene.pages?.find((p) => p.id === id);
  return page
    ? { ...page, paged: true }
    : { id: '', name: '画布', width: 1920, height: 1080, paged: false };
}
export const pageElements = (scene: CanvasScene, pageID: string) =>
  scene.elements.filter((e) => (e.page_id ?? '') === pageID);

const indexes = new WeakMap<readonly CanvasElement[], Map<string, CanvasElement>>();
function index(scene: CanvasScene) {
  let map = indexes.get(scene.elements);
  if (!map) {
    map = new Map(scene.elements.map((e) => [e.id, e]));
    indexes.set(scene.elements, map);
  }
  return map;
}
export const findElement = (scene: CanvasScene, id: string) => index(scene).get(id);

/** [element, parent, …, root]. */
export function ancestry(scene: CanvasScene, id: string): CanvasElement[] {
  const byID = index(scene),
    chain: CanvasElement[] = [];
  let current = byID.get(id);
  while (current && chain.length < 10 && !chain.includes(current)) {
    chain.push(current);
    current = current.parent_id ? byID.get(current.parent_id) : undefined;
  }
  return chain;
}
export const isHidden = (scene: CanvasScene, id: string) =>
  ancestry(scene, id).some((e) => e.hidden);
export const isLocked = (scene: CanvasScene, id: string) =>
  ancestry(scene, id).some((e) => e.locked);

/** Selected elements whose ancestors are not selected, in scene order. */
export function selectionRoots(scene: CanvasScene, ids: readonly string[]): CanvasElement[] {
  const set = new Set(ids);
  return scene.elements.filter(
    (e) =>
      set.has(e.id) &&
      !ancestry(scene, e.id)
        .slice(1)
        .some((a) => set.has(a.id)),
  );
}

export type LayerRow = { element: CanvasElement; depth: number; children: number };
/** Depth-first paint order (first row is painted first, i.e. backmost). */
export function layerRows(scene: CanvasScene, pageID: string): LayerRow[] {
  const nodes = pageElements(scene, pageID),
    rows: LayerRow[] = [];
  const walk = (parent: string, depth: number) => {
    for (const element of nodes)
      if ((element.parent_id ?? '') === parent) {
        rows.push({
          element,
          depth,
          children: nodes.filter((n) => n.parent_id === element.id).length,
        });
        if (depth < 8) walk(element.id, depth + 1);
      }
  };
  walk('', 0);
  return rows;
}

export function elementLabel(e: CanvasElement): string {
  if (e.name?.trim()) return e.name.trim();
  const text = (e.text ?? '').split('\n')[0].trim();
  if (text && e.type !== 'icon') return text.length > 24 ? text.slice(0, 23) + '…' : text;
  if (e.type === 'frame' && e.html !== undefined) return 'HTML';
  if (e.type === 'web_game') return '网页游戏 · 插槽 ' + (gameSlot(e.data) ?? '—');
  return componentLabels[e.type];
}

// ---- in-place text ----

/** Text the canvas can edit in place without losing formatting; null when it cannot. */
export function inlineText(e: CanvasElement): string | null {
  if (e.type === 'button' || e.type === 'memo') return e.text ?? '';
  if (e.type !== 'text') return null;
  if (!e.rich_text) return e.text ?? '';
  const blocks = e.rich_text.blocks,
    b0 = blocks[0],
    r0 = b0.runs[0];
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const uniform = blocks.every(
    (b) =>
      b.type === b0.type &&
      b.level === b0.level &&
      b.align === b0.align &&
      b.runs.every((r) => same(r.marks, r0.marks) && same(r.style, r0.style)),
  );
  return uniform ? richTextPlainText(e.rich_text) : null;
}
function clip(text: string, bytes: number): string {
  const encoded = new TextEncoder().encode(text);
  return encoded.length <= bytes
    ? text
    : new TextDecoder().decode(encoded.slice(0, bytes)).replace(/\uFFFD$/, '');
}
/** Apply in-place edited text, keeping the uniform rich text format. */
export function withInlineText(e: CanvasElement, raw: string): CanvasElement {
  const text = clip(raw.replace(/\r\n?/g, '\n'), 4000);
  if (e.type === 'text' && e.rich_text) {
    const b0 = e.rich_text.blocks[0],
      r0 = b0.runs[0];
    const rich_text: RichTextDocument = {
      version: 1,
      blocks: text
        .split('\n')
        .slice(0, 64)
        .map((line) => ({ ...b0, runs: [{ ...r0, text: line }] })),
    };
    return { ...e, rich_text, text: richTextPlainText(rich_text) };
  }
  return { ...e, text: e.type === 'button' ? text.replace(/\n/g, ' ') : text };
}

// ---- geometry ----
type Size = { width: number; height: number };
export const worldBox = (scene: CanvasScene, id: string, page: Size): SceneBox =>
  sceneWorldBox(scene.elements, id, page.width, page.height);
export function footprint(scene: CanvasScene, id: string, page: Size): CanvasBox {
  const b = worldBox(scene, id, page);
  return rotatedCanvasBounds(b, b.rotation, page.width / page.height);
}
export function unionBoxes(boxes: readonly CanvasBox[]): CanvasBox | null {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x)),
    y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}
export const selectionBounds = (scene: CanvasScene, ids: readonly string[], page: Size) =>
  unionBoxes(selectionRoots(scene, ids).map((e) => footprint(scene, e.id, page)));
export const intersects = (a: CanvasBox, b: CanvasBox) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const pageFrame: SceneBox = { x: 0, y: 0, width: 100, height: 100, rotation: 0 };
export const frameOf = (scene: CanvasScene, e: CanvasElement, page: Size): SceneBox =>
  e.parent_id ? worldBox(scene, e.parent_id, page) : pageFrame;
export const normalizeAngle = (angle: number) => {
  const a = ((((angle + 180) % 360) + 360) % 360) - 180;
  return Math.round(a * 10) / 10 || 0;
};

/** World (page %) delta → local (parent %) delta. */
export function localDelta(frame: SceneBox, dx: number, dy: number, page: Size): Point {
  const a = (-frame.rotation * Math.PI) / 180,
    px = (dx * page.width) / 100,
    py = (dy * page.height) / 100;
  const ux = px * Math.cos(a) - py * Math.sin(a),
    uy = px * Math.sin(a) + py * Math.cos(a);
  return {
    x: (ux / ((frame.width * page.width) / 100)) * 100,
    y: (uy / ((frame.height * page.height) / 100)) * 100,
  };
}
/** World box (page %, rotation) → box in the frame's local coordinates. */
export function localBox(frame: SceneBox, box: SceneBox, page: Size): SceneBox {
  const c = localDelta(
    frame,
    box.x + box.width / 2 - (frame.x + frame.width / 2),
    box.y + box.height / 2 - (frame.y + frame.height / 2),
    page,
  );
  const width = (box.width / frame.width) * 100,
    height = (box.height / frame.height) * 100;
  return {
    x: 50 + c.x - width / 2,
    y: 50 + c.y - height / 2,
    width,
    height,
    rotation: normalizeAngle(box.rotation - frame.rotation),
  };
}

/** Keep a start coordinate valid: 0 ≤ start and start + size ≤ 100 (strictly in floats). */
export function clampStart(start: number, size: number): number {
  let v = Math.max(0, Math.min(start, 100 - size));
  if (v + size > 100) v = Math.max(0, v - 1e-9);
  return v;
}
export function fitBox(b: CanvasBox): CanvasBox {
  const width = Math.min(100, Math.max(0.01, b.width)),
    height = Math.min(100, Math.max(0.01, b.height));
  return { x: clampStart(b.x, width), y: clampStart(b.y, height), width, height };
}
/** Clip edges to the unit square without moving the other edges. */
export function clipBox(b: CanvasBox): CanvasBox {
  const left = Math.max(0, b.x),
    top = Math.max(0, b.y),
    right = Math.min(100, b.x + b.width),
    bottom = Math.min(100, b.y + b.height);
  return fitBox({
    x: left,
    y: top,
    width: Math.max(0.01, right - left),
    height: Math.max(0.01, bottom - top),
  });
}

const regionOf = (scene: CanvasScene, e: CanvasElement): CanvasRegion | undefined =>
  !e.parent_id && e.region_id ? scene.regions?.find((r) => r.id === e.region_id) : undefined;

export function replace(
  scene: CanvasScene,
  changes: Map<string, Partial<CanvasElement>>,
): CanvasScene {
  if (!changes.size) return scene;
  return {
    ...scene,
    elements: scene.elements.map((e) => (changes.has(e.id) ? { ...e, ...changes.get(e.id) } : e)),
  };
}

/** Rigidly move selection roots by a world delta, clamped to parents and regions. */
export function translateElements(
  scene: CanvasScene,
  ids: readonly string[],
  dx: number,
  dy: number,
  page: Size,
): CanvasScene {
  const roots = selectionRoots(scene, ids);
  if (!roots.length || (!dx && !dy)) return scene;
  const aspect = page.width / page.height;
  let minX = -Infinity,
    maxX = Infinity,
    minY = -Infinity,
    maxY = Infinity;
  const frames = new Map(roots.map((e) => [e.id, frameOf(scene, e, page)]));
  for (const e of roots) {
    const f = frames.get(e.id)!;
    if (f.rotation) continue;
    const sx = f.width / 100,
      sy = f.height / 100;
    minX = Math.max(minX, -e.x * sx);
    maxX = Math.min(maxX, (100 - e.width - e.x) * sx);
    minY = Math.max(minY, -e.y * sy);
    maxY = Math.min(maxY, (100 - e.height - e.y) * sy);
    const r = regionOf(scene, e);
    if (r) {
      const fp = rotatedCanvasBounds(e, e.style.rotation ?? 0, aspect);
      minX = Math.max(minX, r.x - fp.x);
      maxX = Math.min(maxX, r.x + r.width - fp.x - fp.width);
      minY = Math.max(minY, r.y - fp.y);
      maxY = Math.min(maxY, r.y + r.height - fp.y - fp.height);
    }
  }
  if (minX <= maxX) dx = Math.min(maxX, Math.max(minX, dx));
  if (minY <= maxY) dy = Math.min(maxY, Math.max(minY, dy));
  const changes = new Map<string, Partial<CanvasElement>>();
  for (const e of roots) {
    const d = localDelta(frames.get(e.id)!, dx, dy, page);
    changes.set(e.id, { x: clampStart(e.x + d.x, e.width), y: clampStart(e.y + d.y, e.height) });
  }
  return replace(scene, changes);
}

/** Resize an unrotated local box from an edge or corner. */
export function resizeBox(
  box: CanvasBox,
  edge: Exclude<CanvasEdge, 'move'>,
  dx: number,
  dy: number,
  options: { keepRatio?: boolean; fromCenter?: boolean } = {},
): CanvasBox {
  const ax = edge.includes('w') ? -1 : edge.includes('e') ? 1 : 0,
    ay = edge.includes('n') ? -1 : edge.includes('s') ? 1 : 0,
    k = options.fromCenter ? 2 : 1;
  let width = Math.max(0.05, box.width + ax * dx * k),
    height = Math.max(0.05, box.height + ay * dy * k);
  if (options.keepRatio && box.width > 0 && box.height > 0) {
    const kx = width / box.width,
      ky = height / box.height,
      scale = ax && ay ? Math.max(kx, ky) : ax ? kx : ky;
    width = box.width * scale;
    height = box.height * scale;
  }
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  return {
    x: options.fromCenter || !ax ? cx - width / 2 : ax > 0 ? box.x : box.x + box.width - width,
    y: options.fromCenter || !ay ? cy - height / 2 : ay > 0 ? box.y : box.y + box.height - height,
    width,
    height,
  };
}

/** Resize one element by a world-space pointer delta. */
export function resizeElement(
  scene: CanvasScene,
  id: string,
  start: CanvasBox,
  edge: Exclude<CanvasEdge, 'move'>,
  dx: number,
  dy: number,
  page: Size,
  options: { keepRatio?: boolean; fromCenter?: boolean } = {},
): CanvasScene {
  const e = findElement(scene, id);
  if (!e) return scene;
  const frame = frameOf(scene, e, page),
    d = localDelta(frame, dx, dy, page),
    rotation = e.style.rotation ?? 0;
  const aspect = (frame.width * page.width) / (frame.height * page.height);
  let box = rotation
    ? resizeRotatedCanvasBox(start, edge, d.x, d.y, rotation, aspect)
    : resizeBox(start, edge, d.x, d.y, options);
  box = rotation ? fitBox(box) : clipBox(box);
  const r = regionOf(scene, e);
  if (r) {
    const fp = rotatedCanvasBounds(box, rotation, page.width / page.height);
    if (
      fp.x < r.x ||
      fp.y < r.y ||
      fp.x + fp.width > r.x + r.width ||
      fp.y + fp.height > r.y + r.height
    )
      return scene;
  }
  return replace(scene, new Map([[id, box]]));
}

/** Scale every selection root from one world bounding box to another. */
export function scaleElements(
  scene: CanvasScene,
  ids: readonly string[],
  from: CanvasBox,
  to: CanvasBox,
  page: Size,
): CanvasScene {
  if (from.width <= 0 || from.height <= 0) return scene;
  const sx = to.width / from.width,
    sy = to.height / from.height,
    changes = new Map<string, Partial<CanvasElement>>();
  for (const e of selectionRoots(scene, ids)) {
    const wb = worldBox(scene, e.id, page),
      a = (wb.rotation * Math.PI) / 180,
      c = Math.cos(a) ** 2,
      s = Math.sin(a) ** 2;
    const width = wb.width * (sx * c + sy * s),
      height = wb.height * (sy * c + sx * s);
    const cx = to.x + (wb.x + wb.width / 2 - from.x) * sx,
      cy = to.y + (wb.y + wb.height / 2 - from.y) * sy;
    const local = localBox(
      frameOf(scene, e, page),
      { x: cx - width / 2, y: cy - height / 2, width, height, rotation: wb.rotation },
      page,
    );
    changes.set(e.id, fitBox(local));
  }
  return replace(scene, changes);
}

/** Rotate one element to an absolute local angle. */
export function rotateElement(scene: CanvasScene, id: string, rotation: number): CanvasScene {
  const e = findElement(scene, id);
  if (!e) return scene;
  const style: CanvasElement['style'] = { ...e.style, rotation: normalizeAngle(rotation) };
  if (!style.rotation) delete style.rotation;
  return replace(scene, new Map([[id, { style }]]));
}

type Axis = 'x' | 'y';
type Size2 = 'width' | 'height';
const sizeOf = (axis: Axis): Size2 => (axis === 'x' ? 'width' : 'height');

/** Align footprints: to the selection bounds (2+ roots) or to the container (1 root). */
export function alignElements(
  scene: CanvasScene,
  ids: readonly string[],
  axis: Axis,
  mode: 'start' | 'center' | 'end',
  page: Size,
): CanvasScene {
  const roots = selectionRoots(scene, ids).filter((e) => !isLocked(scene, e.id));
  if (!roots.length) return scene;
  const size = sizeOf(axis);
  if (roots.length === 1 && roots[0].parent_id) {
    // A single child aligns inside its parent's own (possibly rotated) frame.
    const e = roots[0],
      value = mode === 'start' ? 0 : mode === 'end' ? 100 - e[size] : (100 - e[size]) / 2;
    return replace(scene, new Map([[e.id, { [axis]: clampStart(value, e[size]) }]]));
  }
  const target =
    roots.length > 1
      ? unionBoxes(roots.map((e) => footprint(scene, e.id, page)))!
      : (regionOf(scene, roots[0]) ?? { x: 0, y: 0, width: 100, height: 100 });
  let next = scene;
  for (const e of roots) {
    const fp = footprint(next, e.id, page);
    const delta =
      mode === 'start'
        ? target[axis] - fp[axis]
        : mode === 'end'
          ? target[axis] + target[size] - fp[axis] - fp[size]
          : target[axis] + target[size] / 2 - fp[axis] - fp[size] / 2;
    next = translateElements(
      next,
      [e.id],
      axis === 'x' ? delta : 0,
      axis === 'y' ? delta : 0,
      page,
    );
  }
  return next;
}

/** Equal gaps between 3+ root footprints along an axis. */
export function distributeElements(
  scene: CanvasScene,
  ids: readonly string[],
  axis: Axis,
  page: Size,
): CanvasScene {
  const roots = selectionRoots(scene, ids).filter((e) => !isLocked(scene, e.id));
  if (roots.length < 3) return scene;
  const size = sizeOf(axis);
  const items = roots
    .map((e) => ({ e, fp: footprint(scene, e.id, page) }))
    .sort((a, b) => a.fp[axis] - b.fp[axis]);
  const first = items[0].fp,
    last = items[items.length - 1].fp;
  const used = items.reduce((sum, i) => sum + i.fp[size], 0);
  const gap = (last[axis] + last[size] - first[axis] - used) / (items.length - 1);
  let position = first[axis],
    next = scene;
  for (const item of items) {
    const delta = position - item.fp[axis];
    next = translateElements(
      next,
      [item.e.id],
      axis === 'x' ? delta : 0,
      axis === 'y' ? delta : 0,
      page,
    );
    position += item.fp[size] + gap;
  }
  return next;
}

const siblingKey = (e: CanvasElement) => `${e.page_id ?? ''}\u0000${e.parent_id ?? ''}`;
function writeSiblings(
  elements: CanvasElement[],
  key: string,
  order: CanvasElement[],
): CanvasElement[] {
  const out = [...elements];
  let k = 0;
  for (let i = 0; i < out.length; i++) if (siblingKey(out[i]) === key) out[i] = order[k++];
  return out;
}

/** Paint order among siblings; untouched elements keep their array slots. */
export function arrangeElements(
  scene: CanvasScene,
  ids: readonly string[],
  mode: 'forward' | 'backward' | 'front' | 'back',
): CanvasScene {
  const chosen = new Set(selectionRoots(scene, ids).map((e) => e.id));
  if (!chosen.size) return scene;
  let elements = scene.elements;
  for (const key of new Set(scene.elements.filter((e) => chosen.has(e.id)).map(siblingKey))) {
    const siblings = elements.filter((e) => siblingKey(e) === key);
    let order: CanvasElement[];
    if (mode === 'front' || mode === 'back') {
      const picked = siblings.filter((e) => chosen.has(e.id)),
        rest = siblings.filter((e) => !chosen.has(e.id));
      order = mode === 'front' ? [...rest, ...picked] : [...picked, ...rest];
    } else {
      order = [...siblings];
      if (mode === 'forward') {
        for (let i = order.length - 2; i >= 0; i--)
          if (chosen.has(order[i].id) && !chosen.has(order[i + 1].id))
            [order[i], order[i + 1]] = [order[i + 1], order[i]];
      } else {
        for (let i = 1; i < order.length; i++)
          if (chosen.has(order[i].id) && !chosen.has(order[i - 1].id))
            [order[i], order[i - 1]] = [order[i - 1], order[i]];
      }
    }
    elements = writeSiblings(elements, key, order);
  }
  return elements === scene.elements ? scene : { ...scene, elements };
}

/** Move a layer next to a sibling: `above` paints it in front of the target. */
export function moveLayer(
  scene: CanvasScene,
  id: string,
  targetID: string,
  place: 'above' | 'below',
): CanvasScene {
  const e = findElement(scene, id),
    target = findElement(scene, targetID);
  if (!e || !target || id === targetID || siblingKey(e) !== siblingKey(target)) return scene;
  const key = siblingKey(e);
  const order = scene.elements.filter((n) => siblingKey(n) === key && n.id !== id);
  const at = order.findIndex((n) => n.id === targetID) + (place === 'above' ? 1 : 0);
  order.splice(at, 0, e);
  return { ...scene, elements: writeSiblings(scene.elements, key, order) };
}

export function patchElements(
  scene: CanvasScene,
  ids: readonly string[],
  patch: (e: CanvasElement) => CanvasElement,
): CanvasScene {
  const set = new Set(ids);
  return { ...scene, elements: scene.elements.map((e) => (set.has(e.id) ? patch(e) : e)) };
}
export function setFlag(
  scene: CanvasScene,
  ids: readonly string[],
  flag: 'locked' | 'hidden',
  value: boolean,
): CanvasScene {
  return patchElements(scene, ids, (e) => {
    const next = { ...e };
    if (value) next[flag] = true;
    else delete next[flag];
    return next;
  });
}
export function renameElement(scene: CanvasScene, id: string, name: string): CanvasScene {
  const clean = name.replace(/[\r\n\t]/g, ' ').trim();
  return patchElements(scene, [id], (e) => {
    const next = { ...e };
    if (clean) next.name = clean;
    else delete next.name;
    return next;
  });
}
/** Wrap same-level roots in a new group sized to their rotated footprints. */
export function groupElements(
  scene: CanvasScene,
  ids: readonly string[],
  page: Size,
): { scene: CanvasScene; id: string } {
  const selected = selectionRoots(scene, ids);
  if (selected.length < 2) throw new Error('至少选择两个元素才能组合');
  const first = selected[0];
  if (
    selected.some(
      (e) =>
        e.parent_id !== first.parent_id ||
        e.page_id !== first.page_id ||
        e.region_id !== first.region_id,
    )
  )
    throw new Error('只能组合同一页面、同一区域、同一层级的元素');
  const frame = frameOf(scene, first, page);
  const aspect = (page.width * frame.width) / (page.height * frame.height);
  const boxes = selected.map((e) => rotatedCanvasBounds(e, e.style.rotation ?? 0, aspect));
  const u = unionBoxes(boxes)!;
  const box = fitBox({
    x: Math.max(0, u.x),
    y: Math.max(0, u.y),
    width: Math.min(100, u.x + u.width) - Math.max(0, u.x),
    height: Math.min(100, u.y + u.height) - Math.max(0, u.y),
  });
  const group: CanvasElement = { id: newCanvasID(), type: 'group', ...box, style: {} };
  if (first.parent_id) group.parent_id = first.parent_id;
  if (first.page_id) group.page_id = first.page_id;
  if (first.region_id) group.region_id = first.region_id;
  const chosen = new Set(selected.map((e) => e.id));
  const elements = scene.elements
    .flatMap((e) => (e.id === first.id ? [group, e] : [e]))
    .map((e) =>
      chosen.has(e.id)
        ? {
            ...e,
            parent_id: group.id,
            ...fitBox({
              x: ((e.x - box.x) / box.width) * 100,
              y: ((e.y - box.y) / box.height) * 100,
              width: (e.width / box.width) * 100,
              height: (e.height / box.height) * 100,
            }),
          }
        : e,
    );
  return { scene: { ...scene, elements }, id: group.id };
}

/**
 * Lift group children into the group's parent with exact world geometry.
 * Group rotation folds into the children; group opacity multiplies theirs; a
 * filled or stroked group leaves its look behind as a shape.
 */
export function ungroupElements(
  scene: CanvasScene,
  ids: readonly string[],
  page: Size,
): { scene: CanvasScene; ids: string[] } {
  let next = scene;
  const lifted: string[] = [];
  for (const id of ids) {
    const g = findElement(next, id);
    if (!g || g.type !== 'group') continue;
    const frame = frameOf(next, g, page);
    const children = next.elements.filter((e) => e.parent_id === g.id);
    const moved = children.map((c) => {
      const local = localBox(frame, worldBox(next, c.id, page), page);
      const style = { ...c.style };
      if (local.rotation) style.rotation = local.rotation;
      else delete style.rotation;
      const opacity = (c.style.opacity ?? 1) * (g.style.opacity ?? 1);
      if (opacity < 1) style.opacity = Math.round(opacity * 1000) / 1000;
      else delete style.opacity;
      const n: CanvasElement = { ...c, ...fitBox(local), style };
      if (g.parent_id) n.parent_id = g.parent_id;
      else delete n.parent_id;
      return n;
    });
    const s = g.style;
    const look =
      s.background ||
      s.gradient ||
      (s.border_width && s.border_color) ||
      s.shadow ||
      s.backdrop_blur;
    const replacement: CanvasElement[] = look
      ? [{ ...g, id: newCanvasID(), type: 'shape', name: g.name ?? '组合背景' }]
      : [];
    const childIDs = new Set(children.map((c) => c.id));
    next = {
      ...next,
      elements: next.elements.flatMap((e) =>
        e.id === g.id ? [...replacement, ...moved] : childIDs.has(e.id) ? [] : [e],
      ),
    };
    lifted.push(...moved.map((e) => e.id));
  }
  return { scene: next, ids: lifted };
}

/** Copies stay in their parent, just in front of the originals, offset in page px. */
export function duplicateElements(
  scene: CanvasScene,
  ids: readonly string[],
  page: Size,
  offset: number,
): { scene: CanvasScene; ids: string[] } {
  const roots = selectionRoots(scene, ids);
  if (!roots.length) return { scene, ids: [] };
  const family = subtree(
    scene,
    roots.map((r) => r.id),
  );
  if (scene.elements.length + family.size > elementLimit)
    throw new Error(`画布最多 ${elementLimit} 个元素`);
  const map = new Map([...family].map((id) => [id, newCanvasID()]));
  const rootIDs = new Set(roots.map((r) => r.id));
  const copies = new Map<string, CanvasElement[]>();
  for (const e of scene.elements) {
    if (!family.has(e.id)) continue;
    const copy: CanvasElement = { ...structuredClone(e), id: map.get(e.id)! };
    if (e.parent_id && map.has(e.parent_id)) copy.parent_id = map.get(e.parent_id);
    if (rootIDs.has(e.id)) {
      const d = localDelta(
        frameOf(scene, e, page),
        (offset / page.width) * 100,
        (offset / page.height) * 100,
        page,
      );
      copy.x = clampStart(e.x + d.x, e.width);
      copy.y = clampStart(e.y + d.y, e.height);
    }
    // Insert each copied tree after its original root.
    let root = e;
    for (let i = 0; i < 10 && !rootIDs.has(root.id) && root.parent_id; i++)
      root = findElement(scene, root.parent_id) ?? root;
    copies.set(root.id, [...(copies.get(root.id) ?? []), copy]);
  }
  const last = new Map<string, string>();
  for (const r of roots) {
    const tree = subtree(scene, [r.id]);
    const ordered = scene.elements.filter((e) => tree.has(e.id));
    last.set(ordered[ordered.length - 1].id, r.id);
  }
  return {
    scene: {
      ...scene,
      elements: scene.elements.flatMap((e) =>
        last.has(e.id) ? [e, ...(copies.get(last.get(e.id)!) ?? [])] : [e],
      ),
    },
    ids: roots.map((r) => map.get(r.id)!),
  };
}

export function removeElements(scene: CanvasScene, ids: readonly string[]): CanvasScene {
  const remove = subtree(scene, [...ids]);
  return { ...scene, elements: scene.elements.filter((e) => !remove.has(e.id)) };
}

/**
 * Geometry-only subset of validateScene: boxes, parents, pages and regions.
 * Content problems (an image without its address yet) must not block moving.
 */
export function geometryProblem(scene: CanvasScene): string | null {
  const pages = new Map((scene.pages ?? []).map((p) => [p.id, p]));
  const byID = index(scene);
  for (const e of scene.elements) {
    if (
      ![e.x, e.y, e.width, e.height].every(Number.isFinite) ||
      e.x < 0 ||
      e.y < 0 ||
      e.width < 0.01 ||
      e.height < 0.01 ||
      e.x + e.width > 100 ||
      e.y + e.height > 100
    )
      return '元素超出了所在页面或组合的范围';
    if (pages.size ? !pages.has(e.page_id ?? '') : e.page_id) return '元素所在页面无效';
    let parent = e.parent_id,
      depth = 0;
    while (parent) {
      const p = byID.get(parent);
      if (!p || depth++ >= 8 || !['group', 'form'].includes(p.type)) return '组合层级无效';
      if (p.page_id !== e.page_id || p.region_id !== e.region_id) return '组合内元素必须在同一区域';
      parent = p.parent_id;
    }
    if (e.parent_id) continue;
    const page = pages.get(e.page_id ?? ''),
      aspect = (page?.width ?? 1920) / (page?.height ?? 1080);
    const fp = rotatedCanvasBounds(e, e.style?.rotation ?? 0, aspect);
    const regions = (scene.regions ?? []).filter((r) => r.page_id === (e.page_id ?? ''));
    if (e.region_id) {
      const r = regions.find((r) => r.id === e.region_id);
      if (
        !r ||
        fp.x < r.x - 1e-8 ||
        fp.y < r.y - 1e-8 ||
        fp.x + fp.width > r.x + r.width + 1e-8 ||
        fp.y + fp.height > r.y + r.height + 1e-8
      )
        return '元素不能越出所属区域';
    } else if (regions.some((r) => r.kind === 'personal' && intersects(fp, r)))
      return '未划分区域的元素不能进入个人区域';
  }
  return null;
}

/** First content problem a designer can fix in the inspector, if any. */
export function elementProblem(e: CanvasElement): string | null {
  if (e.type === 'image' && !isCanvasImage(e.url)) return e.url ? '图片数据无效' : '尚未选择图片';
  if (e.type === 'frame' && !e.html) return '请输入静态 HTML';
  if (
    (e.type === 'button' || e.type === 'form') &&
    !/^[A-Za-z0-9_-]{1,64}$/.test(e.action_id ?? '')
  )
    return '需要动作标识';
  if ((e.type === 'select' || e.type === 'radio') && !e.options?.length) return '需要至少一个选项';
  if (e.type === 'icon' && !/^[A-Za-z0-9_-]{1,64}$/.test(e.icon ?? '')) return '需要图标';
  return null;
}

// ---- placement, clipboard and insertion ----

/** Fit a root box onto the page and into the region under its center. */
export function placeRoot(
  scene: CanvasScene,
  pageID: string,
  box: CanvasBox,
  rotation: number,
  page: Size,
): { box: CanvasBox; region_id?: string } {
  let b = fitBox(box);
  const regions = (scene.regions ?? []).filter((r) => r.page_id === pageID);
  if (!regions.length) return { box: b };
  const aspect = page.width / page.height;
  let fp = rotatedCanvasBounds(b, rotation, aspect);
  const cx = fp.x + fp.width / 2,
    cy = fp.y + fp.height / 2;
  const region =
    regions.find((r) => cx >= r.x && cx <= r.x + r.width && cy >= r.y && cy <= r.y + r.height) ??
    regions.find((r) => r.kind === 'public') ??
    regions[0];
  const k = Math.min(1, region.width / fp.width, region.height / fp.height) * 0.999999;
  if (k < 0.999999) {
    b = {
      x: b.x + (b.width * (1 - k)) / 2,
      y: b.y + (b.height * (1 - k)) / 2,
      width: b.width * k,
      height: b.height * k,
    };
    fp = rotatedCanvasBounds(b, rotation, aspect);
  }
  b = fitBox({
    ...b,
    x: b.x + Math.max(region.x, Math.min(region.x + region.width - fp.width, fp.x)) - fp.x,
    y: b.y + Math.max(region.y, Math.min(region.y + region.height - fp.height, fp.y)) - fp.y,
  });
  // Remove float drift so the footprint sits exactly on the region edges.
  fp = rotatedCanvasBounds(b, rotation, aspect);
  if (fp.x < region.x) b.x += region.x - fp.x;
  else if (fp.x + fp.width > region.x + region.width)
    b.x -= fp.x + fp.width - region.x - region.width;
  if (fp.y < region.y) b.y += region.y - fp.y;
  else if (fp.y + fp.height > region.y + region.height)
    b.y -= fp.y + fp.height - region.y - region.height;
  return { box: fitBox(b), region_id: region.id };
}

/** Put a root (and its subtree) into a region, moving it inside; undefined unassigns. */
export function assignRegion(
  scene: CanvasScene,
  id: string,
  regionID: string | undefined,
  page: Size,
): CanvasScene {
  const e = findElement(scene, id);
  if (!e || e.parent_id) return scene;
  const family = subtree(scene, [id]);
  let box: CanvasBox = e;
  const region = regionID ? scene.regions?.find((r) => r.id === regionID) : undefined;
  if (region) {
    const others = { ...scene, regions: [region] };
    box = placeRoot(others, region.page_id, e, e.style.rotation ?? 0, page).box;
  }
  return {
    ...scene,
    elements: scene.elements.map((n) => {
      if (!family.has(n.id)) return n;
      const next = n.id === id ? { ...n, ...box } : { ...n };
      if (region) next.region_id = region.id;
      else delete next.region_id;
      return next;
    }),
  };
}

export type CanvasClipboard = {
  marker: 'desktop-canvas';
  version: 1;
  page: Size;
  elements: CanvasElement[];
};
export const clipboardMime = 'application/x-desktop-canvas';

/** Copy roots in world coordinates; descendants stay relative to their copied parents. */
export function copyElements(
  scene: CanvasScene,
  ids: readonly string[],
  page: Size,
): CanvasClipboard | null {
  const roots = selectionRoots(scene, ids);
  if (!roots.length) return null;
  const keep = subtree(
      scene,
      roots.map((r) => r.id),
    ),
    rootIDs = new Set(roots.map((r) => r.id));
  const elements = scene.elements
    .filter((e) => keep.has(e.id))
    .map((e) => {
      const copy: CanvasElement = structuredClone(e);
      if (rootIDs.has(e.id)) {
        const wb = worldBox(scene, e.id, page);
        Object.assign(copy, { x: wb.x, y: wb.y, width: wb.width, height: wb.height });
        copy.style = { ...copy.style, rotation: normalizeAngle(wb.rotation) };
        if (!copy.style.rotation) delete copy.style.rotation;
        delete copy.parent_id;
      }
      return copy;
    });
  return {
    marker: 'desktop-canvas',
    version: 1,
    page: { width: page.width, height: page.height },
    elements,
  };
}
export function readClipboard(text: string): CanvasClipboard | null {
  try {
    if (text.length > 270000) return null;
    const value = JSON.parse(text) as CanvasClipboard;
    if (!(
      value?.marker === 'desktop-canvas' &&
      value.version === 1 &&
      Array.isArray(value.elements) &&
      value.elements.length > 0 &&
      value.elements.length <= elementLimit &&
      Number.isFinite(value.page?.width) &&
      value.page.width > 0 &&
      value.page.width <= 16384 &&
      Number.isFinite(value.page?.height) &&
      value.page.height > 0 &&
      value.page.height <= 16384
    ))
      return null;
    // Clipboard text is untrusted. Never hand an unsupported node or URL to
    // the inspector. Source page and region IDs are remapped during paste.
    validateScene({
      version: 1,
      elements: value.elements.map(({ page_id, region_id, ...node }) => node),
    });
    return value;
  } catch {
    return null;
  }
}

/** Paste copied elements onto the active page; `offset` is in page pixels. */
export function pasteElements(
  scene: CanvasScene,
  clip: CanvasClipboard,
  offset: number,
): { scene: CanvasScene; ids: string[] } {
  if (scene.elements.length + clip.elements.length > elementLimit)
    throw new Error(`画布最多 ${elementLimit} 个元素`);
  const page = activePage(scene),
    pageID = page.paged ? page.id : '';
  const ids = new Map(clip.elements.map((e) => [e.id, newCanvasID()]));
  const roots = new Set(
    clip.elements.filter((e) => !e.parent_id || !ids.has(e.parent_id)).map((e) => e.id),
  );
  const regionOfRoot = new Map<string, string | undefined>(),
    pastedRoots: string[] = [];
  const pasted = clip.elements.map((source) => {
    const e: CanvasElement = structuredClone(source);
    e.id = ids.get(source.id)!;
    delete e.page_id;
    delete e.region_id;
    if (pageID) e.page_id = pageID;
    if (roots.has(source.id)) {
      delete e.parent_id;
      const sx = clip.page.width / page.width,
        sy = clip.page.height / page.height;
      const placed = placeRoot(
        scene,
        pageID,
        {
          x: source.x * sx + (offset / page.width) * 100,
          y: source.y * sy + (offset / page.height) * 100,
          width: source.width * sx,
          height: source.height * sy,
        },
        source.style?.rotation ?? 0,
        page,
      );
      Object.assign(e, placed.box);
      regionOfRoot.set(e.id, placed.region_id);
      pastedRoots.push(e.id);
    } else e.parent_id = ids.get(source.parent_id!);
    return e;
  });
  // Descendants share their root's region (validator requirement).
  const byID = new Map(pasted.map((e) => [e.id, e]));
  for (const e of pasted) {
    let root = e;
    for (let i = 0; i < 10 && root.parent_id; i++) root = byID.get(root.parent_id) ?? root;
    const region = regionOfRoot.get(root.id);
    if (region) e.region_id = region;
  }
  return { scene: { ...scene, elements: [...scene.elements, ...pasted] }, ids: pastedRoots };
}

/** Insert an already-built element centered at a page-% point. */
export function insertElement(
  scene: CanvasScene,
  element: CanvasElement,
  center: Point,
): CanvasScene {
  if (scene.elements.length >= elementLimit) throw new Error(`画布最多 ${elementLimit} 个元素`);
  const page = activePage(scene),
    pageID = page.paged ? page.id : '';
  const placed = placeRoot(
    scene,
    pageID,
    {
      x: center.x - element.width / 2,
      y: center.y - element.height / 2,
      width: element.width,
      height: element.height,
    },
    element.style.rotation ?? 0,
    page,
  );
  const e: CanvasElement = { ...element, ...placed.box };
  delete e.parent_id;
  delete e.page_id;
  delete e.region_id;
  if (pageID) e.page_id = pageID;
  if (placed.region_id) e.region_id = placed.region_id;
  return { ...scene, elements: [...scene.elements, e] };
}

// ---- selection ----

/** Element to select for a click on `hitID` (deepest hit). */
export function pickTarget(
  scene: CanvasScene,
  hitID: string,
  selected: readonly string[],
  deep: boolean,
): string {
  const chain = ancestry(scene, hitID);
  if (deep || chain.length < 2) return hitID;
  const contexts = new Set(
    selected.map((id) => findElement(scene, id)?.parent_id).filter((v): v is string => !!v),
  );
  for (const e of chain) if (e.parent_id && contexts.has(e.parent_id)) return e.id;
  return chain[chain.length - 1].id;
}
/** Double click: step one level into a selected container. */
export function enterTarget(
  scene: CanvasScene,
  hitID: string,
  selected: readonly string[],
): string | null {
  const chain = ancestry(scene, hitID);
  for (let i = 1; i < chain.length; i++) if (selected.includes(chain[i].id)) return chain[i - 1].id;
  return null;
}
export function marqueeHits(
  scene: CanvasScene,
  pageID: string,
  rect: CanvasBox,
  page: Size,
): string[] {
  return pageElements(scene, pageID)
    .filter(
      (e) => !e.parent_id && !e.locked && !e.hidden && touches(footprint(scene, e.id, page), rect),
    )
    .map((e) => e.id);
}
/** Marquee hit: overlaps the rectangle but is not a backdrop that encloses all of it. */
function touches(box: CanvasBox, rect: CanvasBox) {
  const encloses =
    box.x <= rect.x &&
    box.y <= rect.y &&
    box.x + box.width >= rect.x + rect.width &&
    box.y + box.height >= rect.y + rect.height;
  return intersects(box, rect) && !encloses;
}
export const selectableRoots = (scene: CanvasScene, pageID: string) =>
  pageElements(scene, pageID)
    .filter((e) => !e.parent_id && !e.locked && !e.hidden)
    .map((e) => e.id);

// ---- pages and regions ----

export function ensurePages(scene: CanvasScene): CanvasScene {
  if (scene.pages?.length) return scene;
  const id = newCanvasID();
  return {
    ...scene,
    pages: [{ id, name: '页面 1', width: 1920, height: 1080 }],
    active_page_id: id,
    elements: scene.elements.map((e) => ({ ...e, page_id: id })),
    regions: scene.regions?.length ? scene.regions : undefined,
  };
}
export function updatePage(
  scene: CanvasScene,
  pageID: string,
  patch: Partial<{ name: string; width: number; height: number; background: string | null }>,
): CanvasScene {
  const paged = ensurePages(scene),
    id = pageID || paged.active_page_id!;
  const { background, ...rest } = patch;
  return {
    ...paged,
    pages: paged.pages!.map((p) => {
      if (p.id !== id) return p;
      const next = { ...p, ...rest };
      if (background) next.background = background;
      else if (background !== undefined) delete next.background;
      return next;
    }),
  };
}
export function addPage(scene: CanvasScene, size?: Size): CanvasScene {
  const paged = ensurePages(scene),
    current = activePage(paged);
  if (paged.pages!.length >= 32) throw new Error('最多 32 个页面');
  const names = new Set(paged.pages!.map((p) => p.name));
  let n = paged.pages!.length + 1;
  while (names.has(`页面 ${n}`)) n++;
  const page = {
    id: newCanvasID(),
    name: `页面 ${n}`,
    width: size?.width ?? current.width,
    height: size?.height ?? current.height,
  };
  return { ...paged, pages: [...paged.pages!, page], active_page_id: page.id };
}
export function duplicatePage(scene: CanvasScene, pageID: string): CanvasScene {
  const paged = ensurePages(scene),
    id = pageID || paged.active_page_id!;
  const source = paged.pages!.find((p) => p.id === id);
  if (!source) return scene;
  const elements = pageElements(paged, id),
    regions = (paged.regions ?? []).filter((r) => r.page_id === id);
  if (paged.pages!.length >= 32) throw new Error('最多 32 个页面');
  if (paged.elements.length + elements.length > elementLimit)
    throw new Error(`画布最多 ${elementLimit} 个元素`);
  if ((paged.regions?.length ?? 0) + regions.length > 64) throw new Error('最多 64 个区域');
  const page = { ...source, id: newCanvasID(), name: `${source.name} 副本`.slice(0, 40) };
  const map = new Map(
    [...elements.map((e) => e.id), ...regions.map((r) => r.id)].map((v) => [v, newCanvasID()]),
  );
  const at = paged.pages!.findIndex((p) => p.id === id) + 1;
  return {
    ...paged,
    pages: [...paged.pages!.slice(0, at), page, ...paged.pages!.slice(at)],
    active_page_id: page.id,
    regions: [
      ...(paged.regions ?? []),
      ...regions.map((r) => ({ ...r, id: map.get(r.id)!, page_id: page.id })),
    ],
    elements: [
      ...paged.elements,
      ...elements.map((e) => {
        const copy: CanvasElement = { ...structuredClone(e), id: map.get(e.id)!, page_id: page.id };
        if (e.parent_id) copy.parent_id = map.get(e.parent_id);
        if (e.region_id) copy.region_id = map.get(e.region_id);
        return copy;
      }),
    ],
  };
}
export function deletePage(scene: CanvasScene, pageID: string): CanvasScene {
  if ((scene.pages?.length ?? 0) < 2) return scene;
  const pages = scene.pages!.filter((p) => p.id !== pageID);
  const regions = scene.regions?.filter((r) => r.page_id !== pageID);
  return {
    ...scene,
    pages,
    active_page_id:
      scene.active_page_id === pageID ? pages[0].id : (scene.active_page_id ?? pages[0].id),
    elements: scene.elements.filter((e) => e.page_id !== pageID),
    regions: regions?.length ? regions : undefined,
  };
}
export function movePage(scene: CanvasScene, pageID: string, direction: -1 | 1): CanvasScene {
  const pages = [...(scene.pages ?? [])],
    i = pages.findIndex((p) => p.id === pageID),
    j = i + direction;
  if (i < 0 || j < 0 || j >= pages.length) return scene;
  [pages[i], pages[j]] = [pages[j], pages[i]];
  return { ...scene, pages };
}
/** Split the active page into a public (locked) half and a personal half. */
export function splitPageRegions(scene: CanvasScene): CanvasScene {
  const paged = ensurePages(scene),
    pageID = paged.active_page_id!;
  if (paged.regions?.some((r) => r.page_id === pageID)) return scene;
  if ((paged.regions?.length ?? 0) + 2 > 64) throw new Error('最多 64 个区域');
  const publicID = newCanvasID();
  return {
    ...paged,
    regions: [
      ...(paged.regions ?? []),
      {
        id: publicID,
        page_id: pageID,
        kind: 'public',
        locked: true,
        x: 0,
        y: 0,
        width: 50,
        height: 100,
      },
      {
        id: newCanvasID(),
        page_id: pageID,
        kind: 'personal',
        locked: false,
        x: 50,
        y: 0,
        width: 50,
        height: 100,
      },
    ],
    elements: paged.elements.map((e) =>
      e.page_id === pageID
        ? {
            ...e,
            region_id: publicID,
            ...(!e.parent_id ? { x: e.x / 2, width: e.width / 2 } : {}),
          }
        : e,
    ),
  };
}
export function removePageRegions(scene: CanvasScene, pageID: string): CanvasScene {
  const regions = scene.regions?.filter((r) => r.page_id !== pageID);
  return {
    ...scene,
    regions: regions?.length ? regions : undefined,
    elements: scene.elements.map((e) => {
      if (e.page_id !== pageID || !e.region_id) return e;
      const next = { ...e };
      delete next.region_id;
      return next;
    }),
  };
}
