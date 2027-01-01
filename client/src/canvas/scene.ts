import type { RichTextDocument } from './richText';
export type CanvasComponentType =
  | 'todo'
  | 'calendar'
  | 'holiday'
  | 'memo'
  | 'focus'
  | 'ai_progress'
  | 'class_schedule'
  | 'transcript'
  | 'desktop_icons'
  | 'system_monitor'
  | 'backdrop'
  | 'companion'
  | 'hud_overlay'
  | 'mode_switch'
  | 'web_game';
export type CanvasPage = {
  id: string;
  name: string;
  width: number;
  height: number;
  background?: string;
};
export type CanvasRegion = {
  id: string;
  page_id: string;
  kind: 'public' | 'personal';
  locked: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
};
export type CanvasStyle = {
  font_size?: number;
  font_weight?: 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;
  color?: string;
  background?: string;
  border_color?: string;
  border_width?: number;
  radius?: number;
  padding?: number;
  gap?: number;
  opacity?: number;
  rotation?: number;
  image_fit?: 'contain' | 'cover' | 'fill';
  align?: 'left' | 'center' | 'right';
  font_family?:
    'sans' | 'yahei' | 'hei' | 'song' | 'kai' | 'fangsong' | 'dengxian' | 'serif' | 'mono';
  italic?: boolean;
  line_height?: number;
  letter_spacing?: number;
  border_style?: 'solid' | 'dashed' | 'dotted';
  shadow?: { x: number; y: number; blur: number; color: string };
  gradient?: { from: string; to: string; angle: number };
  backdrop_blur?: number;
};
export type CanvasElement = {
  id: string;
  type:
    | 'text'
    | 'image'
    | 'icon'
    | 'shape'
    | 'time'
    | 'metric'
    | 'progress'
    | 'list'
    | 'table'
    | 'chart'
    | 'frame'
    | 'button'
    | 'input'
    | 'select'
    | 'checkbox'
    | 'radio'
    | 'form'
    | 'group'
    | CanvasComponentType;
  parent_id?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  html?: string;
  text?: string;
  url?: string;
  icon?: string;
  style: CanvasStyle;
  bindings?: Partial<
    Record<'text' | 'value' | 'color' | 'background' | 'visible' | 'rows', string>
  >;
  action_id?: string;
  options?: { value: string; label: string }[];
  required?: boolean;
  max_length?: number;
  columns?: { field: string; label: string }[];
  data?: unknown;
  page_id?: string;
  region_id?: string;
  name?: string;
  locked?: boolean;
  hidden?: boolean;
  rich_text?: RichTextDocument;
};
export type CanvasScene = {
  version: 1;
  elements: CanvasElement[];
  pages?: CanvasPage[];
  regions?: CanvasRegion[];
  active_page_id?: string;
};
export type CanvasVariable = {
  state: 'available' | 'unavailable';
  value?: unknown;
  observed_at: string;
  expires_at: string;
};
export type CanvasVariables = Readonly<Record<string, CanvasVariable>>;
export type CanvasEvent = {
  kind: 'click' | 'submit';
  element_id: string;
  action_id: string;
  input: Record<string, string | boolean>;
};
export const unavailableCanvasValue = '不可用';
// Named stacks keep scenes portable: Windows devices, then macOS/Linux fallbacks.
export const canvasFontStacks: Record<string, string | undefined> = {
  sans: 'system-ui, "Segoe UI", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif',
  yahei: '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif',
  hei: 'SimHei, "Heiti SC", "Noto Sans CJK SC", sans-serif',
  song: 'SimSun, "Songti SC", "Noto Serif CJK SC", serif',
  kai: 'KaiTi, STKaiti, "Kaiti SC", serif',
  fangsong: 'FangSong, STFangsong, serif',
  dengxian: 'DengXian, "Microsoft YaHei", sans-serif',
  serif: 'Georgia, "Times New Roman", SimSun, serif',
  mono: 'Consolas, "Cascadia Mono", ui-monospace, monospace',
};
const pathPattern =
  /^(device\.(hostname|name|group_name)|api\.[A-Za-z][A-Za-z0-9_-]{0,63}\.[A-Za-z][A-Za-z0-9_-]{0,63})$/;

export function canvasVariable(variables: CanvasVariables, path: string, now: number): unknown {
  if (!pathPattern.test(path) || !Object.hasOwn(variables, path)) return undefined;
  const v = variables[path],
    at = Date.parse(v.observed_at),
    expires = Date.parse(v.expires_at);
  if (
    v.state !== 'available' ||
    !Number.isFinite(at) ||
    !Number.isFinite(expires) ||
    expires <= now ||
    at > now + 5000 ||
    expires <= at
  )
    return undefined;
  return v.value;
}
export function canvasText(value: unknown): string {
  return typeof value === 'string'
    ? value
    : typeof value === 'boolean'
      ? String(value)
      : typeof value === 'number' && Number.isFinite(value)
        ? String(value)
        : unavailableCanvasValue;
}
export function canvasTemplate(text: string, variables: CanvasVariables, now: number): string {
  return text.replace(/\{\{([^{}]+)\}\}/g, (_, path: string) =>
    canvasText(canvasVariable(variables, path, now)),
  );
}
export function canvasBoundValue(
  element: CanvasElement,
  key: keyof NonNullable<CanvasElement['bindings']>,
  variables: CanvasVariables,
  now: number,
  fallback: unknown,
): unknown {
  const path = element.bindings?.[key];
  return path ? canvasVariable(variables, path, now) : fallback;
}
export function canvasBoundColor(value: unknown): string | undefined {
  return typeof value === 'string' && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)
    ? value
    : undefined;
}

export type SceneHistory = { past: CanvasScene[]; present: CanvasScene; future: CanvasScene[] };
export function changeCanvas(history: SceneHistory, next: CanvasScene): SceneHistory {
  if (JSON.stringify(history.present) === JSON.stringify(next)) return history;
  return {
    past: [...history.past, history.present].slice(-100),
    present: structuredClone(next),
    future: [],
  };
}
export function undoCanvas(history: SceneHistory): SceneHistory {
  if (!history.past.length) return history;
  return {
    past: history.past.slice(0, -1),
    present: history.past[history.past.length - 1],
    future: [history.present, ...history.future],
  };
}
export function redoCanvas(history: SceneHistory): SceneHistory {
  if (!history.future.length) return history;
  return {
    past: [...history.past, history.present].slice(-100),
    present: history.future[0],
    future: history.future.slice(1),
  };
}
