import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { ChevronDown, ChevronRight, X, type LucideIcon } from 'lucide-react';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round = (v: number, digits: number) => {
  const k = 10 ** digits;
  return Math.round(v * k) / k;
};
const format = (v: number, digits: number) => String(round(v, digits));

/** Numeric input with drag-to-scrub label, arrow-key steps and commit on Enter/blur. */
export function NumberField({
  label,
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  step = 1,
  digits = 0,
  suffix,
  disabled,
  placeholder,
  title,
  wide,
}: {
  label: ReactNode;
  value: number | undefined;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  digits?: number;
  suffix?: string;
  disabled?: boolean;
  placeholder?: string;
  title?: string;
  wide?: boolean;
}) {
  const id = useId();
  const shown = value === undefined || !Number.isFinite(value) ? '' : format(value, digits);
  const [text, setText] = useState(shown),
    [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setText(shown);
  }, [shown, editing]);
  const scrub = useRef<{ x: number; start: number; moved: boolean } | null>(null);
  const emit = (v: number) => {
    const next = clamp(round(v, digits), min, max);
    setText(format(next, digits));
    if (next !== value) onChange(next);
  };
  const commit = (raw: string) => {
    const v = Number(raw.trim().replace(/[，,]/g, ''));
    if (!raw.trim() || !Number.isFinite(v)) setText(shown);
    else emit(v);
  };
  const key = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit(event.currentTarget.value);
    } else if (event.key === 'Escape') {
      setText(shown);
      event.currentTarget.blur();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const base = Number(event.currentTarget.value);
      emit(
        (Number.isFinite(base) ? base : (value ?? 0)) +
          (event.key === 'ArrowUp' ? 1 : -1) * step * (event.shiftKey ? 10 : 1),
      );
    }
  };
  const down = (event: PointerEvent<HTMLLabelElement>) => {
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    scrub.current = { x: event.clientX, start: value ?? 0, moved: false };
  };
  const move = (event: PointerEvent<HTMLLabelElement>) => {
    const s = scrub.current;
    if (!s) return;
    const delta = Math.round((event.clientX - s.x) / 2);
    if (!delta && !s.moved) return;
    s.moved = true;
    emit(s.start + delta * step * (event.shiftKey ? 10 : 1));
  };
  const up = (event: PointerEvent<HTMLLabelElement>) => {
    const s = scrub.current;
    scrub.current = null;
    if (s && !s.moved) document.getElementById(id)?.focus();
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  };
  return (
    <div className={`cv-num${wide ? ' wide' : ''}`} title={title}>
      <label
        htmlFor={id}
        className="cv-num-label"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => (scrub.current = null)}
      >
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        value={text}
        placeholder={placeholder}
        disabled={disabled}
        onFocus={(e) => {
          setEditing(true);
          e.currentTarget.select();
        }}
        onBlur={(e) => {
          setEditing(false);
          commit(e.currentTarget.value);
        }}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={key}
      />
      {suffix && <span className="cv-num-suffix">{suffix}</span>}
    </div>
  );
}

const hexPattern = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
export function parseHex(raw: string): string | null {
  const m = raw.trim().match(hexPattern);
  if (!m) return null;
  let v = m[1].toLowerCase();
  if (v.length === 3) v = [...v].map((c) => c + c).join('');
  return '#' + (v.endsWith('ff') && v.length === 8 ? v.slice(0, 6) : v);
}
export const colorAlpha = (value?: string) =>
  value && value.length === 9 ? Math.round((parseInt(value.slice(7), 16) / 255) * 100) : 100;
export function withAlpha(hex6: string, alpha: number): string {
  const a = clamp(Math.round(alpha), 0, 100);
  return a >= 100
    ? hex6.slice(0, 7)
    : hex6.slice(0, 7) +
        Math.round((a / 100) * 255)
          .toString(16)
          .padStart(2, '0');
}

/** Color with alpha. `value` is #RRGGBB or #RRGGBBAA; undefined means unset. */
export function ColorField({
  label,
  value,
  onChange,
  onClear,
  disabled,
  emptyText = '无',
}: {
  label: string;
  value: string | undefined;
  onChange: (value: string) => void;
  onClear?: () => void;
  disabled?: boolean;
  emptyText?: string;
}) {
  const hex6 = value ? value.slice(0, 7) : '#000000';
  const alpha = colorAlpha(value);
  const shown = value ? value.slice(1, 7).toUpperCase() : '';
  const [text, setText] = useState(shown),
    [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setText(shown);
  }, [shown, editing]);
  // Six digits keep the current opacity; eight digits set both.
  const commitText = (raw: string) => {
    const parsed = parseHex(raw);
    if (!parsed) setText(shown);
    else if (parsed.length === 9) onChange(parsed);
    else if (parsed !== hex6 || !value) onChange(withAlpha(parsed, value ? alpha : 100));
  };
  return (
    <div className={`cv-color${value ? '' : ' empty'}`} role="group" aria-label={label}>
      <span className="cv-color-swatch" style={{ '--swatch': value ?? 'transparent' } as never}>
        <input
          type="color"
          aria-label={`${label}取色`}
          value={hex6}
          disabled={disabled}
          onChange={(e) => onChange(withAlpha(e.target.value, value ? alpha : 100))}
        />
      </span>
      <input
        className="cv-color-hex"
        aria-label={`${label}色值`}
        value={text}
        placeholder={emptyText}
        disabled={disabled}
        spellCheck={false}
        maxLength={9}
        title="十六进制颜色，如 2563EB"
        onFocus={(e) => {
          setEditing(true);
          e.currentTarget.select();
        }}
        onBlur={(e) => {
          setEditing(false);
          commitText(e.currentTarget.value);
        }}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commitText(e.currentTarget.value);
        }}
      />
      <NumberField
        label="%"
        title={`${label}不透明度`}
        value={value ? alpha : undefined}
        min={0}
        max={100}
        disabled={disabled || !value}
        onChange={(a) => value && onChange(withAlpha(hex6, a))}
      />
      {onClear && value && (
        <button
          type="button"
          className="cv-mini-btn"
          title={`清除${label}`}
          aria-label={`清除${label}`}
          disabled={disabled}
          onClick={onClear}
        >
          <X aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T | undefined;
  options: { value: T; label: string; icon?: LucideIcon }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="cv-segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.label}
          aria-label={o.label}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.icon ? <o.icon aria-hidden="true" /> : o.label}
        </button>
      ))}
    </div>
  );
}

const sectionKey = 'desktop-canvas.sections';
function readSections(): Record<string, boolean> {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(sectionKey) ?? '{}') ?? {};
  } catch {
    return {};
  }
}
export function Section({
  id,
  title,
  children,
  defaultOpen = true,
  actions,
}: {
  id: string;
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
  actions?: ReactNode;
}) {
  const [open, setOpen] = useState(() => readSections()[id] ?? defaultOpen);
  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem(sectionKey, JSON.stringify({ ...readSections(), [id]: !open }));
    } catch {
      /* storage unavailable */
    }
  };
  return (
    <section className="cv-section" aria-label={title}>
      <header>
        <button type="button" aria-expanded={open} onClick={toggle}>
          {open ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
          {title}
        </button>
        {actions}
      </header>
      {open && <div className="cv-section-body">{children}</div>}
    </section>
  );
}

export function IconButton({
  label,
  icon: Icon,
  shortcut,
  pressed,
  className = '',
  ...rest
}: {
  label: string;
  icon: LucideIcon;
  shortcut?: string;
  pressed?: boolean;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>) {
  return (
    <button
      type="button"
      className={`cv-icon-btn ${className}`.trim()}
      title={shortcut ? `${label}（${shortcut}）` : label}
      aria-label={label}
      aria-pressed={pressed}
      {...rest}
    >
      <Icon aria-hidden="true" />
    </button>
  );
}

export function JSONField({
  label,
  value,
  onChange,
  draft,
  setDraft,
}: {
  label: string;
  value: unknown;
  onChange: (v: unknown) => void;
  draft?: { text: string; invalid: boolean };
  setDraft: (v: { text: string; invalid: boolean }) => void;
}) {
  const serialized = value === undefined ? '' : JSON.stringify(value, null, 2);
  let text = serialized;
  if (draft) {
    if (draft.invalid) text = draft.text;
    else {
      try {
        const parsed = draft.text.trim() ? JSON.parse(draft.text) : undefined;
        if (JSON.stringify(parsed) === JSON.stringify(value)) text = draft.text;
      } catch {
        /* fall back to the serialized value */
      }
    }
  }
  return (
    <label className="cv-field">
      <span>{label}</span>
      <textarea
        spellCheck={false}
        aria-invalid={draft?.invalid || undefined}
        value={text}
        onChange={(e) => {
          const next = e.target.value;
          try {
            const parsed = next.trim() ? JSON.parse(next) : undefined;
            setDraft({ text: next, invalid: false });
            onChange(parsed);
          } catch {
            setDraft({ text: next, invalid: true });
          }
        }}
      />
      {draft?.invalid && <span role="alert">请检查 JSON 语法和当前组件的数据格式</span>}
    </label>
  );
}
