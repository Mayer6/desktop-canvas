import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { CanvasElement } from '../scene';
import { canvasFontStacks } from '../scene';

/**
 * Text edited directly on the canvas, drawn over the element at the current zoom.
 * Enter adds a line (Ctrl+Enter or clicking away finishes); Esc cancels.
 */
export function InlineText({
  element,
  initial,
  box,
  zoom,
  onCommit,
  onCancel,
}: {
  element: CanvasElement;
  initial: string;
  box: CSSProperties;
  zoom: number;
  onCommit: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const area = useRef<HTMLTextAreaElement>(null),
    done = useRef(false);
  useEffect(() => {
    area.current?.focus();
    area.current?.select();
  }, []);
  const finish = (cancel = false) => {
    if (done.current) return;
    done.current = true;
    if (cancel) onCancel();
    else onCommit(text);
  };
  const s = element.style,
    block = element.rich_text?.blocks[0],
    run = block?.runs[0];
  const size = run?.style?.font_size ?? s.font_size ?? 32;
  return (
    <textarea
      ref={area}
      className="cv-inline-text"
      aria-label="直接编辑文字"
      value={text}
      spellCheck={false}
      style={{
        ...box,
        fontSize: size * zoom,
        fontWeight: run?.marks?.includes('bold') ? 700 : (s.font_weight ?? 400),
        fontStyle: run?.marks?.includes('italic') || s.italic ? 'italic' : 'normal',
        fontFamily: canvasFontStacks[s.font_family ?? ''] ?? 'system-ui, "Segoe UI", sans-serif',
        color: run?.style?.color ?? s.color ?? '#ffffff',
        lineHeight: s.line_height ?? 'normal',
        letterSpacing: (s.letter_spacing ?? 0) * zoom,
        textAlign: block?.align ?? s.align ?? (element.type === 'button' ? 'center' : 'left'),
        padding: (s.padding ?? 0) * zoom,
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => finish()}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          finish(true);
        } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || element.type === 'button')) {
          e.preventDefault();
          finish();
        }
      }}
    />
  );
}
