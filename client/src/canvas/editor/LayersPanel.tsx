import { useRef, useState, type DragEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  CircleExclamationPoint,
  Eye,
  EyeOff,
  Lock,
  LockOpen,
} from 'lucide-react';
import type { CanvasElement, CanvasScene } from '../scene';
import { elementLabel, elementProblem, findElement, pageElements } from './sceneOps';
import { typeIcons } from './insertCatalog';

type Row = { element: CanvasElement; depth: number; children: number };

/** Front-most first, children under their parent (front-most child first). */
function displayRows(scene: CanvasScene, pageID: string, collapsed: Set<string>): Row[] {
  const nodes = pageElements(scene, pageID),
    rows: Row[] = [];
  const walk = (parent: string, depth: number) => {
    const siblings = nodes.filter((e) => (e.parent_id ?? '') === parent).reverse();
    for (const element of siblings) {
      const children = nodes.filter((n) => n.parent_id === element.id).length;
      rows.push({ element, depth, children });
      if (children && !collapsed.has(element.id) && depth < 8) walk(element.id, depth + 1);
    }
  };
  walk('', 0);
  return rows;
}

export function LayersPanel({
  scene,
  pageID,
  selected,
  hover,
  disabled,
  onSelect,
  onHover,
  onFlag,
  onRename,
  onMove,
}: {
  scene: CanvasScene;
  pageID: string;
  selected: string[];
  hover: string | null;
  disabled: boolean;
  onSelect: (ids: string[]) => void;
  onHover: (id: string | null) => void;
  onFlag: (id: string, flag: 'locked' | 'hidden', value: boolean) => void;
  onRename: (id: string, name: string) => void;
  onMove: (id: string, target: string, place: 'above' | 'below') => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set()),
    [renaming, setRenaming] = useState<string | null>(null),
    [drop, setDrop] = useState<{ id: string; place: 'above' | 'below' } | null>(null);
  const dragged = useRef<string | null>(null),
    anchor = useRef<string | null>(null);
  const rows = displayRows(scene, pageID, collapsed);
  if (!rows.length)
    return (
      <p className="cv-empty">
        这一页还没有元素。
        <br />
        从「插入」拖入组件，或直接粘贴文字与图片。
      </p>
    );
  const click = (id: string, event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => {
    if (event.shiftKey && anchor.current) {
      const order = rows.map((r) => r.element.id),
        a = order.indexOf(anchor.current),
        b = order.indexOf(id);
      if (a >= 0 && b >= 0) {
        onSelect(order.slice(Math.min(a, b), Math.max(a, b) + 1));
        return;
      }
    }
    anchor.current = id;
    if (event.ctrlKey || event.metaKey)
      onSelect(selected.includes(id) ? selected.filter((v) => v !== id) : [...selected, id]);
    else onSelect([id]);
  };
  const sibling = (a: string, b: string) => {
    const x = findElement(scene, a),
      y = findElement(scene, b);
    return !!x && !!y && a !== b && (x.parent_id ?? '') === (y.parent_id ?? '');
  };
  const over = (event: DragEvent<HTMLLIElement>, id: string) => {
    if (!dragged.current || !sibling(dragged.current, id)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const rect = event.currentTarget.getBoundingClientRect();
    const place = event.clientY < rect.top + rect.height / 2 ? 'above' : 'below';
    if (drop?.id !== id || drop.place !== place) setDrop({ id, place });
  };
  return (
    <ul className="cv-layers" aria-label="图层列表" onPointerLeave={() => onHover(null)}>
      {rows.map(({ element: e, depth, children }) => {
        const Icon = typeIcons[e.type],
          isSelected = selected.includes(e.id),
          problem = elementProblem(e);
        return (
          <li
            key={e.id}
            className={[
              'cv-layer',
              isSelected ? 'selected' : '',
              hover === e.id ? 'hovered' : '',
              e.hidden ? 'is-hidden' : '',
              e.locked ? 'is-locked' : '',
              drop?.id === e.id ? `drop-${drop.place}` : '',
            ].join(' ')}
            style={{ paddingLeft: 4 + depth * 14 }}
            draggable={!disabled && renaming !== e.id}
            onPointerEnter={() => onHover(e.id)}
            onDragStart={(event) => {
              dragged.current = e.id;
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', e.id);
            }}
            onDragOver={(event) => over(event, e.id)}
            onDragLeave={() => drop?.id === e.id && setDrop(null)}
            onDrop={(event) => {
              event.preventDefault();
              if (dragged.current && drop) onMove(dragged.current, drop.id, drop.place);
              dragged.current = null;
              setDrop(null);
            }}
            onDragEnd={() => {
              dragged.current = null;
              setDrop(null);
            }}
          >
            {children ? (
              <button
                type="button"
                className="cv-twisty"
                aria-label={collapsed.has(e.id) ? '展开' : '折叠'}
                aria-expanded={!collapsed.has(e.id)}
                onClick={() => {
                  const next = new Set(collapsed);
                  if (next.has(e.id)) next.delete(e.id);
                  else next.add(e.id);
                  setCollapsed(next);
                }}
              >
                {collapsed.has(e.id) ? (
                  <ChevronRight aria-hidden="true" />
                ) : (
                  <ChevronDown aria-hidden="true" />
                )}
              </button>
            ) : (
              <span className="cv-twisty" />
            )}
            {renaming === e.id ? (
              <input
                className="cv-layer-rename"
                aria-label="图层名称"
                defaultValue={e.name ?? ''}
                placeholder={elementLabel({ ...e, name: undefined })}
                maxLength={40}
                autoFocus
                onBlur={(event) => {
                  onRename(e.id, event.currentTarget.value);
                  setRenaming(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur();
                  if (event.key === 'Escape') setRenaming(null);
                }}
              />
            ) : (
              <button
                type="button"
                className="cv-layer-main"
                aria-pressed={isSelected}
                title="单击选择，双击重命名，拖动调整层级"
                onClick={(event) => click(e.id, event)}
                onDoubleClick={() => !disabled && setRenaming(e.id)}
              >
                <Icon aria-hidden="true" />
                <span>{elementLabel(e)}</span>
              </button>
            )}
            {problem && (
              <span className="cv-layer-problem" title={problem}>
                <CircleExclamationPoint aria-label={problem} />
              </span>
            )}
            <button
              type="button"
              className={`cv-layer-flag${e.locked ? ' on' : ''}`}
              aria-label={e.locked ? `解锁 ${elementLabel(e)}` : `锁定 ${elementLabel(e)}`}
              aria-pressed={!!e.locked}
              title={e.locked ? '解锁' : '锁定'}
              disabled={disabled}
              onClick={() => onFlag(e.id, 'locked', !e.locked)}
            >
              {e.locked ? <Lock aria-hidden="true" /> : <LockOpen aria-hidden="true" />}
            </button>
            <button
              type="button"
              className={`cv-layer-flag${e.hidden ? ' on' : ''}`}
              aria-label={e.hidden ? `显示 ${elementLabel(e)}` : `隐藏 ${elementLabel(e)}`}
              aria-pressed={!!e.hidden}
              title={e.hidden ? '显示' : '隐藏'}
              disabled={disabled}
              onClick={() => onFlag(e.id, 'hidden', !e.hidden)}
            >
              {e.hidden ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
