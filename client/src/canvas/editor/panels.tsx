import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, FilePlus2, Search, Trash2 } from 'lucide-react';
import type { CanvasScene } from '../scene';
import { catalog, catalogMime, insertLabel, type CatalogItem } from './insertCatalog';
import { elementLimit, pageElements } from './sceneOps';
import { rulerTicks, type Size, type View } from './viewport';
import { IconButton } from './fields';

export function InsertPanel({
  disabled,
  full,
  onInsert,
}: {
  disabled: boolean;
  full: boolean;
  onInsert: (item: CatalogItem) => void;
}) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const sections = catalog
    .map((s) => ({
      ...s,
      items: s.items.filter(
        (i) =>
          !q ||
          i.label.toLowerCase().includes(q) ||
          i.keywords.toLowerCase().includes(q) ||
          i.type.includes(q) ||
          s.label.includes(q),
      ),
    }))
    .filter((s) => s.items.length);
  return (
    <div className="cv-insert">
      <label className="cv-search">
        <Search aria-hidden="true" />
        <input
          type="search"
          aria-label="搜索组件"
          placeholder="搜索组件，如 标题、图片、按钮"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {full && <p className="cv-note">已达 {elementLimit} 个元素上限</p>}
      <p className="cv-hint">单击放到画面中央，或拖到画布上的任意位置。</p>
      {sections.map((section) => (
        <section key={section.label} aria-label={section.label}>
          <h3>{section.label}</h3>
          <div className="cv-insert-grid">
            {section.items.map((item) => (
              <button
                type="button"
                key={item.key}
                title={`${insertLabel(item)}（单击或拖到画布）`}
                aria-label={insertLabel(item)}
                disabled={disabled || full}
                draggable={!disabled && !full}
                onDragStart={(e) => {
                  e.dataTransfer.setData(catalogMime, item.key);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => onInsert(item)}
              >
                <item.icon aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
      {!sections.length && <p className="cv-empty">没有匹配的组件</p>}
    </div>
  );
}

export function PagesPanel({
  scene,
  disabled,
  onSelect,
  onAdd,
  onDuplicate,
  onDelete,
  onRename,
  onMove,
}: {
  scene: CanvasScene;
  disabled: boolean;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const pages = scene.pages?.length
    ? scene.pages
    : [{ id: '', name: '页面 1', width: 1920, height: 1080 }];
  const full = (scene.pages?.length ?? 0) >= 32;
  return (
    <div className="cv-pages">
      <div className="cv-pages-head">
        <span>{pages.length} 个页面</span>
        <IconButton label="添加页面" icon={FilePlus2} disabled={disabled || full} onClick={onAdd} />
      </div>
      <ul aria-label="页面列表">
        {pages.map((p, i) => {
          const current = (scene.active_page_id ?? '') === p.id;
          const count = pageElements(scene, p.id).length;
          return (
            <li key={p.id || 'single'} className={current ? 'current' : ''}>
              {renaming === p.id ? (
                <input
                  aria-label="页面名称"
                  defaultValue={p.name}
                  maxLength={40}
                  autoFocus
                  onBlur={(e) => {
                    if (e.currentTarget.value.trim()) onRename(p.id, e.currentTarget.value.trim());
                    setRenaming(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') setRenaming(null);
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="cv-page-main"
                  aria-current={current ? 'page' : undefined}
                  title="单击切换，双击重命名"
                  onClick={() => onSelect(p.id)}
                  onDoubleClick={() => !disabled && scene.pages?.length && setRenaming(p.id)}
                >
                  <span
                    className="cv-page-thumb"
                    style={{ aspectRatio: `${p.width}/${p.height}` }}
                  />
                  <span className="cv-page-text">
                    <strong>{p.name}</strong>
                    <small>
                      {p.width} × {p.height} · {count} 个元素
                    </small>
                  </span>
                </button>
              )}
              {!!scene.pages?.length && (
                <span className="cv-page-actions">
                  <IconButton
                    label="上移页面"
                    icon={ArrowUp}
                    disabled={disabled || i === 0}
                    onClick={() => onMove(p.id, -1)}
                  />
                  <IconButton
                    label="下移页面"
                    icon={ArrowDown}
                    disabled={disabled || i === pages.length - 1}
                    onClick={() => onMove(p.id, 1)}
                  />
                  <IconButton
                    label="复制页面"
                    icon={Copy}
                    disabled={disabled || full}
                    onClick={() => onDuplicate(p.id)}
                  />
                  <IconButton
                    label="删除页面"
                    icon={Trash2}
                    disabled={disabled || pages.length < 2}
                    onClick={() => onDelete(p.id)}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="cv-hint">多页面画布在设备上可切换浏览；每页都可单独设置尺寸、背景与区域。</p>
    </div>
  );
}

/** Horizontal and vertical rulers in page pixels, with the selection extent marked. */
export function Rulers({
  view,
  size,
  mark,
}: {
  view: View;
  size: Size;
  mark?: { x: number; y: number; width: number; height: number } | null;
}) {
  const top = rulerTicks(view.x, view.zoom, size.width),
    left = rulerTicks(view.y, view.zoom, size.height);
  return (
    <>
      <svg className="cv-ruler top" width={size.width} height={20} aria-hidden="true">
        {mark && (
          <rect
            className="cv-ruler-mark"
            x={view.x + mark.x * view.zoom}
            y={0}
            width={Math.max(1, mark.width * view.zoom)}
            height={20}
          />
        )}
        {top.map((t) => (
          <g key={t.value}>
            <line x1={t.position} x2={t.position} y1={t.major ? 8 : 15} y2={20} />
            {t.major && (
              <text x={t.position + 3} y={10}>
                {t.value}
              </text>
            )}
          </g>
        ))}
      </svg>
      <svg className="cv-ruler left" width={20} height={size.height} aria-hidden="true">
        {mark && (
          <rect
            className="cv-ruler-mark"
            x={0}
            y={view.y + mark.y * view.zoom}
            width={20}
            height={Math.max(1, mark.height * view.zoom)}
          />
        )}
        {left.map((t) => (
          <g key={t.value}>
            <line y1={t.position} y2={t.position} x1={t.major ? 8 : 15} x2={20} />
            {t.major && (
              <text x={10} y={t.position + 3} transform={`rotate(-90 10 ${t.position + 3})`}>
                {t.value}
              </text>
            )}
          </g>
        ))}
      </svg>
      <span className="cv-ruler-corner" aria-hidden="true" />
    </>
  );
}

export type MenuItem =
  | {
      label: string;
      shortcut?: string;
      disabled?: boolean;
      danger?: boolean;
      checked?: boolean;
      onSelect: () => void;
    }
  | 'separator';

export function Menu({
  x,
  y,
  items,
  label,
  onClose,
}: {
  x: number;
  y: number;
  items: MenuItem[];
  label: string;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });
  useEffect(() => {
    const el = root.current;
    if (el) {
      const r = el.getBoundingClientRect();
      setPosition({
        left: Math.max(4, Math.min(x, window.innerWidth - r.width - 4)),
        top: Math.max(4, Math.min(y, window.innerHeight - r.height - 4)),
      });
      el.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
    }
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', key, true);
    window.addEventListener('blur', onClose);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', onClose);
    };
  }, [x, y, onClose]);
  return (
    <div
      ref={root}
      className="cv-menu"
      role="menu"
      aria-label={label}
      style={{ left: position.left, top: position.top }}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
        e.preventDefault();
        const buttons = [
          ...(root.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? []),
        ];
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        buttons[(i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
      }}
    >
      {items.map((item, i) =>
        item === 'separator' ? (
          <hr key={i} />
        ) : (
          <button
            key={item.label}
            type="button"
            role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
            aria-checked={item.checked}
            className={item.danger ? 'danger' : ''}
            disabled={item.disabled}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
          >
            <span className="cv-menu-check">{item.checked ? '✓' : ''}</span>
            <span>{item.label}</span>
            {item.shortcut && <kbd>{item.shortcut}</kbd>}
          </button>
        ),
      )}
    </div>
  );
}

export const shortcutGroups: { title: string; items: [string, string][] }[] = [
  {
    title: '工具与视图',
    items: [
      ['V', '选择'],
      ['H 或 按住空格', '抓手平移'],
      ['滚轮 / Shift+滚轮', '上下 / 左右平移'],
      ['Ctrl+滚轮', '以指针为中心缩放'],
      ['Ctrl+= / Ctrl+-', '放大 / 缩小'],
      ['Shift+1 或 Ctrl+0', '适合窗口'],
      ['Shift+0 或 Ctrl+1', '缩放到 100%'],
      ['Shift+2', '缩放到所选'],
    ],
  },
  {
    title: '选择',
    items: [
      ['单击 / Shift+单击', '选择 / 加选'],
      ['拖动空白处', '框选'],
      ['Ctrl+单击', '直接选中组合内的元素'],
      ['双击组合', '进入组合'],
      ['Ctrl+A', '全选本页'],
      ['Enter', '编辑文字 · 选中组合内元素'],
      ['Shift+Enter', '选择父组合'],
      ['Esc', '取消选择'],
    ],
  },
  {
    title: '编辑',
    items: [
      ['双击文字', '在画布上直接改字（Ctrl+Enter 完成）'],
      ['方向键 / Shift+方向键', '移动 1 / 10 像素'],
      ['拖动时按 Shift', '锁定水平或垂直方向 · 缩放保持比例'],
      ['拖动时按 Alt', '复制并拖动 · 以中心缩放'],
      ['拖动时按 Ctrl', '暂停吸附'],
      ['Ctrl+C / X / V', '复制 / 剪切 / 粘贴'],
      ['Ctrl+D', '创建副本'],
      ['Delete', '删除'],
      ['Ctrl+G / Ctrl+Shift+G', '组合 / 解组'],
      ['Ctrl+] / Ctrl+[', '上移 / 下移一层'],
      ['Ctrl+Shift+] / [', '置于顶层 / 底层'],
      ['Ctrl+Shift+L / H', '锁定 / 隐藏'],
      ['Ctrl+Z / Ctrl+Y', '撤销 / 重做'],
      ['T / R / O', '插入文字 / 矩形 / 圆形'],
    ],
  },
];

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus(), []);
  return (
    <div
      className="cv-dialog-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="cv-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="快捷键"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
        }}
      >
        <header>
          <strong>快捷键与操作</strong>
          <button ref={close} type="button" onClick={onClose}>
            关闭
          </button>
        </header>
        <div className="cv-shortcuts">
          {shortcutGroups.map((g) => (
            <section key={g.title}>
              <h3>{g.title}</h3>
              <dl>
                {g.items.map(([keys, action]) => (
                  <div key={keys}>
                    <dt>
                      <kbd>{keys}</kbd>
                    </dt>
                    <dd>{action}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
