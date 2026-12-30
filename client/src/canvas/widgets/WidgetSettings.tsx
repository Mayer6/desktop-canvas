import type { CanvasElement } from '../scene';
import { ColorField, NumberField } from '../editor/fields';
import { defaultCompanionLines, widgetVariants, type DesktopWidgetType } from './index';

type Data = Record<string, unknown>;

/** Inspector controls for a desktop widget's settings (kept in element.data). */
export function WidgetSettings({
  element,
  disabled,
  onChange,
}: {
  element: CanvasElement;
  disabled: boolean;
  onChange: (data: Data, coalesce?: string) => void;
}) {
  const type = element.type as DesktopWidgetType;
  const data: Data =
    element.data && typeof element.data === 'object' && !Array.isArray(element.data)
      ? (element.data as Data)
      : {};
  const set = (k: string, v: unknown, coalesce?: string) => {
    const next = { ...data };
    if (v === undefined || v === '') delete next[k];
    else next[k] = v;
    onChange(next, coalesce);
  };
  const variants = widgetVariants[type];
  const variantKey = type === 'companion' ? 'character' : 'variant';
  return (
    <div className="cv-section-stack">
      {type !== 'hud_overlay' && type !== 'mode_switch' && (
        <label className="cv-field">
          <span>{type === 'companion' ? '角色' : '样式'}</span>
          <select
            aria-label={type === 'companion' ? '角色' : '组件样式'}
            value={String(data[variantKey] ?? variants[0][0])}
            disabled={disabled}
            onChange={(e) => set(variantKey, e.target.value)}
          >
            {variants.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      {type !== 'companion' && type !== 'mode_switch' && (
        <>
          <label className="inline-check">
            <input
              type="checkbox"
              checked={
                type === 'hud_overlay'
                  ? data.accent === undefined || data.accent === 'mode'
                  : data.accent === 'mode'
              }
              disabled={disabled}
              onChange={(e) =>
                set(
                  'accent',
                  e.target.checked ? 'mode' : type === 'hud_overlay' ? '#3be3ff' : undefined,
                )
              }
            />
            颜色跟随工作 / 娱乐模式
          </label>
          {data.accent !== 'mode' && !(type === 'hud_overlay' && data.accent === undefined) && (
            <ColorField
              label="强调色"
              value={typeof data.accent === 'string' ? data.accent : undefined}
              disabled={disabled}
              onChange={(v) => set('accent', v, `accent:${element.id}`)}
              onClear={() => set('accent', undefined)}
              emptyText="默认"
            />
          )}
        </>
      )}
      {type === 'hud_overlay' && (
        <>
          <label className="inline-check">
            <input
              type="checkbox"
              checked={data.glyphs !== false}
              disabled={disabled}
              onChange={(e) => set('glyphs', e.target.checked ? undefined : false)}
            />
            两侧数据流字符
          </label>
          <p className="cv-hint">
            铺满画面、放在最上层：头盔面罩的弧形边框、角标、扫描光带与模式、时间、系统读数。不拦截鼠标。
          </p>
        </>
      )}
      {type === 'mode_switch' && (
        <>
          <ColorField
            label="工作模式颜色"
            value={typeof data.work_color === 'string' ? data.work_color : '#ff3b3b'}
            disabled={disabled}
            onChange={(v) => set('work_color', v, `wc:${element.id}`)}
          />
          <ColorField
            label="娱乐模式颜色"
            value={typeof data.play_color === 'string' ? data.play_color : '#36c6ff'}
            disabled={disabled}
            onChange={(v) => set('play_color', v, `pc:${element.id}`)}
          />
          <label className="inline-check">
            <input
              type="checkbox"
              checked={data.auto !== false}
              disabled={disabled}
              onChange={(e) => set('auto', e.target.checked ? undefined : false)}
            />
            按时段自动切换
          </label>
          {data.auto !== false && (
            <>
              <NumberField
                label="工作开始（时）"
                value={typeof data.work_start === 'number' ? data.work_start : 8}
                min={0}
                max={24}
                disabled={disabled}
                onChange={(v) => set('work_start', Math.round(v), `ws:${element.id}`)}
              />
              <NumberField
                label="工作结束（时）"
                value={typeof data.work_end === 'number' ? data.work_end : 18}
                min={0}
                max={24}
                disabled={disabled}
                onChange={(v) => set('work_end', Math.round(v), `we:${element.id}`)}
              />
            </>
          )}
          <p className="cv-hint">
            用户点击即可在工作与娱乐之间切换；颜色设为“跟随模式”的组件会随之变色。
          </p>
        </>
      )}
      {type === 'desktop_icons' && (
        <>
          <NumberField
            label="图标大小"
            value={typeof data.size === 'number' ? data.size : 44}
            min={24}
            max={96}
            disabled={disabled}
            onChange={(v) => set('size', v, `size:${element.id}`)}
          />
          <label className="inline-check">
            <input
              type="checkbox"
              checked={data.label !== false}
              disabled={disabled}
              onChange={(e) => set('label', e.target.checked ? undefined : false)}
            />
            显示名称
          </label>
          <p className="cv-hint">编辑器和浏览器显示示例图标。桌面客户端提供的项目因平台而异。</p>
        </>
      )}
      {type === 'system_monitor' && (
        <>
          {data.variant === 'mini' && (
            <label className="cv-field">
              <span>标题</span>
              <input
                value={typeof data.title === 'string' ? data.title : ''}
                maxLength={24}
                disabled={disabled}
                onChange={(e) => set('title', e.target.value, `title:${element.id}`)}
              />
            </label>
          )}
          <p className="cv-hint">桌面客户端显示本机提供的系统指标。编辑器和浏览器使用示例数据。</p>
        </>
      )}
      {type === 'backdrop' && (
        <label className="inline-check">
          <input
            type="checkbox"
            checked={data.motion === 'low'}
            disabled={disabled}
            onChange={(e) => set('motion', e.target.checked ? 'low' : undefined)}
          />
          减少动态（低性能设备）
        </label>
      )}
      {type === 'companion' && (
        <>
          <label className="cv-field">
            <span>名字</span>
            <input
              value={typeof data.name === 'string' ? data.name : ''}
              placeholder="小星"
              maxLength={12}
              disabled={disabled}
              onChange={(e) => set('name', e.target.value, `name:${element.id}`)}
            />
          </label>
          <label className="cv-field">
            <span>点击台词（每行一句）</span>
            <textarea
              value={
                Array.isArray(data.lines)
                  ? (data.lines as string[]).join('\n')
                  : defaultCompanionLines.join('\n')
              }
              disabled={disabled}
              onChange={(e) =>
                set(
                  'lines',
                  e.target.value
                    .split('\n')
                    .map((x) => x.slice(0, 60))
                    .slice(0, 30),
                  `lines:${element.id}`,
                )
              }
            />
          </label>
          <NumberField
            label="休息提醒（分钟，0 关闭）"
            value={typeof data.break_minutes === 'number' ? data.break_minutes : 45}
            min={0}
            max={180}
            disabled={disabled}
            onChange={(v) => set('break_minutes', v, `break:${element.id}`)}
          />
          <NumberField
            label="角色大小"
            value={typeof data.scale === 'number' ? data.scale : 1}
            min={0.5}
            max={1.8}
            step={0.1}
            digits={1}
            disabled={disabled}
            onChange={(v) => set('scale', v, `scale:${element.id}`)}
          />
          <label className="inline-check">
            <input
              type="checkbox"
              checked={data.greet !== false}
              disabled={disabled}
              onChange={(e) => set('greet', e.target.checked ? undefined : false)}
            />
            开机问候
          </label>
          <label className="inline-check">
            <input
              type="checkbox"
              checked={data.system_alerts !== false}
              disabled={disabled}
              onChange={(e) => set('system_alerts', e.target.checked ? undefined : false)}
            />
            电脑状态提示（CPU、内存、磁盘）
          </label>
          <p className="cv-hint">
            角色在自己的框内活动：可点击、双击、拖动、抚摸；在预览模式里可以直接互动。
          </p>
        </>
      )}
    </div>
  );
}
