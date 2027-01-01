import { Gamepad2 } from 'lucide-react';
import { standalone } from '../edition';
import { GameFrame } from '../GameFrame';
import { gameSlot } from './gameSlot';
import { DesktopWidget } from './widgets';
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { desktopBridge } from './widgets/bus';
import { existingSceneVariables } from './externalVariables';
import { isCanvasImage } from './image';
import { CalendarComponent } from './CalendarComponent';
import { RichTextView } from './RichTextView';
import {
  canvasFontStacks,
  canvasBoundColor,
  canvasBoundValue,
  canvasTemplate,
  canvasText,
  canvasVariable,
  unavailableCanvasValue,
  type CanvasElement,
  type CanvasEvent,
  type CanvasScene,
  type CanvasVariables,
} from './scene';

function CanvasControl({
  node,
  value,
  label,
  enabled,
}: {
  node: CanvasElement;
  value: unknown;
  label: string;
  enabled: boolean;
}) {
  const initial = typeof value === 'string' || typeof value === 'boolean' ? value : '';
  const [current, setCurrent] = useState(initial);
  // Only an actual authoritative value change replaces unsent local input.
  useEffect(() => setCurrent(initial), [initial, node.id]);
  const common = {
    name: node.id,
    'aria-label': label,
    disabled: !enabled,
    required: node.required,
    style: { font: 'inherit', boxSizing: 'border-box' as const },
  };
  if (node.type === 'checkbox')
    return (
      <label>
        <input
          {...common}
          type="checkbox"
          checked={current === true}
          onChange={(e) => setCurrent(e.target.checked)}
        />
        {label}
      </label>
    );
  if (node.type === 'select')
    return (
      <select
        {...common}
        style={{ ...common.style, width: '100%', height: '100%' }}
        value={typeof current === 'string' ? current : ''}
        onChange={(e) => setCurrent(e.target.value)}
      >
        <option value="">请选择</option>
        {node.options?.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  if (node.type === 'radio')
    return (
      <fieldset disabled={!enabled}>
        <legend>{label}</legend>
        {node.options?.map((o) => (
          <label key={o.value}>
            <input
              {...common}
              type="radio"
              value={o.value}
              checked={current === o.value}
              onChange={() => setCurrent(o.value)}
            />
            {o.label}
          </label>
        ))}
      </fieldset>
    );
  return (
    <input
      {...common}
      style={{ ...common.style, width: '100%', height: '100%' }}
      maxLength={node.max_length || 4096}
      value={typeof current === 'string' ? current : ''}
      onChange={(e) => setCurrent(e.target.value)}
    />
  );
}

// Buttons fill their element and take its typography, so the designed box is
// what devices show; without a fill of their own they keep a light surface.
function fill(node: CanvasElement): CSSProperties {
  const painted = Boolean(node.style.background || node.style.gradient);
  return {
    width: '100%',
    height: '100%',
    margin: 0,
    padding: 0,
    border: 0,
    borderRadius: 'inherit',
    font: 'inherit',
    color: 'inherit',
    textAlign: 'inherit',
    letterSpacing: 'inherit',
    background: painted ? 'transparent' : '#ffffff24',
    cursor: 'inherit',
  };
}

// A single renderer intended for both the editor preview and the packaged WebView
// entry point. It has no API client, credential access or device execution tools.
export function SceneRenderer({
  scene,
  variables: projected = {},
  interactive = false,
  onEvent,
  now: fixedNow,
  pageID,
  onReady,
}: {
  scene: CanvasScene;
  variables?: CanvasVariables;
  interactive?: boolean;
  onEvent?: (event: CanvasEvent) => void;
  now?: number;
  pageID?: string;
  onReady?: () => void;
}) {
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    if (fixedNow !== undefined) return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [fixedNow]);
  const now = fixedNow ?? clock;
  const variables = existingSceneVariables(projected, now);
  const [currentPage, setCurrentPage] = useState(
    scene.active_page_id ?? scene.pages?.[0]?.id ?? '',
  );
  const activePage =
    pageID ??
    (scene.pages?.some((p) => p.id === currentPage) ? currentPage : (scene.active_page_id ?? ''));
  const page = scene.pages?.find((p) => p.id === activePage);
  const host = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const measure = () => setViewport({ width: el.clientWidth, height: el.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const scale =
    page && viewport.width && viewport.height
      ? Math.min(viewport.width / page.width, viewport.height / page.height)
      : 1;
  useEffect(() => {
    onReady?.();
  }, [scene, onReady]);
  if (scene.version !== 1 || scene.elements.length > 200)
    return <div role="status">画布版本不可用</div>;
  const children = (parent = ''): CanvasElement[] =>
    scene.elements.filter(
      (e) => (e.parent_id ?? '') === parent && (e.page_id ?? '') === activePage,
    );
  const allowed = interactive && Boolean(onEvent);
  const emit = (
    node: CanvasElement,
    kind: CanvasEvent['kind'],
    input: CanvasEvent['input'] = {},
  ) => {
    if (allowed && node.action_id)
      onEvent?.({ kind, element_id: node.id, action_id: node.action_id, input });
  };
  const submit = (event: FormEvent<HTMLFormElement>, node: CanvasElement) => {
    event.preventDefault();
    if (!allowed) return;
    const input: Record<string, string | boolean> = Object.create(null);
    for (const control of [...event.currentTarget.elements] as Array<
      HTMLInputElement | HTMLSelectElement
    >) {
      if (!control.name || control.disabled || !['INPUT', 'SELECT'].includes(control.tagName))
        continue;
      if (control.type === 'radio' && !(control as HTMLInputElement).checked) continue;
      input[control.name] =
        control.type === 'checkbox' ? (control as HTMLInputElement).checked : control.value;
    }
    emit(node, 'submit', input);
  };
  function render(node: CanvasElement, ancestors: string[] = []): React.ReactNode {
    if (ancestors.includes(node.id) || ancestors.length > 8)
      return <div key={node.id}>画布层级不可用</div>;
    if (node.hidden) return null;
    const bound = (key: Parameters<typeof canvasBoundValue>[1], fallback: unknown) =>
      canvasBoundValue(node, key, variables, now, fallback);
    const visibility = bound('visible', true);
    if (visibility === false) return null;
    const text = canvasText(bound('text', canvasTemplate(node.text ?? '', variables, now)));
    const value = bound('value', node.data);
    const data = bound('rows', node.data);
    const rows = Array.isArray(data) ? data.slice(0, 100) : undefined;
    const style: CSSProperties = {
      position: 'absolute',
      left: `${node.x}%`,
      top: `${node.y}%`,
      width: `${node.width}%`,
      height: `${node.height}%`,
      boxSizing: 'border-box',
      overflow: 'hidden',
      whiteSpace: 'pre-wrap',
      fontSize: node.style.font_size || 32,
      fontWeight: node.style.font_weight || 400,
      color: canvasBoundColor(bound('color', node.style.color)),
      backgroundColor: canvasBoundColor(bound('background', node.style.background)),
      borderColor: canvasBoundColor(node.style.border_color),
      borderWidth: node.style.border_width || 0,
      borderStyle: node.style.border_style || 'solid',
      borderRadius: node.style.radius || 0,
      padding: node.style.padding || 0,
      gap: node.style.gap || 0,
      opacity: node.style.opacity ?? 1,
      transform: node.style.rotation ? `rotate(${node.style.rotation}deg)` : undefined,
      transformOrigin: 'center',
      textAlign: node.style.align || 'left',
      fontFamily: canvasFontStacks[node.style.font_family ?? ''],
      fontStyle: node.style.italic ? 'italic' : undefined,
      lineHeight: node.style.line_height || undefined,
      letterSpacing: node.style.letter_spacing || undefined,
    };
    const { shadow, gradient, backdrop_blur: blur } = node.style;
    if (shadow && canvasBoundColor(shadow.color))
      style.filter = `drop-shadow(${shadow.x}px ${shadow.y}px ${shadow.blur}px ${shadow.color})`;
    if (gradient && canvasBoundColor(gradient.from) && canvasBoundColor(gradient.to))
      style.backgroundImage = `linear-gradient(${gradient.angle}deg, ${gradient.from}, ${gradient.to})`;
    if (blur) style.backdropFilter = style.WebkitBackdropFilter = `blur(${blur}px)`;
    const label = text || node.id;
    const nested = () => children(node.id).map((child) => render(child, [...ancestors, node.id]));
    let body: React.ReactNode;
    const unavailable = Object.values(node.bindings ?? {}).some(
      (path) => canvasVariable(variables, path, now) === undefined,
    );
    if (visibility === undefined || unavailable) body = unavailableCanvasValue;
    else
      switch (node.type) {
        case 'memo':
          body = <section aria-label={label}>{canvasText(value ?? text)}</section>;
          break;
        case 'holiday':
        case 'transcript':
          body = <section aria-label={label}>{canvasText(value)}</section>;
          break;
        case 'todo':
        case 'class_schedule':
          body = rows ? (
            <section aria-label={label}>
              <strong>{text}</strong>
              <ul>
                {rows.map((row, i) => (
                  <li key={i}>{canvasText(row)}</li>
                ))}
              </ul>
            </section>
          ) : (
            unavailableCanvasValue
          );
          break;
        case 'calendar':
          body = <CalendarComponent now={now} rows={rows} label={label} />;
          break;
        case 'focus':
        case 'ai_progress':
          body =
            typeof value === 'number' && Number.isFinite(value) ? (
              <section aria-label={label}>
                <strong>{text}</strong>
                <progress max={100} value={Math.max(0, Math.min(100, value))} />
              </section>
            ) : (
              unavailableCanvasValue
            );
          break;
        case 'desktop_icons':
        case 'system_monitor':
        case 'backdrop':
        case 'companion':
        case 'hud_overlay':
        case 'mode_switch':
          style.overflow = 'visible';
          // Display-only widgets never take input, so a full-screen visor or
          // gauge does not cover the icons and controls underneath it.
          if (
            node.type === 'hud_overlay' ||
            node.type === 'system_monitor' ||
            node.type === 'backdrop'
          )
            style.pointerEvents = 'none';
          body = (
            <DesktopWidget
              type={node.type}
              data={node.data}
              live={interactive && Boolean(desktopBridge())}
              interactive={interactive}
            />
          );
          break;
        case 'group':
          body = nested();
          break;
        case 'form':
          return (
            <form
              key={node.id}
              style={style}
              data-canvas-element={node.id}
              aria-label={label}
              onSubmit={(e) => submit(e, node)}
            >
              {nested()}
              <button
                type="submit"
                disabled={!allowed}
                style={{ position: 'absolute', right: 8, bottom: 8 }}
              >
                提交
              </button>
            </form>
          );
        case 'text':
          body = node.rich_text ? (
            <RichTextView
              document={node.rich_text}
              variables={variables}
              now={now}
              overrideText={node.bindings?.text ? text : undefined}
            />
          ) : (
            text
          );
          break;
        case 'shape':
          body = null;
          break;
        case 'image':
          body = isCanvasImage(node.url) ? (
            <img
              src={node.url}
              alt={node.name || label}
              draggable={false}
              style={{
                width: '100%',
                height: '100%',
                display: 'block',
                objectFit: node.style.image_fit ?? 'contain',
              }}
            />
          ) : (
            unavailableCanvasValue
          );
          break;
        case 'web_game': {
          const slot = gameSlot(node.data);
          body =
            standalone && interactive && slot ? (
              <GameFrame slot={slot} />
            ) : (
              <div
                role="img"
                aria-label={'网页游戏 · 插槽 ' + (slot ?? '—')}
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'grid',
                  placeContent: 'center',
                  justifyItems: 'center',
                  gap: '0.55em',
                  background: 'radial-gradient(ellipse at 50% 30%, #263d68, #101928 80%)',
                  boxShadow: 'inset 0 0 0 2px #7db0ff66',
                  color: '#e5f1ff',
                  font: '500 24px system-ui,sans-serif',
                }}
              >
                <Gamepad2 size={56} strokeWidth={1.6} aria-hidden="true" />
                <strong>网页游戏 · 插槽 {slot ?? '—'}</strong>
                <small>{standalone ? '预览时加载' : '仅单机版可用'}</small>
              </div>
            );
          break;
        }
        case 'frame':
          body = node.html ? (
            <iframe
              title={node.name || label}
              sandbox=""
              srcDoc={sandboxedCanvasHTML(node.html)}
              referrerPolicy="no-referrer"
              allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'"
              style={{
                width: '100%',
                height: '100%',
                border: 0,
                pointerEvents: interactive ? 'auto' : 'none',
              }}
            />
          ) : (
            unavailableCanvasValue
          );
          break;
        case 'icon': {
          const icons: Record<string, string> = {
            info: 'ⓘ',
            warning: '⚠',
            check: '✓',
            computer: '▣',
            clock: '◷',
          };
          body = Object.hasOwn(icons, node.icon ?? '') ? icons[node.icon!] : unavailableCanvasValue;
          break;
        }
        case 'time':
          body = (
            <time dateTime={new Date(now).toISOString()}>
              {new Date(now).toLocaleString('zh-CN', { hour12: false, timeZone: 'UTC' })} UTC
            </time>
          );
          break;
        case 'metric':
          body = (
            <>
              <span>{text}</span>
              <strong>{canvasText(value)}</strong>
            </>
          );
          break;
        case 'progress':
          body =
            typeof value === 'number' && Number.isFinite(value) ? (
              <progress aria-label={label} max={100} value={Math.max(0, Math.min(100, value))} />
            ) : (
              unavailableCanvasValue
            );
          break;
        case 'list':
          body = rows ? (
            <ul>
              {rows.map((row, i) => (
                <li key={i}>{canvasText(row)}</li>
              ))}
            </ul>
          ) : (
            unavailableCanvasValue
          );
          break;
        case 'table':
          body = rows ? (
            <table>
              <thead>
                <tr>
                  {node.columns?.map((c) => (
                    <th key={c.field}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i}>
                    {node.columns?.map((c) => (
                      <td key={c.field}>
                        {canvasText(
                          row && typeof row === 'object' && Object.hasOwn(row, c.field)
                            ? row[c.field]
                            : undefined,
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            unavailableCanvasValue
          );
          break;
        case 'chart': {
          const points = rows?.filter(
            (v): v is { label: string; value: number } =>
              v &&
              typeof v === 'object' &&
              typeof v.label === 'string' &&
              typeof v.value === 'number' &&
              Number.isFinite(v.value) &&
              v.value >= 0,
          );
          const max = Math.max(1, ...(points ?? []).map((v) => v.value));
          body = points?.length ? (
            <div role="img" aria-label={label}>
              {points.map((p, i) => (
                <div key={i}>
                  {p.label}
                  <span
                    style={{
                      display: 'block',
                      height: 12,
                      width: `${(p.value / max) * 100}%`,
                      background: 'currentColor',
                    }}
                  />
                  {p.value}
                </div>
              ))}
            </div>
          ) : (
            unavailableCanvasValue
          );
          break;
        }
        case 'button':
          body = (
            <button
              type="button"
              disabled={!allowed}
              onClick={() => emit(node, 'click')}
              style={fill(node)}
            >
              {label}
            </button>
          );
          break;
        case 'input':
        case 'select':
        case 'checkbox':
        case 'radio':
          body = <CanvasControl node={node} value={value} label={label} enabled={allowed} />;
          break;
        default:
          body = unavailableCanvasValue;
      }
    return (
      <div key={node.id} data-canvas-element={node.id} style={style}>
        {body}
      </div>
    );
  }
  return (
    <div
      ref={host}
      className="canvas-scene"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: 'transparent',
        pointerEvents: interactive ? 'auto' : 'none',
      }}
    >
      <div
        data-canvas-page={activePage}
        style={
          page
            ? {
                position: 'absolute',
                width: page.width,
                height: page.height,
                left: (viewport.width - page.width * scale) / 2,
                top: (viewport.height - page.height * scale) / 2,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
                background: canvasBoundColor(page.background),
              }
            : { position: 'relative', width: '100%', height: '100%' }
        }
      >
        {children().map((e) => render(e))}
      </div>
      {scene.pages && scene.pages.length > 1 && pageID === undefined && (
        <nav aria-label="画布页面" style={{ position: 'absolute', right: 8, bottom: 8 }}>
          {scene.pages.map((p) => (
            <button
              type="button"
              key={p.id}
              aria-current={p.id === activePage ? 'page' : undefined}
              onClick={() => setCurrentPage(p.id)}
            >
              {p.name}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

// Inert template parsing and an allowlist remove scripts, URLs, event handlers,
// forms, embedded browsing contexts and device/parent bridges before srcdoc.
export function sandboxedCanvasHTML(markup: string): string {
  const csp =
    "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src 'none'; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";
  let safe = markup.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  if (typeof document !== 'undefined') {
    const template = document.createElement('template');
    template.innerHTML = markup;
    const tags = new Set(
      'div span p br hr h1 h2 h3 h4 h5 h6 strong b em i u s small sub sup ul ol li table thead tbody tfoot tr th td pre code blockquote section article header footer main'.split(
        ' ',
      ),
    );
    const styles = new Set(
      'color background-color font-size font-family font-weight font-style text-decoration text-align line-height letter-spacing white-space display width height min-width min-height max-width max-height margin padding border border-radius border-color border-width border-style gap grid-template-columns flex-direction align-items justify-content opacity'.split(
        ' ',
      ),
    );
    const output = document.createElement('div');
    let remaining = 4000;
    const copy = (source: Node, parent: HTMLElement, depth = 0) => {
      if (depth > 32 || remaining-- <= 0) return;
      if (source.nodeType === 3) {
        parent.append(document.createTextNode(source.textContent ?? ''));
        return;
      }
      if (!(source instanceof HTMLElement) || !tags.has(source.localName)) return;
      const target = document.createElement(source.localName);
      for (const key of Array.from(source.style)) {
        const value = source.style.getPropertyValue(key);
        if (styles.has(key) && !/url|expression|@|\\/i.test(value))
          target.style.setProperty(key, value);
      }
      for (const child of Array.from(source.childNodes)) copy(child, target, depth + 1);
      parent.append(target);
    };
    for (const child of Array.from(template.content.childNodes)) copy(child, output);
    safe = output.innerHTML;
  }
  return (
    '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
    csp +
    '"><meta name="referrer" content="no-referrer"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}*{box-sizing:border-box}</style></head><body>' +
    safe +
    '</body></html>'
  );
}
