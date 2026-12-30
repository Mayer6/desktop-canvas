import type { WallpaperElement } from '../wallpaperModel';
export type CanvasBox = Pick<WallpaperElement, 'x' | 'y' | 'width' | 'height'>;
export type CanvasEdge = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
export function transformCanvasBox(
  box: CanvasBox,
  edge: CanvasEdge,
  dx: number,
  dy: number,
  snap: boolean,
): CanvasBox {
  if (![box.x, box.y, box.width, box.height, dx, dy].every(Number.isFinite)) return box;
  const round = (n: number) => (snap ? Math.round(n) : Math.round(n * 100) / 100);
  let { x, y, width, height } = box;
  if (edge === 'move') {
    x = clamp(round(x + dx), 0, 100 - width);
    y = clamp(round(y + dy), 0, 100 - height);
  } else {
    const right = x + width,
      bottom = y + height;
    if (edge.includes('w')) {
      x = clamp(round(x + dx), 0, right - 1);
      width = right - x;
    }
    if (edge.includes('n')) {
      y = clamp(round(y + dy), 0, bottom - 1);
      height = bottom - y;
    }
    if (edge.includes('e')) width = clamp(round(width + dx), 1, 100 - x);
    if (edge.includes('s')) height = clamp(round(height + dy), 1, 100 - y);
  }
  return { x, y, width: Math.round(width * 100) / 100, height: Math.round(height * 100) / 100 };
}
export function canvasAligned(
  box: CanvasBox,
  axis: 'x' | 'y',
  alignment: 'start' | 'center' | 'end',
): CanvasBox {
  const size = axis === 'x' ? box.width : box.height;
  return {
    ...box,
    [axis]: alignment === 'start' ? 0 : alignment === 'center' ? (100 - size) / 2 : 100 - size,
  };
}
export function reorderedCanvas<T extends { id: string }>(
  elements: T[],
  id: string,
  direction: -1 | 1,
): T[] {
  const index = elements.findIndex((v) => v.id === id),
    next = index + direction;
  if (index < 0 || next < 0 || next >= elements.length) return elements;
  const copy = [...elements];
  [copy[index], copy[next]] = [copy[next], copy[index]];
  return copy;
}

export type SceneBox = CanvasBox & { rotation: number };
// All rotations operate in physical page coordinates; percentage axes have
// different lengths on a non-square page.
export function sceneWorldBox(
  nodes: readonly (CanvasBox & { id: string; parent_id?: string; style: { rotation?: number } })[],
  id: string,
  pageWidth: number,
  pageHeight: number,
  depth = 0,
): SceneBox {
  const node = nodes.find((n) => n.id === id);
  if (!node || depth > 8) return { x: 0, y: 0, width: 0, height: 0, rotation: 0 };
  if (!node.parent_id) return { ...node, rotation: node.style.rotation ?? 0 };
  const parent = sceneWorldBox(nodes, node.parent_id, pageWidth, pageHeight, depth + 1);
  const width = (node.width * parent.width) / 100,
    height = (node.height * parent.height) / 100;
  const dx = ((((node.x + node.width / 2 - 50) * parent.width) / 100) * pageWidth) / 100;
  const dy = ((((node.y + node.height / 2 - 50) * parent.height) / 100) * pageHeight) / 100;
  const a = (parent.rotation * Math.PI) / 180;
  return {
    x:
      parent.x +
      parent.width / 2 +
      ((dx * Math.cos(a) - dy * Math.sin(a)) / pageWidth) * 100 -
      width / 2,
    y:
      parent.y +
      parent.height / 2 +
      ((dx * Math.sin(a) + dy * Math.cos(a)) / pageHeight) * 100 -
      height / 2,
    width,
    height,
    rotation: parent.rotation + (node.style.rotation ?? 0),
  };
}
export function rotatedCanvasBounds(box: CanvasBox, rotation: number, aspect = 16 / 9): CanvasBox {
  const a = (rotation * Math.PI) / 180,
    c = Math.abs(Math.cos(a)),
    s = Math.abs(Math.sin(a));
  const width = box.width * c + (box.height / aspect) * s;
  const height = box.height * c + box.width * aspect * s;
  return {
    x: box.x + (box.width - width) / 2,
    y: box.y + (box.height - height) / 2,
    width,
    height,
  };
}
export function resizeRotatedCanvasBox(
  box: CanvasBox,
  edge: CanvasEdge,
  dx: number,
  dy: number,
  rotation: number,
  aspect: number,
): CanvasBox {
  if (!rotation || edge === 'move') return transformCanvasBox(box, edge, dx, dy, false);
  const a = (rotation * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  const localX = dx * c + (dy / aspect) * s,
    localY = -dx * aspect * s + dy * c;
  const width = Math.max(
    1,
    box.width + (edge.includes('e') ? localX : edge.includes('w') ? -localX : 0),
  );
  const height = Math.max(
    1,
    box.height + (edge.includes('s') ? localY : edge.includes('n') ? -localY : 0),
  );
  const cx = ((width - box.width) / 2) * (edge.includes('w') ? -1 : 1);
  const cy = ((height - box.height) / 2) * (edge.includes('n') ? -1 : 1);
  return {
    x: box.x + box.width / 2 + cx * c - (cy / aspect) * s - width / 2,
    y: box.y + box.height / 2 + cx * aspect * s + cy * c - height / 2,
    width,
    height,
  };
}
export function snapCanvasBox(
  box: CanvasBox,
  peers: readonly CanvasBox[],
  edge: CanvasEdge,
  toleranceX: number,
  toleranceY: number,
) {
  const next = { ...box },
    guides: { axis: 'x' | 'y'; value: number }[] = [];
  for (const axis of ['x', 'y'] as const) {
    const size = axis === 'x' ? 'width' : 'height',
      tolerance = axis === 'x' ? toleranceX : toleranceY;
    const anchors = [
      0,
      50,
      100,
      ...peers.flatMap((p) => [p[axis], p[axis] + p[size] / 2, p[axis] + p[size]]),
    ];
    const moving =
      edge === 'move'
        ? [box[axis], box[axis] + box[size] / 2, box[axis] + box[size]]
        : edge.includes(axis === 'x' ? 'w' : 'n')
          ? [box[axis]]
          : edge.includes(axis === 'x' ? 'e' : 's')
            ? [box[axis] + box[size]]
            : [];
    let best: { delta: number; target: number } | undefined;
    for (const point of moving)
      for (const target of anchors) {
        const delta = target - point;
        if (Math.abs(delta) <= tolerance && (!best || Math.abs(delta) < Math.abs(best.delta)))
          best = { delta, target };
      }
    if (!best) continue;
    if (edge === 'move') next[axis] += best.delta;
    else if (edge.includes(axis === 'x' ? 'w' : 'n')) {
      next[axis] += best.delta;
      next[size] -= best.delta;
    } else next[size] += best.delta;
    if (next[axis] < 0 || next[size] < 1 || next[axis] + next[size] > 100) {
      next[axis] = box[axis];
      next[size] = box[size];
      continue;
    }
    guides.push({ axis, value: best.target });
  }
  return { box: next, guides };
}
