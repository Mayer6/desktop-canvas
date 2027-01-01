import {
  AudioLines,
  CalendarDays,
  CalendarHeart,
  ChartColumn,
  Circle,
  CircleDot,
  ClipboardList,
  Clock,
  Code,
  Gamepad2,
  Gauge,
  GraduationCap,
  Group,
  Heading1,
  Image,
  List,
  ListFilter,
  ListTodo,
  LoaderCircle,
  Minus,
  MousePointer2,
  PanelTop,
  Pilcrow,
  Sparkles,
  Square,
  SquareCheck,
  SquareRoundCorner,
  StickyNote,
  Table,
  TextCursorInput,
  Timer,
  Type,
  Blend,
  LayoutGrid,
  Orbit,
  Terminal,
  Activity,
  CloudSun,
  Bot,
  PanelRight,
  Scan,
  ToggleRight,
  Crosshair,
  Radar,
  Grid3x3,
  type LucideIcon,
} from 'lucide-react';
import { standalone } from '../../edition';
import type { CanvasElement } from '../scene';
import { componentLabels, newSceneElement } from '../sceneModel';

export type CatalogItem = {
  key: string;
  type: CanvasElement['type'];
  label: string;
  /** Extra search words. */
  keywords: string;
  icon: LucideIcon;
  /** Default size in page pixels; `page` fills the page. */
  size: [number, number] | 'page';
  build?: (e: CanvasElement) => void;
  /** Paint behind existing content (page backgrounds). */
  back?: boolean;
};
export type CatalogSection = { label: string; items: CatalogItem[] };

const base = (
  type: CanvasElement['type'],
  icon: LucideIcon,
  size: [number, number],
  build?: (e: CanvasElement) => void,
  keywords = '',
): CatalogItem => ({ key: type, type, label: componentLabels[type], keywords, icon, size, build });

export const catalog: CatalogSection[] = [
  {
    label: '文字',
    items: [
      {
        key: 'heading',
        type: 'text',
        label: '标题',
        keywords: 'title heading h1',
        icon: Heading1,
        size: [960, 120],
        build: (e) => {
          e.text = '标题文字';
          e.style = { color: '#ffffff', font_size: 72, font_weight: 700 };
        },
      },
      {
        key: 'subtitle',
        type: 'text',
        label: '副标题',
        keywords: 'subtitle',
        icon: Type,
        size: [720, 80],
        build: (e) => {
          e.text = '副标题';
          e.style = { color: '#e2e8f0', font_size: 40, font_weight: 500 };
        },
      },
      {
        key: 'paragraph',
        type: 'text',
        label: '正文',
        keywords: 'body paragraph',
        icon: Pilcrow,
        size: [640, 160],
        build: (e) => {
          e.text = '在这里输入正文内容';
          e.style = { color: '#cbd5e1', font_size: 24, line_height: 1.6 };
        },
      },
      base(
        'text',
        Type,
        [480, 72],
        (e) => {
          e.style = { color: '#ffffff', font_size: 32 };
        },
        'text',
      ),
    ],
  },
  {
    label: '形状',
    items: [
      base(
        'shape',
        Square,
        [320, 200],
        (e) => {
          e.style = { background: '#3b82f6' };
        },
        'rect rectangle 矩形',
      ),
      {
        key: 'rounded',
        type: 'shape',
        label: '圆角矩形',
        keywords: 'rounded',
        icon: SquareRoundCorner,
        size: [320, 200],
        build: (e) => {
          e.style = { background: '#22c55e', radius: 24 };
        },
      },
      {
        key: 'circle',
        type: 'shape',
        label: '圆形',
        keywords: 'circle ellipse 椭圆',
        icon: Circle,
        size: [240, 240],
        build: (e) => {
          e.style = { background: '#f59e0b', radius: 300 };
        },
      },
      {
        key: 'line',
        type: 'shape',
        label: '线条',
        keywords: 'line divider 分割线',
        icon: Minus,
        size: [480, 4],
        build: (e) => {
          e.style = { background: '#ffffff' };
        },
      },
      {
        key: 'card',
        type: 'shape',
        label: '玻璃卡片',
        keywords: 'card glass 卡片 毛玻璃',
        icon: PanelTop,
        size: [480, 300],
        build: (e) => {
          e.style = {
            background: '#ffffff1f',
            radius: 24,
            border_width: 1,
            border_color: '#ffffff40',
            backdrop_blur: 16,
            shadow: { x: 0, y: 12, blur: 32, color: '#00000059' },
          };
        },
      },
      {
        key: 'backdrop',
        type: 'shape',
        label: '渐变背景',
        keywords: 'background gradient 背景',
        icon: Blend,
        size: 'page',
        back: true,
        build: (e) => {
          // Locked so drags and marquees on the page reach the content above it.
          e.name = '背景';
          e.locked = true;
          e.style = {
            background: '#1e3a8a',
            gradient: { from: '#1e3a8a', to: '#7c3aed', angle: 135 },
          };
        },
      },
    ],
  },
  {
    label: '媒体',
    items: [
      base(
        'image',
        Image,
        [480, 320],
        (e) => {
          e.style = { image_fit: 'cover', radius: 12 };
        },
        'picture photo 照片',
      ),
      ...(standalone ? [base('web_game', Gamepad2, [960, 540], undefined, 'game slot 插槽')] : []),
      base('frame', Code, [640, 400], undefined, 'html code 静态 代码'),
      base(
        'icon',
        Sparkles,
        [120, 120],
        (e) => {
          e.style = { color: '#ffffff', font_size: 72, align: 'center' };
        },
        'icon symbol 符号',
      ),
    ],
  },
  {
    label: '数据',
    items: [
      base(
        'metric',
        Gauge,
        [320, 160],
        (e) => {
          e.text = '指标';
          e.data = 128;
          e.style = { color: '#ffffff', font_size: 32, gap: 8 };
        },
        'number kpi 数值',
      ),
      base(
        'progress',
        LoaderCircle,
        [480, 40],
        (e) => {
          e.data = 60;
        },
        'progress bar 进度条',
      ),
      base(
        'list',
        List,
        [400, 280],
        (e) => {
          e.data = ['第一项', '第二项', '第三项'];
        },
        'list 清单',
      ),
      base(
        'table',
        Table,
        [640, 320],
        (e) => {
          e.columns = [
            { field: 'name', label: '名称' },
            { field: 'value', label: '数值' },
          ];
          e.data = [{ name: '示例', value: '1' }];
          e.style = { color: '#ffffff', font_size: 22 };
        },
        'table grid 表',
      ),
      base(
        'chart',
        ChartColumn,
        [560, 320],
        (e) => {
          e.data = [
            { label: '一月', value: 30 },
            { label: '二月', value: 60 },
            { label: '三月', value: 45 },
          ];
          e.style = { color: '#38bdf8', font_size: 20 };
        },
        'chart bar 柱状图',
      ),
      base(
        'ai_progress',
        Sparkles,
        [420, 140],
        (e) => {
          e.text = 'AI 进度';
          e.data = 40;
        },
        'ai',
      ),
    ],
  },
  {
    label: '交互',
    items: [
      base(
        'button',
        MousePointer2,
        [240, 64],
        (e) => {
          e.text = '按钮';
          e.style = {
            color: '#ffffff',
            font_size: 24,
            background: '#2563eb',
            radius: 12,
            align: 'center',
          };
        },
        'button 点击',
      ),
      base(
        'input',
        TextCursorInput,
        [360, 56],
        (e) => {
          e.text = '输入框';
        },
        'input 文本框',
      ),
      base('select', ListFilter, [360, 56], undefined, 'select dropdown 下拉'),
      base(
        'checkbox',
        SquareCheck,
        [240, 48],
        (e) => {
          e.text = '复选框';
          e.data = false;
        },
        'checkbox 勾选',
      ),
      base(
        'radio',
        CircleDot,
        [360, 120],
        (e) => {
          e.options = [
            { value: 'yes', label: '是' },
            { value: 'no', label: '否' },
          ];
        },
        'radio 单选',
      ),
      base(
        'form',
        ClipboardList,
        [560, 420],
        (e) => {
          e.style = { color: '#ffffff', font_size: 24, background: '#0f172a99', radius: 16 };
        },
        'form 提交',
      ),
    ],
  },
  {
    label: '工作',
    items: [
      base(
        'time',
        Clock,
        [520, 90],
        (e) => {
          e.style = { color: '#ffffff', font_size: 40 };
        },
        'time clock 时钟',
      ),
      base(
        'todo',
        ListTodo,
        [420, 320],
        (e) => {
          e.text = '待办';
          e.data = ['示例待办'];
        },
        'todo task 任务',
      ),
      base('calendar', CalendarDays, [480, 420], undefined, 'calendar 月历'),
      base(
        'holiday',
        CalendarHeart,
        [420, 160],
        (e) => {
          e.data = '元旦 · 1 月 1 日';
        },
        'holiday 假期',
      ),
      base(
        'memo',
        StickyNote,
        [360, 260],
        (e) => {
          e.style = {
            color: '#78350f',
            font_size: 24,
            background: '#fef3c7',
            radius: 12,
            padding: 16,
          };
        },
        'memo note 笔记',
      ),
      base(
        'focus',
        Timer,
        [420, 140],
        (e) => {
          e.text = '专注';
          e.data = 25;
        },
        'focus pomodoro 番茄钟',
      ),
      base(
        'class_schedule',
        GraduationCap,
        [480, 360],
        (e) => {
          e.text = '课表';
          e.data = ['08:00 语文', '09:00 数学'];
        },
        'class schedule 课程',
      ),
      base(
        'transcript',
        AudioLines,
        [560, 280],
        (e) => {
          e.data = '';
        },
        'transcript 字幕 语音',
      ),
    ],
  },
  {
    label: '桌面组件',
    items: [
      {
        key: 'desktop_icons',
        type: 'desktop_icons',
        label: '桌面图标',
        keywords: 'desktop icons 图标 桌面 快捷方式',
        icon: LayoutGrid,
        size: [240, 980],
        build: (e) => {
          e.data = { variant: 'glass' };
        },
      },
      {
        key: 'icons_hex',
        type: 'desktop_icons',
        label: '全息图标',
        keywords: 'desktop icons hex 科幻 全息',
        icon: LayoutGrid,
        size: [240, 980],
        build: (e) => {
          e.data = { variant: 'hex' };
        },
      },
      {
        key: 'system_monitor',
        type: 'system_monitor',
        label: '系统仪表',
        keywords: 'monitor cpu gpu 科幻 仪表 星环',
        icon: Orbit,
        size: [1040, 900],
        build: (e) => {
          e.data = { variant: 'ring' };
        },
      },
      {
        key: 'monitor_cards',
        type: 'system_monitor',
        label: '系统信息卡',
        keywords: 'monitor cards 系统 信息',
        icon: PanelRight,
        size: [300, 760],
        build: (e) => {
          e.data = { variant: 'cards' };
        },
      },
      {
        key: 'monitor_terminal',
        type: 'system_monitor',
        label: '终端读数',
        keywords: 'monitor terminal 终端',
        icon: Terminal,
        size: [980, 420],
        build: (e) => {
          e.data = { variant: 'terminal' };
        },
      },
      {
        key: 'monitor_mini',
        type: 'system_monitor',
        label: '迷你状态卡',
        keywords: 'monitor mini clock 时钟 状态',
        icon: Activity,
        size: [280, 240],
        build: (e) => {
          e.data = { variant: 'mini' };
        },
      },
      {
        key: 'monitor_graph',
        type: 'system_monitor',
        label: '负载曲线',
        keywords: 'monitor graph chart 曲线',
        icon: Activity,
        size: [900, 140],
        build: (e) => {
          e.data = { variant: 'graph' };
        },
      },
      {
        key: 'backdrop',
        type: 'backdrop',
        label: '动态背景',
        keywords: 'backdrop background 背景 深空 科幻',
        icon: Orbit,
        size: 'page',
        build: (e) => {
          e.data = { variant: 'deepspace' };
        },
        back: true,
      },
      {
        key: 'backdrop_sky',
        type: 'backdrop',
        label: '昼夜天空背景',
        keywords: 'backdrop sky 天空 昼夜',
        icon: CloudSun,
        size: 'page',
        build: (e) => {
          e.data = { variant: 'sky' };
        },
        back: true,
      },
      {
        key: 'backdrop_aurora',
        type: 'backdrop',
        label: '极光背景',
        keywords: 'backdrop aurora 极光',
        icon: Orbit,
        size: 'page',
        build: (e) => {
          e.data = { variant: 'aurora' };
        },
        back: true,
      },
      {
        key: 'backdrop_scan',
        type: 'backdrop',
        label: '终端扫描背景',
        keywords: 'backdrop terminal 终端',
        icon: Terminal,
        size: 'page',
        build: (e) => {
          e.data = { variant: 'scanline' };
        },
        back: true,
      },
      {
        key: 'companion',
        type: 'companion',
        label: '陪伴角色',
        keywords: 'companion character 角色 互动 小星',
        icon: Bot,
        size: [1100, 520],
        build: (e) => {
          e.data = { character: 'xiaoxing' };
        },
      },
      {
        key: 'hud_overlay',
        type: 'hud_overlay',
        label: '头盔视野框',
        keywords: 'hud visor helmet overlay 头盔 视野 面罩 科幻',
        icon: Scan,
        size: [1920, 1080],
        build: (e) => {
          e.data = { accent: 'mode' };
        },
      },
      {
        key: 'mode_switch',
        type: 'mode_switch',
        label: '模式切换',
        keywords: 'mode switch work play 工作 娱乐 模式 切换',
        icon: ToggleRight,
        size: [260, 90],
        build: (e) => {
          e.data = {};
        },
      },
      {
        key: 'monitor_visor',
        type: 'system_monitor',
        label: '头盔准星',
        keywords: 'hud visor reticle 准星 头盔 仪表',
        icon: Crosshair,
        size: [1000, 760],
        build: (e) => {
          e.data = { variant: 'visor', accent: 'mode' };
        },
      },
      {
        key: 'monitor_radar',
        type: 'system_monitor',
        label: '雷达扫描',
        keywords: 'radar sweep 雷达 扫描',
        icon: Radar,
        size: [360, 380],
        build: (e) => {
          e.data = { variant: 'radar', accent: 'mode' };
        },
      },
      {
        key: 'monitor_arcs',
        type: 'system_monitor',
        label: '两侧弧形仪表',
        keywords: 'arcs gauges 弧形 仪表 两侧',
        icon: Gauge,
        size: [1920, 700],
        build: (e) => {
          e.data = { variant: 'arcs', accent: 'mode' };
        },
      },
      {
        key: 'backdrop_warp',
        type: 'backdrop',
        label: '星际跃迁背景',
        keywords: 'warp hyperspace stars 跃迁 星空 背景',
        icon: Sparkles,
        size: [1920, 1080],
        build: (e) => {
          e.data = { variant: 'warp', accent: 'mode' };
        },
      },
      {
        key: 'backdrop_hologrid',
        type: 'backdrop',
        label: '全息网格背景',
        keywords: 'hologrid grid 网格 全息 背景',
        icon: Grid3x3,
        size: [1920, 1080],
        build: (e) => {
          e.data = { variant: 'hologrid', accent: 'mode' };
        },
      },
    ],
  },
  {
    label: '结构',
    items: [base('group', Group, [480, 320], undefined, 'group container 容器')],
  },
];
export const catalogItems = catalog.flatMap((s) => s.items);
/** One icon per component type (layers, inspector headers). */
export const typeIcons = Object.fromEntries([
  ['web_game', Gamepad2],
  ...catalogItems.filter((i) => i.key === i.type).map((i) => [i.type, i.icon]),
]) as Record<CanvasElement['type'], LucideIcon>;
export const findCatalogItem = (key: string) => catalogItems.find((i) => i.key === key);

/** Build an element sized in page pixels; position is decided by the caller. */
export function catalogElement(
  item: CatalogItem,
  page: { width: number; height: number },
): CanvasElement {
  const e = newSceneElement(item.type);
  item.build?.(e);
  const [w, h] = item.size === 'page' ? [page.width, page.height] : item.size;
  e.width = Math.min(100, Math.max(0.5, (w / page.width) * 100));
  e.height = Math.min(100, Math.max(0.5, (h / page.height) * 100));
  return e;
}
export const insertLabel = (item: CatalogItem) => `插入${item.label}`;
export const catalogMime = 'application/x-desktop-canvas-insert';
