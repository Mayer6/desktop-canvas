import { rotatedCanvasBounds, sceneWorldBox } from './editorGeometry';
import {
  validateCanvasDraft,
  type WallpaperCanvas,
  type WallpaperElement,
} from '../wallpaperModel';
import type { CanvasElement, CanvasScene, CanvasRegion } from './scene';
import { validateRichText } from './richText';
import { validWidgetData } from './widgets/validate';
import { isCanvasImage } from './image';
import { gameSlot } from './gameSlot';
export const componentTypes = [
  'text',
  'image',
  'frame',
  'web_game',
  'icon',
  'shape',
  'time',
  'metric',
  'progress',
  'list',
  'table',
  'chart',
  'button',
  'input',
  'select',
  'checkbox',
  'radio',
  'form',
  'group',
  'todo',
  'calendar',
  'holiday',
  'memo',
  'focus',
  'ai_progress',
  'class_schedule',
  'transcript',
  'desktop_icons',
  'system_monitor',
  'backdrop',
  'companion',
  'hud_overlay',
  'mode_switch',
] as const;
export const componentLabels: Record<CanvasElement['type'], string> = {
  text: '文字',
  image: '图片',
  frame: '静态 HTML',
  web_game: '网页游戏',
  icon: '图标',
  shape: '形状',
  time: '时间',
  metric: '指标',
  progress: '进度',
  list: '列表',
  table: '表格',
  chart: '图表',
  button: '按钮',
  input: '输入',
  select: '选择',
  checkbox: '复选',
  radio: '单选',
  form: '表单',
  group: '组合',
  todo: '待办',
  calendar: '日历',
  holiday: '节假日',
  memo: '便签',
  focus: '专注',
  ai_progress: 'AI 进度',
  class_schedule: '课表',
  transcript: '转写',
  desktop_icons: '桌面图标',
  system_monitor: '系统仪表',
  backdrop: '动态背景',
  companion: '陪伴角色',
  hud_overlay: '头盔视野框',
  mode_switch: '模式切换',
};
const id = /^[A-Za-z0-9_-]{1,64}$/;
const validID = (v: unknown): v is string =>
  typeof v === 'string' && id.test(v) && !['__proto__', 'constructor', 'prototype'].includes(v);
const path =
  /^(device\.(hostname|name|group_name)|api\.[A-Za-z][A-Za-z0-9_-]{0,63}\.[A-Za-z][A-Za-z0-9_-]{0,63})$/;
const color = /^#[a-f0-9]{6}([a-f0-9]{2})?$/i;
const fail = (): never => {
  throw new Error('场景内容、页面或区域无效');
};
const number = (v: unknown, low: number, high: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= low && v <= high;
const text = (v: unknown, n: number): v is string =>
  typeof v === 'string' &&
  new TextEncoder().encode(v).length <= n &&
  !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
function keys(o: object, allowed: string[]) {
  if (
    !o ||
    typeof o !== 'object' ||
    Array.isArray(o) ||
    Object.keys(o).some((k) => !allowed.includes(k))
  )
    fail();
}
function box(b: { x: number; y: number; width: number; height: number }) {
  if (
    !number(b.x, 0, 100) ||
    !number(b.y, 0, 100) ||
    !number(b.width, 0.01, 100) ||
    !number(b.height, 0.01, 100) ||
    b.x + b.width > 100 ||
    b.y + b.height > 100
  )
    fail();
}
const overlap = (a: CanvasRegion, b: CanvasRegion) =>
  a.page_id === b.page_id &&
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;
export const fontFamilies = [
  'sans',
  'yahei',
  'hei',
  'song',
  'kai',
  'fangsong',
  'dengxian',
  'serif',
  'mono',
] as const;
function validateDesignStyle(s: CanvasElement['style']) {
  if (s.font_family !== undefined && !fontFamilies.includes(s.font_family)) fail();
  if (s.italic !== undefined && typeof s.italic !== 'boolean') fail();
  if (s.line_height !== undefined && !number(s.line_height, 0.5, 4)) fail();
  if (s.letter_spacing !== undefined && !number(s.letter_spacing, -20, 100)) fail();
  if (s.border_style !== undefined && !['solid', 'dashed', 'dotted'].includes(s.border_style))
    fail();
  if (s.backdrop_blur !== undefined && !number(s.backdrop_blur, 0, 100)) fail();
  if (s.shadow !== undefined) {
    if (!s.shadow || typeof s.shadow !== 'object') fail();
    keys(s.shadow, ['x', 'y', 'blur', 'color']);
    if (
      !number(s.shadow.x, -200, 200) ||
      !number(s.shadow.y, -200, 200) ||
      !number(s.shadow.blur, 0, 300) ||
      typeof s.shadow.color !== 'string' ||
      !color.test(s.shadow.color)
    )
      fail();
  }
  if (s.gradient !== undefined) {
    if (!s.gradient || typeof s.gradient !== 'object') fail();
    keys(s.gradient, ['from', 'to', 'angle']);
    if (
      typeof s.gradient.from !== 'string' ||
      !color.test(s.gradient.from) ||
      typeof s.gradient.to !== 'string' ||
      !color.test(s.gradient.to) ||
      !number(s.gradient.angle, 0, 360)
    )
      fail();
  }
}
const scalar = (value: unknown) =>
  typeof value === 'boolean' ||
  (typeof value === 'number' && Number.isFinite(value)) ||
  text(value, 4096);

// The inspector accepts partial JSON while typing, but only well-formed
// values may enter the scene consumed by the renderer.
export function validateElementData(
  e: Pick<CanvasElement, 'type' | 'data' | 'columns' | 'options'>,
) {
  if (e.type === 'web_game') {
    if (!gameSlot(e.data) || e.options !== undefined || e.columns !== undefined) fail();
    return;
  }
  if (e.options !== undefined && !Array.isArray(e.options)) fail();
  if (e.columns !== undefined && !Array.isArray(e.columns)) fail();
  if (
    (e.options?.length ?? 0) > 64 ||
    (e.options?.length && !['select', 'radio'].includes(e.type)) ||
    (['select', 'radio'].includes(e.type) && !e.options?.length)
  )
    fail();
  const options = new Set<string>();
  for (const o of e.options ?? []) {
    keys(o, ['label', 'value']);
    if (!o.value || !text(o.value, 128) || !text(o.label, 256) || options.has(o.value)) fail();
    options.add(o.value);
  }
  if ((e.columns?.length ?? 0) > 16 || (e.columns?.length && e.type !== 'table')) fail();
  const fields = new Set<string>();
  for (const c of e.columns ?? []) {
    keys(c, ['field', 'label']);
    if (!validID(c.field) || !text(c.label, 256) || fields.has(c.field)) fail();
    fields.add(c.field);
  }
  if (e.data !== undefined) {
    if (new TextEncoder().encode(JSON.stringify(e.data)).length > 16384) fail();
    if (['memo', 'holiday', 'transcript', 'input', 'select', 'radio'].includes(e.type)) {
      if (!text(e.data, 4096)) fail();
    } else if (['focus', 'ai_progress', 'progress'].includes(e.type)) {
      if (!number(e.data, 0, 100)) fail();
    } else if (['todo', 'calendar', 'class_schedule'].includes(e.type)) {
      if (!Array.isArray(e.data) || e.data.length > 100 || e.data.some((v) => !text(v, 1024)))
        fail();
    } else if (e.type === 'checkbox') {
      if (typeof e.data !== 'boolean') fail();
    } else if (
      [
        'desktop_icons',
        'system_monitor',
        'backdrop',
        'companion',
        'hud_overlay',
        'mode_switch',
      ].includes(e.type)
    ) {
      if (!validWidgetData(e.type, e.data)) fail();
    } else if (e.type === 'metric') {
      if (!scalar(e.data)) fail();
    } else if (e.type === 'list') {
      if (!Array.isArray(e.data) || e.data.length > 100 || e.data.some((v) => !scalar(v))) fail();
    } else if (e.type === 'table' || e.type === 'chart') {
      if (!Array.isArray(e.data) || e.data.length > 100) return fail();
      for (const row of e.data) {
        if (!row || typeof row !== 'object' || Array.isArray(row)) fail();
        if (e.type === 'chart') {
          keys(row, ['label', 'value']);
          if (!text(row.label, 256) || !number(row.value, 0, Number.MAX_VALUE)) fail();
        } else {
          if (Object.keys(row).length > 16) fail();
          for (const [name, value] of Object.entries(row))
            if (!validID(name) || !scalar(value)) fail();
        }
      }
    } else fail();
  }
}

export function validateScene(scene: CanvasScene): CanvasScene {
  keys(scene, ['version', 'elements', 'pages', 'regions', 'active_page_id']);
  if (
    scene.version !== 1 ||
    !Array.isArray(scene.elements) ||
    scene.elements.length > 200 ||
    new TextEncoder().encode(JSON.stringify(scene)).length > 256 * 1024
  )
    fail();
  if (
    scene.pages === null ||
    scene.regions === null ||
    (scene.active_page_id !== undefined && !validID(scene.active_page_id))
  )
    fail();
  const pages = scene.pages ?? [],
    regions = scene.regions ?? [];
  if (!Array.isArray(pages) || !Array.isArray(regions) || pages.length > 32 || regions.length > 64)
    fail();
  const pageIDs = new Set<string>(),
    regionIDs = new Set<string>();
  for (const p of pages) {
    keys(p, ['id', 'name', 'width', 'height', 'background']);
    if (
      !validID(p.id) ||
      pageIDs.has(p.id) ||
      !text(p.name, 120) ||
      !p.name ||
      (p.background !== undefined &&
        (typeof p.background !== 'string' || !color.test(p.background))) ||
      !number(p.width, 320, 16384) ||
      !Number.isInteger(p.width) ||
      !number(p.height, 200, 16384) ||
      !Number.isInteger(p.height)
    )
      fail();
    pageIDs.add(p.id);
  }
  if (pages.length ? !pageIDs.has(scene.active_page_id ?? '') : Boolean(scene.active_page_id))
    fail();
  for (const r of regions) {
    keys(r, ['id', 'page_id', 'kind', 'locked', 'x', 'y', 'width', 'height']);
    box(r);
    if (
      !validID(r.id) ||
      regionIDs.has(r.id) ||
      !pageIDs.has(r.page_id) ||
      !['public', 'personal'].includes(r.kind) ||
      r.locked !== (r.kind === 'public')
    )
      fail();
    regionIDs.add(r.id);
  }
  for (let i = 0; i < regions.length; i++)
    for (let j = i + 1; j < regions.length; j++) if (overlap(regions[i], regions[j])) fail();
  const nodes = new Map<string, CanvasElement>();
  for (const e of scene.elements) {
    keys(e, [
      'id',
      'type',
      'parent_id',
      'page_id',
      'region_id',
      'x',
      'y',
      'width',
      'height',
      'text',
      'rich_text',
      'html',
      'url',
      'icon',
      'style',
      'bindings',
      'action_id',
      'options',
      'required',
      'max_length',
      'columns',
      'data',
      'name',
      'locked',
      'hidden',
    ]);
    if (!validID(e.id) || nodes.has(e.id) || !componentTypes.includes(e.type)) fail();
    for (const ref of [e.parent_id, e.page_id, e.region_id]) {
      if (ref !== undefined && !validID(ref)) fail();
    }
    if (
      e.type === 'web_game' &&
      (e.bindings !== undefined ||
        e.text !== undefined ||
        e.required !== undefined ||
        e.max_length !== undefined)
    )
      fail();
    if (e.required !== undefined && typeof e.required !== 'boolean') fail();
    if (e.bindings !== undefined)
      keys(e.bindings, ['text', 'value', 'color', 'background', 'visible', 'rows']);
    if (
      (e.name !== undefined && (!text(e.name, 128) || /[\r\n\t]/.test(e.name))) ||
      (e.locked !== undefined && typeof e.locked !== 'boolean') ||
      (e.hidden !== undefined && typeof e.hidden !== 'boolean')
    )
      fail();
    nodes.set(e.id, e);
    box(e);
    if (pages.length ? !pageIDs.has(e.page_id ?? '') : Boolean(e.page_id)) fail();
    const page = pages.find((p) => p.id === e.page_id);
    const footprint = rotatedCanvasBounds(
      e,
      e.style?.rotation ?? 0,
      (page?.width ?? 1920) / (page?.height ?? 1080),
    );
    if (e.region_id) {
      const r = regions.find((r) => r.id === e.region_id);
      if (
        !r ||
        r.page_id !== e.page_id ||
        (!e.parent_id &&
          (footprint.x < r.x - 1e-8 ||
            footprint.y < r.y - 1e-8 ||
            footprint.x + footprint.width > r.x + r.width + 1e-8 ||
            footprint.y + footprint.height > r.y + r.height + 1e-8))
      )
        fail();
    } else if (
      !e.parent_id &&
      regions.some(
        (r) =>
          r.kind === 'personal' &&
          overlap(
            { ...footprint, id: e.id, page_id: e.page_id ?? '', kind: 'public', locked: true },
            r,
          ),
      )
    )
      fail();
    if (e.text !== undefined && !text(e.text, 4096)) fail();
    if (e.rich_text !== undefined) {
      if (e.type !== 'text') fail();
      validateRichText(e.rich_text);
    }
    const rest = (e.text ?? '').replace(/\{\{([^{}]+)\}\}/g, (_, v: string) => {
      if (!path.test(v)) fail();
      return '';
    });
    if (rest.includes('{{') || rest.includes('}}')) fail();
    if (e.type === 'frame' ? !e.html || !text(e.html, 32768) : e.html !== undefined) fail();
    if (e.type === 'image' ? !isCanvasImage(e.url) : e.url !== undefined) fail();
    if (e.type === 'icon' ? !validID(e.icon) : e.icon !== undefined) fail();
    if (!e.style || typeof e.style !== 'object') fail();
    keys(e.style, [
      'font_size',
      'font_weight',
      'color',
      'background',
      'border_color',
      'border_width',
      'radius',
      'padding',
      'gap',
      'opacity',
      'rotation',
      'image_fit',
      'align',
      'font_family',
      'italic',
      'line_height',
      'letter_spacing',
      'border_style',
      'shadow',
      'gradient',
      'backdrop_blur',
    ]);
    validateDesignStyle(e.style);
    if (e.style.rotation !== undefined && !number(e.style.rotation, -180, 180)) fail();
    for (const c of [e.style.color, e.style.background, e.style.border_color])
      if (c !== undefined && (typeof c !== 'string' || !color.test(c))) fail();
    for (const [k, max] of [
      ['border_width', 20],
      ['radius', 300],
      ['padding', 100],
      ['gap', 100],
      ['opacity', 1],
    ] as const)
      if (e.style[k] !== undefined && !number(e.style[k], 0, max)) fail();
    if (
      e.style.font_size !== undefined &&
      (!number(e.style.font_size, 6, 300) || !Number.isInteger(e.style.font_size))
    )
      fail();
    if (
      e.style.font_weight !== undefined &&
      (!number(e.style.font_weight, 100, 900) || e.style.font_weight % 100)
    )
      fail();
    if (
      e.style.image_fit !== undefined &&
      !['contain', 'cover', 'fill'].includes(e.style.image_fit)
    )
      fail();
    if (e.style.align !== undefined && !['left', 'center', 'right'].includes(e.style.align)) fail();
    for (const [k, v] of Object.entries(e.bindings ?? {}))
      if (
        !['text', 'value', 'rows', 'color', 'background', 'visible'].includes(k) ||
        typeof v !== 'string' ||
        !path.test(v)
      )
        fail();
    const action = e.type === 'button' || e.type === 'form';
    if (action ? !validID(e.action_id) : e.action_id !== undefined) fail();
    if (
      e.max_length !== undefined &&
      (!number(e.max_length, 0, 4096) ||
        !Number.isInteger(e.max_length) ||
        (e.max_length !== 0 && e.type !== 'input'))
    )
      fail();
    if (e.required && !['input', 'select', 'checkbox', 'radio'].includes(e.type)) fail();
    validateElementData(e);
  }
  for (const e of scene.elements) {
    let p = e.parent_id;
    const seen = new Set([e.id]);
    let form = e.type === 'form';
    while (p) {
      const n = nodes.get(p);
      if (
        !n ||
        seen.has(p) ||
        seen.size > 8 ||
        !['group', 'form'].includes(n.type) ||
        n.page_id !== e.page_id ||
        n.region_id !== e.region_id ||
        (form && n.type === 'form')
      )
        fail();
      form ||= n!.type === 'form';
      seen.add(p);
      p = n!.parent_id;
    }
  }
  return structuredClone(scene);
}

export function legacyToScene(elements: WallpaperElement[]): CanvasScene {
  return {
    version: 1,
    elements: elements.map((e) => ({
      id: e.id,
      type: e.type,
      x: e.x,
      y: e.y,
      width: e.width,
      height: e.height,
      ...(e.text ? { text: e.text } : {}),
      ...(e.url ? { url: e.url } : {}),
      style: e.type === 'text' ? { font_size: e.font_size || 32, color: e.color || '#ffffff' } : {},
    })),
  };
}
export function canvasScene(canvas: Pick<WallpaperCanvas, 'elements' | 'scene'>): CanvasScene {
  return validateScene(canvas.scene ?? legacyToScene(canvas.elements));
}
export function sceneSavePayload(name: string, scene: CanvasScene) {
  return { name: validateCanvasDraft(name, []).name, scene: validateScene(scene) };
}
// Element IDs are local to a scene. getRandomValues also works in browser
// contexts where randomUUID is unavailable, such as an embedded preview.
export function newCanvasID(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const random = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(random, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function newSceneElement(
  type: CanvasElement['type'],
  pageID = '',
  region?: CanvasRegion,
): CanvasElement {
  const e: CanvasElement = {
    id: newCanvasID(),
    type,
    x: region?.x ?? 10,
    y: region?.y ?? 10,
    width: Math.min(region?.width ?? 30, 30),
    height: Math.min(region?.height ?? 20, 20),
    style: { color: '#ffffff', font_size: 24 },
    ...(pageID ? { page_id: pageID } : {}),
    ...(region ? { region_id: region.id } : {}),
  };
  if (type === 'text' || type === 'memo') e.text = componentLabels[type];
  if (type === 'icon') e.icon = 'info';
  if (type === 'web_game') e.data = { slot: '1' };
  if (type === 'frame')
    e.html = '<section style="padding:24px;color:#ffffff"><h2>HTML</h2></section>';
  if (type === 'button' || type === 'form') e.action_id = 'confirm';
  if (type === 'select' || type === 'radio') e.options = [{ value: 'yes', label: '是' }];
  if (type === 'desktop_icons') e.data = { variant: 'glass' };
  if (type === 'system_monitor') e.data = { variant: 'ring' };
  if (type === 'backdrop') e.data = { variant: 'deepspace' };
  if (type === 'companion') e.data = { character: 'xiaoxing' };
  if (type === 'hud_overlay') e.data = {};
  if (type === 'mode_switch') e.data = {};
  return e;
}
export function subtree(scene: CanvasScene, ids: string[]): Set<string> {
  const set = new Set(ids);
  for (let i = 0; i < 9; i++)
    for (const e of scene.elements) if (e.parent_id && set.has(e.parent_id)) set.add(e.id);
  return set;
}
export function copySceneElements(scene: CanvasScene, ids: string[]): CanvasScene {
  const chosen = subtree(scene, ids),
    map = new Map([...chosen].map((id) => [id, newCanvasID()]));
  const copies = scene.elements
    .filter((e) => chosen.has(e.id))
    .map((e) => ({
      ...structuredClone(e),
      id: map.get(e.id)!,
      parent_id: map.get(e.parent_id ?? '') ?? e.parent_id,
    }));
  return { ...scene, elements: [...scene.elements, ...copies] };
}
export function groupSceneElements(scene: CanvasScene, ids: string[]): CanvasScene {
  const selected = scene.elements.filter((e) => ids.includes(e.id));
  if (selected.length < 2) return scene;
  const first = selected[0];
  if (
    selected.some(
      (e) =>
        e.parent_id !== first.parent_id ||
        e.page_id !== first.page_id ||
        e.region_id !== first.region_id,
    )
  )
    throw new Error('只能组合相同页面、区域和父层的元素');
  const page = scene.pages?.find((p) => p.id === first.page_id);
  const parent = first.parent_id
    ? sceneWorldBox(scene.elements, first.parent_id, page?.width ?? 1920, page?.height ?? 1080)
    : { width: 100, height: 100 };
  const aspect = ((page?.width ?? 1920) * parent.width) / ((page?.height ?? 1080) * parent.height);
  const footprints = selected.flatMap((e) => [
    e,
    rotatedCanvasBounds(e, e.style.rotation ?? 0, aspect),
  ]);
  const x = Math.min(...footprints.map((e) => e.x)),
    y = Math.min(...footprints.map((e) => e.y)),
    width = Math.max(...footprints.map((e) => e.x + e.width)) - x,
    height = Math.max(...footprints.map((e) => e.y + e.height)) - y;
  const group: CanvasElement = {
    id: newCanvasID(),
    type: 'group',
    x,
    y,
    width,
    height,
    style: {},
    parent_id: first.parent_id,
    page_id: first.page_id,
    region_id: first.region_id,
  };
  const result = {
    ...scene,
    elements: scene.elements
      .flatMap((e) => (e.id === first.id ? [group, e] : [e]))
      .map((e) =>
        ids.includes(e.id)
          ? {
              ...e,
              parent_id: group.id,
              x: ((e.x - x) / width) * 100,
              y: ((e.y - y) / height) * 100,
              width: (e.width / width) * 100,
              height: (e.height / height) * 100,
            }
          : e,
      ),
  };
  return validateScene(result);
}
export function ungroupScene(scene: CanvasScene, id: string): CanvasScene {
  const g = scene.elements.find((e) => e.id === id && e.type === 'group');
  if (!g) return scene;
  if (g.style.rotation || (g.style.opacity !== undefined && g.style.opacity !== 1))
    throw new Error('请先将组合旋转归零、不透明度还原后解组');
  return {
    ...scene,
    elements: scene.elements
      .filter((e) => e.id !== id)
      .map((e) =>
        e.parent_id === id
          ? {
              ...e,
              parent_id: g.parent_id,
              x: g.x + (e.x * g.width) / 100,
              y: g.y + (e.y * g.height) / 100,
              width: (e.width * g.width) / 100,
              height: (e.height * g.height) / 100,
            }
          : e,
      ),
  };
}

export function reorderSceneLayer(scene: CanvasScene, id: string, direction: -1 | 1): CanvasScene {
  const node = scene.elements.find((e) => e.id === id);
  if (!node) return scene;
  const siblings = scene.elements.filter(
    (e) => e.parent_id === node.parent_id && e.page_id === node.page_id,
  );
  const index = siblings.findIndex((e) => e.id === id),
    target = siblings[index + direction];
  if (!target) return scene;
  const elements = [...scene.elements],
    from = elements.findIndex((e) => e.id === id),
    to = elements.findIndex((e) => e.id === target.id);
  [elements[from], elements[to]] = [elements[to], elements[from]];
  return { ...scene, elements };
}
export function addScenePage(scene: CanvasScene): CanvasScene {
  const page = {
    id: newCanvasID(),
    name: `页面 ${(scene.pages?.length ?? 1) + 1}`,
    width: 1920,
    height: 1080,
  };
  if (!scene.pages?.length) {
    const first = { id: newCanvasID(), name: '页面 1', width: 1920, height: 1080 };
    return {
      ...scene,
      pages: [first, page],
      active_page_id: page.id,
      elements: scene.elements.map((e) => ({ ...e, page_id: first.id })),
    };
  }
  return { ...scene, pages: [...scene.pages, page], active_page_id: page.id };
}
