import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  CircleExclamationPoint,
  Eye,
  EyeOff,
  Group,
  Italic,
  Link2,
  Link2Off,
  Lock,
  LockOpen,
  RotateCcw,
  RotateCw,
  Ungroup,
} from 'lucide-react';
import { standalone } from '../../edition';
import { gameSlot, gameSlots } from '../gameSlot';
import type { CanvasElement, CanvasScene } from '../scene';
import { componentLabels, fontFamilies, validateElementData } from '../sceneModel';
import { ImageField } from './ImageField';
import { RichTextEditor } from '../RichTextEditor';
import { richTextPlainText } from '../richText';
import {
  alignElements,
  assignRegion,
  clampStart,
  distributeElements,
  elementLabel,
  elementProblem,
  findElement,
  frameOf,
  isLocked,
  normalizeAngle,
  patchElements,
  renameElement,
  rotateElement,
  scaleElements,
  selectionBounds,
  selectionRoots,
  setFlag,
  translateElements,
  updatePage,
  type PageInfo,
} from './sceneOps';
import { typeIcons } from './insertCatalog';
import { isDesktopWidget } from '../widgets';
import { WidgetSettings } from '../widgets/WidgetSettings';
import { ColorField, IconButton, JSONField, NumberField, Section, Segmented } from './fields';

export type EditorPrefs = {
  snap: boolean;
  grid: boolean;
  gridSize: number;
  rulers: boolean;
};
type Style = CanvasElement['style'];
type Drafts = Record<string, { text: string; invalid: boolean }>;

export const fontLabels: Record<(typeof fontFamilies)[number], string> = {
  sans: '系统无衬线',
  yahei: '微软雅黑',
  hei: '黑体',
  song: '宋体',
  kai: '楷体',
  fangsong: '仿宋',
  dengxian: '等线',
  serif: '西文衬线',
  mono: '等宽',
};
const weights = [
  [100, '极细'],
  [200, '纤细'],
  [300, '细体'],
  [400, '常规'],
  [500, '中等'],
  [600, '半粗'],
  [700, '粗体'],
  [800, '特粗'],
  [900, '黑体'],
] as const;
const iconChoices = [
  ['info', 'ⓘ 信息'],
  ['warning', '⚠ 警告'],
  ['check', '✓ 完成'],
  ['computer', '▣ 电脑'],
  ['clock', '◷ 时钟'],
] as const;
export const pagePresets = [
  { label: '1920 × 1080 全高清', width: 1920, height: 1080 },
  { label: '2560 × 1440 2K', width: 2560, height: 1440 },
  { label: '3840 × 2160 4K', width: 3840, height: 2160 },
  { label: '1366 × 768', width: 1366, height: 768 },
  { label: '1280 × 720', width: 1280, height: 720 },
  { label: '2560 × 1080 带鱼屏', width: 2560, height: 1080 },
  { label: '1080 × 1920 竖屏', width: 1080, height: 1920 },
] as const;
const noTypography = new Set<CanvasElement['type']>([
  'web_game',
  'desktop_icons',
  'system_monitor',
  'backdrop',
  'companion',
  'hud_overlay',
  'mode_switch',
  'image',
  'shape',
  'group',
  'progress',
  'frame',
]);
const noText = new Set<CanvasElement['type']>([
  'web_game',
  'image',
  'frame',
  'shape',
  'group',
  'icon',
  'text',
  'desktop_icons',
  'system_monitor',
  'backdrop',
  'companion',
  'hud_overlay',
  'mode_switch',
]);
const bindingLabels = {
  text: '文字内容',
  value: '指标数值',
  rows: '列表数据',
  color: '文字颜色',
  background: '背景颜色',
  visible: '显示条件',
} as const;

/** Same value on every element, else undefined. */
function common<T>(elements: CanvasElement[], pick: (e: CanvasElement) => T): T | undefined {
  if (!elements.length) return undefined;
  const first = pick(elements[0]);
  return elements.every((e) => JSON.stringify(pick(e)) === JSON.stringify(first))
    ? first
    : undefined;
}

export function Inspector({
  scene,
  selected,
  page,
  disabled,
  commit,
  commitGeometry,
  run,
  jsonDrafts,
  setJSONDrafts,
  prefs,
  setPrefs,
  ratioLock,
  setRatioLock,
  contentFocus,
  onGroup,
  onUngroup,
  onSplitRegions,
  onRemoveRegions,
}: {
  scene: CanvasScene;
  selected: string[];
  page: PageInfo;
  disabled: boolean;
  commit: (next: CanvasScene, coalesce?: string) => void;
  commitGeometry: (next: CanvasScene, coalesce?: string) => void;
  run: (action: () => CanvasScene, coalesce?: string) => void;
  jsonDrafts: Drafts;
  setJSONDrafts: Dispatch<SetStateAction<Drafts>>;
  prefs: EditorPrefs;
  setPrefs: (patch: Partial<EditorPrefs>) => void;
  ratioLock: boolean;
  setRatioLock: (value: boolean) => void;
  contentFocus: number;
  onGroup: () => void;
  onUngroup: () => void;
  onSplitRegions: () => void;
  onRemoveRegions: () => void;
}) {
  const elements = selected
    .map((id) => findElement(scene, id))
    .filter((e): e is CanvasElement => !!e);
  const node = elements.length === 1 ? elements[0] : undefined;
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!contentFocus) return;
    const target = contentRef.current?.querySelector<HTMLElement>(
      '[contenteditable="true"],textarea,input',
    );
    target?.focus();
    target?.scrollIntoView({ block: 'nearest' });
  }, [contentFocus]);

  if (!elements.length)
    return (
      <PagePanel
        scene={scene}
        page={page}
        disabled={disabled}
        commit={commit}
        run={run}
        prefs={prefs}
        setPrefs={setPrefs}
        onSplitRegions={onSplitRegions}
        onRemoveRegions={onRemoveRegions}
      />
    );

  const ids = elements.map((e) => e.id);
  const locked = elements.every((e) => isLocked(scene, e.id));
  const setStyle = (patch: Partial<Style>, coalesce?: string) =>
    commit(
      patchElements(scene, ids, (e) => {
        const style: Style = { ...e.style, ...patch };
        for (const key of Object.keys(style) as (keyof Style)[])
          if (style[key] === undefined) delete style[key];
        return { ...e, style };
      }),
      coalesce,
    );
  const styleKey = (key: string) => `style:${ids.join(',')}:${key}`;
  const value = <K extends keyof Style>(key: K) => common(elements, (e) => e.style[key]);
  /** Empty-state text for a color: mixed values versus unset everywhere. */
  const empty = (key: keyof Style, unset = '无') =>
    value(key) === undefined && elements.some((e) => e.style[key] !== undefined) ? '混合' : unset;
  const roots = selectionRoots(scene, ids);

  const alignRow = (
    <div className="cv-align-row" role="group" aria-label="对齐">
      {(
        [
          ['x', 'start', '左对齐', AlignStartVertical],
          ['x', 'center', '水平居中', AlignCenterVertical],
          ['x', 'end', '右对齐', AlignEndVertical],
          ['y', 'start', '顶对齐', AlignStartHorizontal],
          ['y', 'center', '垂直居中', AlignCenterHorizontal],
          ['y', 'end', '底对齐', AlignEndHorizontal],
        ] as const
      ).map(([axis, mode, label, icon]) => (
        <IconButton
          key={label}
          label={label}
          icon={icon}
          disabled={disabled || locked}
          onClick={() => run(() => alignElements(scene, ids, axis, mode, page))}
        />
      ))}
      <IconButton
        label="水平等距分布"
        icon={AlignHorizontalDistributeCenter}
        disabled={disabled || roots.length < 3}
        onClick={() => run(() => distributeElements(scene, ids, 'x', page))}
      />
      <IconButton
        label="垂直等距分布"
        icon={AlignVerticalDistributeCenter}
        disabled={disabled || roots.length < 3}
        onClick={() => run(() => distributeElements(scene, ids, 'y', page))}
      />
    </div>
  );

  const typography = elements.some((e) => !noTypography.has(e.type)) && (
    <Section id="typography" title="文字样式">
      <div className="cv-row">
        <label className="cv-field grow">
          <span>字体</span>
          <select
            aria-label="字体"
            value={value('font_family') ?? ''}
            disabled={disabled}
            onChange={(e) =>
              setStyle({
                font_family: (e.target.value || undefined) as Style['font_family'],
              })
            }
          >
            <option value="">默认</option>
            {fontFamilies.map((f) => (
              <option key={f} value={f} style={{ fontFamily: undefined }}>
                {fontLabels[f]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="cv-row">
        <NumberField
          label="字号"
          value={value('font_size') ?? (elements.length === 1 ? 32 : undefined)}
          placeholder="混合"
          min={6}
          max={300}
          disabled={disabled}
          onChange={(v) => setStyle({ font_size: Math.round(v) }, styleKey('font_size'))}
        />
        <label className="cv-field grow">
          <span className="sr-only">字重</span>
          <select
            aria-label="字重"
            value={value('font_weight') ?? (elements.length === 1 ? 400 : '')}
            disabled={disabled}
            onChange={(e) =>
              setStyle({
                font_weight: (Number(e.target.value) || undefined) as Style['font_weight'],
              })
            }
          >
            {elements.length > 1 && value('font_weight') === undefined && (
              <option value="">混合</option>
            )}
            {weights.map(([w, label]) => (
              <option key={w} value={w}>
                {w} {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ColorField
        label="文字颜色"
        value={value('color')}
        emptyText={empty('color', '默认')}
        disabled={disabled}
        onChange={(color) => setStyle({ color }, styleKey('color'))}
        onClear={() => setStyle({ color: undefined })}
      />
      <div className="cv-row">
        <Segmented
          label="文字对齐"
          value={value('align') ?? (elements.length === 1 ? 'left' : undefined)}
          disabled={disabled}
          options={[
            { value: 'left', label: '左对齐文字', icon: AlignLeft },
            { value: 'center', label: '居中文字', icon: AlignCenter },
            { value: 'right', label: '右对齐文字', icon: AlignRight },
          ]}
          onChange={(align) => setStyle({ align })}
        />
        <IconButton
          label="斜体"
          icon={Italic}
          pressed={value('italic') === true}
          disabled={disabled}
          onClick={() => setStyle({ italic: value('italic') === true ? undefined : true })}
        />
      </div>
      <div className="cv-row">
        <NumberField
          label="行高"
          value={value('line_height')}
          placeholder="自动"
          min={0}
          max={4}
          step={0.1}
          digits={2}
          disabled={disabled}
          onChange={(v) =>
            setStyle({ line_height: v < 0.5 ? undefined : v }, styleKey('line_height'))
          }
        />
        <NumberField
          label="字距"
          value={value('letter_spacing') ?? (elements.length === 1 ? 0 : undefined)}
          placeholder="混合"
          min={-20}
          max={100}
          step={0.5}
          digits={1}
          suffix="px"
          disabled={disabled}
          onChange={(v) => setStyle({ letter_spacing: v || undefined }, styleKey('letter_spacing'))}
        />
      </div>
    </Section>
  );

  const shadow = value('shadow'),
    gradient = value('gradient');
  const appearance = (
    <Section id="appearance" title="外观">
      <div className="cv-row">
        <label className="cv-field grow cv-range">
          <span>不透明度</span>
          <input
            type="range"
            aria-label="不透明度"
            min={0}
            max={100}
            value={Math.round((value('opacity') ?? 1) * 100)}
            disabled={disabled}
            onChange={(e) =>
              setStyle(
                {
                  opacity: Number(e.target.value) >= 100 ? undefined : Number(e.target.value) / 100,
                },
                styleKey('opacity'),
              )
            }
          />
        </label>
        <NumberField
          label="%"
          title="不透明度"
          value={Math.round((value('opacity') ?? 1) * 100)}
          min={0}
          max={100}
          disabled={disabled}
          onChange={(v) =>
            setStyle({ opacity: v >= 100 ? undefined : v / 100 }, styleKey('opacity'))
          }
        />
      </div>
      <ColorField
        label="填充"
        value={value('background')}
        emptyText={empty('background', '无')}
        disabled={disabled}
        onChange={(background) => setStyle({ background }, styleKey('background'))}
        onClear={() => setStyle({ background: undefined })}
      />
      <label className="cv-switch">
        <input
          type="checkbox"
          role="switch"
          checked={!!gradient}
          disabled={disabled}
          onChange={(e) =>
            setStyle({
              gradient: e.target.checked
                ? {
                    from: value('background')?.slice(0, 7) ?? '#2563eb',
                    to: '#9333ea',
                    angle: 135,
                  }
                : undefined,
            })
          }
        />
        渐变
      </label>
      {gradient && (
        <div className="cv-sub">
          <ColorField
            label="渐变起点"
            value={gradient.from}
            disabled={disabled}
            onChange={(from) => setStyle({ gradient: { ...gradient, from } }, styleKey('g-from'))}
          />
          <ColorField
            label="渐变终点"
            value={gradient.to}
            disabled={disabled}
            onChange={(to) => setStyle({ gradient: { ...gradient, to } }, styleKey('g-to'))}
          />
          <NumberField
            label="角度"
            value={gradient.angle}
            min={0}
            max={360}
            suffix="°"
            disabled={disabled}
            onChange={(angle) =>
              setStyle({ gradient: { ...gradient, angle } }, styleKey('g-angle'))
            }
          />
        </div>
      )}
      <div className="cv-row">
        <NumberField
          label="圆角"
          value={value('radius') ?? (elements.length === 1 ? 0 : undefined)}
          placeholder="混合"
          min={0}
          max={300}
          suffix="px"
          disabled={disabled}
          onChange={(v) => setStyle({ radius: v || undefined }, styleKey('radius'))}
        />
        <NumberField
          label="模糊"
          title="背景模糊（毛玻璃）"
          value={value('backdrop_blur') ?? (elements.length === 1 ? 0 : undefined)}
          placeholder="混合"
          min={0}
          max={100}
          suffix="px"
          disabled={disabled}
          onChange={(v) => setStyle({ backdrop_blur: v || undefined }, styleKey('blur'))}
        />
      </div>
      <div className="cv-group-label">描边</div>
      <ColorField
        label="描边颜色"
        value={value('border_color')}
        emptyText={empty('border_color', '无')}
        disabled={disabled}
        onChange={(border_color) =>
          setStyle(
            {
              border_color,
              border_width: elements.every((e) => !e.style.border_width)
                ? 1
                : value('border_width'),
            },
            styleKey('border_color'),
          )
        }
        onClear={() => setStyle({ border_color: undefined, border_width: undefined })}
      />
      <div className="cv-row">
        <NumberField
          label="粗细"
          value={value('border_width') ?? (elements.length === 1 ? 0 : undefined)}
          placeholder="混合"
          min={0}
          max={20}
          step={0.5}
          digits={1}
          suffix="px"
          disabled={disabled}
          onChange={(v) => setStyle({ border_width: v || undefined }, styleKey('border_width'))}
        />
        <label className="cv-field grow">
          <span className="sr-only">描边样式</span>
          <select
            aria-label="描边样式"
            value={value('border_style') ?? 'solid'}
            disabled={disabled}
            onChange={(e) =>
              setStyle({
                border_style:
                  e.target.value === 'solid'
                    ? undefined
                    : (e.target.value as Style['border_style']),
              })
            }
          >
            <option value="solid">实线</option>
            <option value="dashed">虚线</option>
            <option value="dotted">点线</option>
          </select>
        </label>
      </div>
      <label className="cv-switch">
        <input
          type="checkbox"
          role="switch"
          checked={!!shadow}
          disabled={disabled}
          onChange={(e) =>
            setStyle({
              shadow: e.target.checked ? { x: 0, y: 8, blur: 24, color: '#00000066' } : undefined,
            })
          }
        />
        投影
      </label>
      {shadow && (
        <div className="cv-sub">
          <div className="cv-row">
            <NumberField
              label="X"
              value={shadow.x}
              min={-200}
              max={200}
              disabled={disabled}
              onChange={(x) => setStyle({ shadow: { ...shadow, x } }, styleKey('s-x'))}
            />
            <NumberField
              label="Y"
              value={shadow.y}
              min={-200}
              max={200}
              disabled={disabled}
              onChange={(y) => setStyle({ shadow: { ...shadow, y } }, styleKey('s-y'))}
            />
            <NumberField
              label="模糊"
              value={shadow.blur}
              min={0}
              max={300}
              disabled={disabled}
              onChange={(blur) => setStyle({ shadow: { ...shadow, blur } }, styleKey('s-blur'))}
            />
          </div>
          <ColorField
            label="投影颜色"
            value={shadow.color}
            disabled={disabled}
            onChange={(color) => setStyle({ shadow: { ...shadow, color } }, styleKey('s-color'))}
          />
        </div>
      )}
      <div className="cv-row">
        <NumberField
          label="内边距"
          value={value('padding') ?? (elements.length === 1 ? 0 : undefined)}
          placeholder="混合"
          min={0}
          max={100}
          suffix="px"
          disabled={disabled}
          onChange={(v) => setStyle({ padding: v || undefined }, styleKey('padding'))}
        />
        <NumberField
          label="间距"
          value={value('gap') ?? (elements.length === 1 ? 0 : undefined)}
          placeholder="混合"
          min={0}
          max={100}
          suffix="px"
          disabled={disabled}
          onChange={(v) => setStyle({ gap: v || undefined }, styleKey('gap'))}
        />
      </div>
    </Section>
  );

  if (!node) {
    const bounds = selectionBounds(scene, ids, page)!;
    const px = (v: number, axis: 'x' | 'y') =>
      (v * (axis === 'x' ? page.width : page.height)) / 100;
    const setBounds = (patch: Partial<typeof bounds>) => {
      const to = { ...bounds, ...patch };
      run(() =>
        patch.x !== undefined || patch.y !== undefined
          ? translateElements(scene, ids, to.x - bounds.x, to.y - bounds.y, page)
          : scaleElements(scene, ids, bounds, to, page),
      );
    };
    return (
      <div className="cv-inspector-body">
        <header className="cv-inspector-head">
          <strong>已选择 {elements.length} 个元素</strong>
          <IconButton
            label={locked ? '全部解锁' : '全部锁定'}
            icon={locked ? Lock : LockOpen}
            pressed={locked}
            disabled={disabled}
            onClick={() => commit(setFlag(scene, ids, 'locked', !locked))}
          />
          <IconButton
            label="组合"
            icon={Group}
            shortcut="Ctrl+G"
            disabled={disabled}
            onClick={onGroup}
          />
        </header>
        <Section id="layout" title="对齐与位置">
          {alignRow}
          <div className="cv-grid2">
            {(['x', 'y'] as const).map((k) => (
              <NumberField
                key={k}
                label={k.toUpperCase()}
                value={px(bounds[k], k)}
                disabled={disabled || locked}
                onChange={(v) =>
                  setBounds({ [k]: (v / (k === 'x' ? page.width : page.height)) * 100 })
                }
              />
            ))}
            {(['width', 'height'] as const).map((k) => (
              <NumberField
                key={k}
                label={k === 'width' ? 'W' : 'H'}
                value={px(bounds[k], k === 'width' ? 'x' : 'y')}
                min={1}
                disabled={disabled || locked}
                onChange={(v) =>
                  setBounds({ [k]: (v / (k === 'width' ? page.width : page.height)) * 100 })
                }
              />
            ))}
          </div>
        </Section>
        {appearance}
        {typography}
      </div>
    );
  }

  // ---- single element ----
  const e = node;
  const Icon = typeIcons[e.type];
  const frame = frameOf(scene, e, page),
    fw = (frame.width * page.width) / 100,
    fh = (frame.height * page.height) / 100;
  const elementLocked = isLocked(scene, e.id);
  const problem = elementProblem(e);
  const region =
    !e.parent_id && e.region_id ? scene.regions?.find((r) => r.id === e.region_id) : undefined;
  const edit = (change: Partial<CanvasElement>, coalesce?: string) =>
    commit(
      patchElements(scene, [e.id], (n) => ({ ...n, ...change })),
      coalesce,
    );
  const editJSON = (field: 'data' | 'options' | 'columns', value: unknown) => {
    const next = { ...e, [field]: value };
    validateElementData(next);
    edit({ [field]: value }, field + ':' + e.id);
  };
  const setGeometry = (key: 'x' | 'y' | 'width' | 'height', pxValue: number) => {
    const percent = (pxValue / (key === 'x' || key === 'width' ? fw : fh)) * 100;
    let box = { x: e.x, y: e.y, width: e.width, height: e.height };
    if (key === 'x') box.x = clampStart(percent, e.width);
    else if (key === 'y') box.y = clampStart(percent, e.height);
    else {
      const k = Math.max(0.01, percent) / e[key];
      if (ratioLock) box = { ...box, width: e.width * k, height: e.height * k };
      else box[key] = Math.max(0.01, percent);
      box.width = Math.min(box.width, 100 - box.x);
      box.height = Math.min(box.height, 100 - box.y);
      if (box.x + box.width > 100) box.width -= 1e-9;
      if (box.y + box.height > 100) box.height -= 1e-9;
    }
    commitGeometry(
      patchElements(scene, [e.id], (n) => ({ ...n, ...box })),
      `geom:${e.id}:${key}`,
    );
  };
  const draftKey = (suffix: string) => `${e.id}:${suffix}`;
  const setDraft = (suffix: string) => (v: { text: string; invalid: boolean }) =>
    setJSONDrafts((old) => ({ ...old, [draftKey(suffix)]: v }));
  const interactive = ['button', 'form', 'input', 'select', 'checkbox', 'radio'].includes(e.type);

  return (
    <div className="cv-inspector-body">
      <header className="cv-inspector-head">
        <Icon aria-hidden="true" className="cv-type-icon" />
        <input
          className="cv-name"
          aria-label="图层名称"
          value={e.name ?? ''}
          placeholder={elementLabel({ ...e, name: undefined })}
          maxLength={40}
          disabled={disabled}
          onChange={(event) =>
            commit(renameElement(scene, e.id, event.target.value), `name:${e.id}`)
          }
        />
        <IconButton
          label={e.locked ? '解锁' : '锁定'}
          icon={e.locked ? Lock : LockOpen}
          shortcut="Ctrl+Shift+L"
          pressed={!!e.locked}
          disabled={disabled}
          onClick={() => commit(setFlag(scene, [e.id], 'locked', !e.locked))}
        />
        <IconButton
          label={e.hidden ? '显示' : '隐藏'}
          icon={e.hidden ? EyeOff : Eye}
          shortcut="Ctrl+Shift+H"
          pressed={!!e.hidden}
          disabled={disabled}
          onClick={() => commit(setFlag(scene, [e.id], 'hidden', !e.hidden))}
        />
      </header>
      <p className="cv-kind">
        {e.type === 'frame' && e.html !== undefined ? 'HTML' : componentLabels[e.type]}
        {e.parent_id ? ' · 位于组合内' : ''}
      </p>
      {problem && (
        <p className="cv-problem" role="status">
          <CircleExclamationPoint aria-hidden="true" />
          {problem}
        </p>
      )}
      <Section id="layout" title="对齐与位置">
        {alignRow}
        <div className="cv-grid2">
          <NumberField
            label="X"
            value={(e.x * fw) / 100}
            digits={1}
            disabled={disabled || elementLocked}
            onChange={(v) => setGeometry('x', v)}
          />
          <NumberField
            label="Y"
            value={(e.y * fh) / 100}
            digits={1}
            disabled={disabled || elementLocked}
            onChange={(v) => setGeometry('y', v)}
          />
          <NumberField
            label="W"
            value={(e.width * fw) / 100}
            digits={1}
            min={1}
            disabled={disabled || elementLocked}
            onChange={(v) => setGeometry('width', v)}
          />
          <NumberField
            label="H"
            value={(e.height * fh) / 100}
            digits={1}
            min={1}
            disabled={disabled || elementLocked}
            onChange={(v) => setGeometry('height', v)}
          />
        </div>
        <div className="cv-row">
          <NumberField
            label="↻"
            title="旋转角度"
            value={e.style.rotation ?? 0}
            min={-180}
            max={180}
            digits={1}
            suffix="°"
            disabled={disabled || elementLocked}
            onChange={(v) => commitGeometry(rotateElement(scene, e.id, v), `geom:${e.id}:rotation`)}
          />
          <IconButton
            label="逆时针旋转 90°"
            icon={RotateCcw}
            disabled={disabled || elementLocked}
            onClick={() => commitGeometry(rotateElement(scene, e.id, (e.style.rotation ?? 0) - 90))}
          />
          <IconButton
            label="顺时针旋转 90°"
            icon={RotateCw}
            disabled={disabled || elementLocked}
            onClick={() => commitGeometry(rotateElement(scene, e.id, (e.style.rotation ?? 0) + 90))}
          />
          <IconButton
            label={ratioLock ? '解除比例锁定' : '锁定宽高比'}
            icon={ratioLock ? Link2 : Link2Off}
            pressed={ratioLock}
            onClick={() => setRatioLock(!ratioLock)}
          />
          {e.type === 'group' && (
            <IconButton
              label="解组"
              icon={Ungroup}
              shortcut="Ctrl+Shift+G"
              disabled={disabled}
              onClick={onUngroup}
            />
          )}
        </div>
      </Section>
      <Section id="content" title="内容">
        <div ref={contentRef} className="cv-section-stack">
          {e.type === 'text' ? (
            <RichTextEditor
              key={e.id}
              value={e.rich_text}
              text={e.text ?? ''}
              disabled={disabled}
              style={{
                fontSize: Math.min(e.style.font_size ?? 32, 20),
                color: e.style.color ?? '#ffffff',
                fontWeight: e.style.font_weight,
                textAlign: e.style.align,
              }}
              onChange={(rich_text) =>
                edit({ rich_text, text: richTextPlainText(rich_text) }, `text:${e.id}`)
              }
              onValidityChange={(valid) =>
                setJSONDrafts((old) =>
                  old[draftKey('richtext')]?.invalid === !valid
                    ? old
                    : { ...old, [draftKey('richtext')]: { text: '', invalid: !valid } },
                )
              }
            />
          ) : (
            !noText.has(e.type) && (
              <label className="cv-field">
                <span>文字</span>
                <textarea
                  value={e.text ?? ''}
                  disabled={disabled}
                  onChange={(event) => edit({ text: event.target.value }, `text:${e.id}`)}
                />
              </label>
            )
          )}
          {standalone && e.type === 'web_game' && (
            <>
              <label className="cv-field">
                <span>游戏插槽</span>
                <select
                  aria-label="游戏插槽"
                  value={gameSlot(e.data) ?? '1'}
                  disabled={disabled || elementLocked}
                  onChange={(event) => edit({ data: { slot: event.currentTarget.value } })}
                >
                  {gameSlots.map((slot) => (
                    <option key={slot} value={slot}>
                      插槽 {slot}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="cv-image-picker"
                disabled={disabled || elementLocked}
                onClick={() =>
                  commitGeometry(
                    patchElements(scene, [e.id], (n) => ({
                      ...n,
                      x: region?.x ?? 0,
                      y: region?.y ?? 0,
                      width: region?.width ?? 100,
                      height: region?.height ?? 100,
                      style: { ...n.style, rotation: 0 },
                    })),
                  )
                }
              >
                {e.parent_id ? '铺满组合' : region ? '铺满区域' : '铺满页面'}
              </button>
              <p className="cv-hint">预览或播放时读取本机插槽。画布只保存编号。</p>
            </>
          )}
          {e.type === 'image' && (
            <ImageField
              key={e.id}
              disabled={disabled}
              value={e.url}
              onChange={(url) => edit({ url })}
            />
          )}
          {e.type === 'frame' && (
            <p className="cv-hint">仅显示静态排版。脚本、链接和外部资源会被过滤。</p>
          )}
          {e.type === 'frame' && e.html !== undefined && (
            <label className="cv-field">
              <span>HTML</span>
              <textarea
                aria-label="HTML 内容"
                className="cv-code"
                spellCheck={false}
                value={e.html}
                disabled={disabled}
                onChange={(event) => edit({ html: event.target.value }, `html:${e.id}`)}
              />
            </label>
          )}
          {e.type === 'image' && (
            <Segmented
              label="图片适配"
              value={e.style.image_fit ?? 'contain'}
              disabled={disabled}
              options={[
                { value: 'contain', label: '完整' },
                { value: 'cover', label: '填充' },
                { value: 'fill', label: '拉伸' },
              ]}
              onChange={(image_fit) => edit({ style: { ...e.style, image_fit } })}
            />
          )}
          {e.type === 'icon' && (
            <label className="cv-field">
              <span>图标</span>
              <select
                aria-label="图标"
                value={e.icon ?? ''}
                disabled={disabled}
                onChange={(event) => edit({ icon: event.target.value })}
              >
                {!iconChoices.some(([v]) => v === e.icon) && (
                  <option value={e.icon}>{e.icon}</option>
                )}
                {iconChoices.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {isDesktopWidget(e.type) && (
            <WidgetSettings
              element={e}
              disabled={disabled}
              onChange={(data, coalesce) => edit({ data }, coalesce)}
            />
          )}
          {['shape', 'group'].includes(e.type) && (
            <p className="cv-hint">
              {e.type === 'group'
                ? '组合内的元素随组合一起移动和缩放。'
                : '形状没有内容，可在外观中设置填充、渐变和描边。'}
            </p>
          )}
        </div>
      </Section>
      {typography}
      {appearance}
      {e.type !== 'web_game' && (
        <Section id="data" title="数据绑定" defaultOpen={false}>
          <p className="cv-hint">
            动态字段需由自定义播放器传入。默认播放器只读取组件的静态数据，未提供的字段显示为“不可用”。
          </p>
          {(Object.keys(bindingLabels) as (keyof typeof bindingLabels)[]).map((k) => (
            <label className="cv-field" key={k}>
              <span>{bindingLabels[k]}</span>
              <input
                value={e.bindings?.[k] ?? ''}
                placeholder="api.source.field"
                spellCheck={false}
                disabled={disabled}
                onChange={(event) => {
                  const bindings = { ...e.bindings };
                  if (event.target.value) bindings[k] = event.target.value;
                  else delete bindings[k];
                  edit(
                    { bindings: Object.keys(bindings).length ? bindings : undefined },
                    `bind:${e.id}:${k}`,
                  );
                }}
              />
            </label>
          ))}
          {!['text', 'image', 'icon', 'frame', 'shape', 'time', 'group', 'form', 'button'].includes(
            e.type,
          ) && (
            <JSONField
              label="数据 JSON"
              draft={jsonDrafts[draftKey('data')]}
              setDraft={setDraft('data')}
              value={e.data}
              onChange={(data) => editJSON('data', data)}
            />
          )}
          {e.type === 'table' && (
            <JSONField
              label="列 JSON"
              draft={jsonDrafts[draftKey('columns')]}
              setDraft={setDraft('columns')}
              value={e.columns}
              onChange={(columns) => editJSON('columns', columns)}
            />
          )}
        </Section>
      )}
      {interactive && (
        <Section id="interaction" title="交互">
          <p className="cv-hint">
            按钮和表单需由自定义播放器处理动作。默认播放器不会提交表单或执行命令。
          </p>
          {(e.type === 'button' || e.type === 'form') && (
            <label className="cv-field">
              <span>动作标识</span>
              <input
                value={e.action_id ?? ''}
                spellCheck={false}
                disabled={disabled}
                onChange={(event) => edit({ action_id: event.target.value }, `action:${e.id}`)}
              />
            </label>
          )}
          {(e.type === 'select' || e.type === 'radio') && (
            <JSONField
              label="选项 JSON"
              draft={jsonDrafts[draftKey('options')]}
              setDraft={setDraft('options')}
              value={e.options}
              onChange={(options) => editJSON('options', options)}
            />
          )}
          {['input', 'select', 'checkbox', 'radio'].includes(e.type) && (
            <label className="cv-switch">
              <input
                type="checkbox"
                role="switch"
                checked={!!e.required}
                disabled={disabled}
                onChange={(event) => edit({ required: event.target.checked || undefined })}
              />
              必填
            </label>
          )}
          {e.type === 'input' && (
            <NumberField
              label="最多字数"
              wide
              value={e.max_length ?? 0}
              min={0}
              max={4096}
              disabled={disabled}
              onChange={(v) => edit({ max_length: v || undefined }, `maxlen:${e.id}`)}
            />
          )}
        </Section>
      )}
      {!e.parent_id && (scene.regions ?? []).some((r) => r.page_id === (e.page_id ?? '')) && (
        <Section id="region" title="区域">
          <label className="cv-field">
            <span>所属区域</span>
            <select
              aria-label="所属区域"
              value={e.region_id ?? ''}
              disabled={disabled}
              onChange={(event) =>
                run(() => assignRegion(scene, e.id, event.target.value || undefined, page))
              }
            >
              <option value="">未划分</option>
              {(scene.regions ?? [])
                .filter((r) => r.page_id === (e.page_id ?? ''))
                .map((r) => (
                  <option value={r.id} key={r.id}>
                    {r.kind === 'public' ? '公共 · 锁定' : '个人'}
                  </option>
                ))}
            </select>
          </label>
        </Section>
      )}
    </div>
  );
}

function PagePanel({
  scene,
  page,
  disabled,
  commit,
  run,
  prefs,
  setPrefs,
  onSplitRegions,
  onRemoveRegions,
}: {
  scene: CanvasScene;
  page: PageInfo;
  disabled: boolean;
  commit: (next: CanvasScene, coalesce?: string) => void;
  run: (action: () => CanvasScene, coalesce?: string) => void;
  prefs: EditorPrefs;
  setPrefs: (patch: Partial<EditorPrefs>) => void;
  onSplitRegions: () => void;
  onRemoveRegions: () => void;
}) {
  const preset = pagePresets.find((p) => p.width === page.width && p.height === page.height);
  const regions = (scene.regions ?? []).filter((r) => r.page_id === page.id && page.paged);
  return (
    <div className="cv-inspector-body">
      <header className="cv-inspector-head">
        <strong>{page.paged ? page.name : '画布'}</strong>
        <span className="cv-muted">
          {page.width} × {page.height}
        </span>
      </header>
      <Section id="page" title="页面">
        {page.paged && (
          <label className="cv-field">
            <span>页面名称</span>
            <input
              aria-label="页面名称"
              value={page.name}
              maxLength={40}
              disabled={disabled}
              onChange={(e) =>
                e.target.value.trim() &&
                commit(updatePage(scene, page.id, { name: e.target.value }), `page-name:${page.id}`)
              }
            />
          </label>
        )}
        <label className="cv-field">
          <span>尺寸</span>
          <select
            aria-label="页面尺寸"
            value={preset ? `${preset.width}x${preset.height}` : 'custom'}
            disabled={disabled}
            onChange={(e) => {
              const p = pagePresets.find((v) => `${v.width}x${v.height}` === e.target.value);
              if (p) run(() => updatePage(scene, page.id, { width: p.width, height: p.height }));
            }}
          >
            {pagePresets.map((p) => (
              <option key={p.label} value={`${p.width}x${p.height}`}>
                {p.label}
              </option>
            ))}
            <option value="custom" disabled>
              自定义
            </option>
          </select>
        </label>
        <div className="cv-grid2">
          <NumberField
            label="W"
            value={page.width}
            min={320}
            max={16384}
            disabled={disabled}
            onChange={(width) => run(() => updatePage(scene, page.id, { width }))}
          />
          <NumberField
            label="H"
            value={page.height}
            min={200}
            max={16384}
            disabled={disabled}
            onChange={(height) => run(() => updatePage(scene, page.id, { height }))}
          />
        </div>
        <ColorField
          label="页面背景"
          value={page.background}
          disabled={disabled}
          emptyText="透明"
          onChange={(background) =>
            commit(updatePage(scene, page.id, { background }), `page-bg:${page.id}`)
          }
          onClear={() => commit(updatePage(scene, page.id, { background: null }))}
        />
        <p className="cv-hint">留空可使用透明背景。</p>
      </Section>
      <Section id="regions" title="公共 / 个人区域">
        {regions.length ? (
          <>
            <ul className="cv-region-list">
              {regions.map((r) => (
                <li key={r.id}>
                  <span className={`cv-dot ${r.kind}`} />
                  {r.kind === 'public' ? '公共区域 · 锁定' : '个人区域'}
                  <small>
                    {Math.round(r.width)}% × {Math.round(r.height)}%
                  </small>
                </li>
              ))}
            </ul>
            <button type="button" disabled={disabled} onClick={onRemoveRegions}>
              移除区域划分
            </button>
          </>
        ) : (
          <>
            <p className="cv-hint">左半页为公共区域，右半页为个人区域。元素不能跨越区域边界。</p>
            <button type="button" disabled={disabled} onClick={onSplitRegions}>
              划分公共 / 个人区域
            </button>
          </>
        )}
      </Section>
      <Section id="aids" title="辅助">
        <label className="cv-switch">
          <input
            type="checkbox"
            role="switch"
            checked={prefs.snap}
            onChange={(e) => setPrefs({ snap: e.target.checked })}
          />
          吸附到元素与像素
        </label>
        <label className="cv-switch">
          <input
            type="checkbox"
            role="switch"
            checked={prefs.grid}
            onChange={(e) => setPrefs({ grid: e.target.checked })}
          />
          显示网格并吸附
        </label>
        <NumberField
          label="网格"
          wide
          value={prefs.gridSize}
          min={4}
          max={400}
          suffix="px"
          onChange={(gridSize) => setPrefs({ gridSize })}
        />
        <label className="cv-switch">
          <input
            type="checkbox"
            role="switch"
            checked={prefs.rulers}
            onChange={(e) => setPrefs({ rulers: e.target.checked })}
          />
          显示标尺
        </label>
      </Section>
    </div>
  );
}
