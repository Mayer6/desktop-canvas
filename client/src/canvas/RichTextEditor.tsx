import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import {
  formatRichSelection,
  orderedRichSelection,
  plainToRichText,
  richMarks,
  validateRichText,
  type RichTextDocument,
  type RichSelection,
  type RichBlock,
  type RichRunStyle,
} from './richText';
import {
  readRichSelection,
  readRichTextDOM,
  restoreRichSelection,
  writeRichTextDOM,
} from './richTextDOM';
import './richText.css';

export function RichTextEditor({
  value,
  text,
  disabled,
  style,
  onChange,
  onValidityChange,
}: {
  value?: RichTextDocument;
  text: string;
  disabled: boolean;
  style: CSSProperties;
  onChange: (document: RichTextDocument) => void;
  onValidityChange: (valid: boolean) => void;
}) {
  const root = useRef<HTMLDivElement>(null),
    selection = useRef<RichSelection | undefined>(undefined);
  const composing = useRef(false),
    current = useRef<RichTextDocument>(value ?? plainToRichText(text));
  const lastSent = useRef('');
  const [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  const [savedSelection, setSavedSelection] = useState<RichSelection>();
  const validity = useRef(onValidityChange);
  validity.current = onValidityChange;
  // Invalid DOM is never persisted. Leaving this element discards that local
  // draft, so it must not leave an invisible save blocker on another element.
  useEffect(() => {
    validity.current(true);
    return () => validity.current(true);
  }, []);
  useLayoutEffect(() => {
    const d = value ?? plainToRichText(text),
      serialized = JSON.stringify(d);
    if (!composing.current && (serialized !== lastSent.current || revision)) {
      current.current = d;
      if (root.current) {
        const focused = root.current.contains(root.current.ownerDocument.activeElement);
        writeRichTextDOM(root.current, d);
        if (focused && selection.current) restoreRichSelection(root.current, d, selection.current);
      }
      lastSent.current = serialized;
    }
  }, [value, text, revision]);
  function remember() {
    const s = root.current && readRichSelection(root.current);
    if (s) {
      selection.current = s;
      setSavedSelection(s);
    }
  }
  function publish(d: RichTextDocument, s = selection.current) {
    current.current = validateRichText(d);
    selection.current = s;
    lastSent.current = JSON.stringify(current.current);
    setError('');
    onValidityChange(true);
    onChange(current.current);
  }
  function fail(e: unknown) {
    setError(e instanceof Error ? e.message : '富文本修改失败');
    onValidityChange(false);
  }
  function input() {
    if (disabled || composing.current || !root.current) return;
    try {
      remember();
      publish(readRichTextDOM(root.current));
    } catch (e) {
      fail(e);
    }
  }
  function format(change: Parameters<typeof formatRichSelection>[2]) {
    if (disabled || composing.current || !selection.current || error) return;
    try {
      const d = formatRichSelection(current.current, selection.current, change);
      publish(d);
      writeRichTextDOM(root.current!, d);
      root.current!.focus();
      restoreRichSelection(root.current!, d, selection.current!);
      remember();
    } catch (e) {
      fail(e);
    }
  }
  function insertText(text: string) {
    if (disabled || !root.current) return;
    const s = readRichSelection(root.current) ?? selection.current;
    if (!s) return;
    // Insert only a Text node; clipboard HTML/files never enter the DOM.
    writeRichTextDOM(root.current, current.current);
    restoreRichSelection(root.current, current.current, s);
    const range = root.current.ownerDocument.getSelection()!.getRangeAt(0);
    range.deleteContents();
    const node = root.current.ownerDocument.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    const sel = root.current.ownerDocument.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    input();
  }
  const selected = savedSelection && orderedRichSelection(current.current, savedSelection);
  const hasRange = Boolean(
    selected &&
    (selected.start.block !== selected.end.block || selected.start.offset !== selected.end.offset),
  );
  const activeBlock = current.current.blocks[selected?.start.block ?? 0];
  const selectStyle = (s: RichRunStyle) => format({ style: s });
  return (
    <div className="canvas-richtext-editor">
      <div
        role="toolbar"
        aria-label="文字格式"
        className="canvas-richtext-toolbar"
        onMouseDown={remember}
      >
        {richMarks.map((mark, i) => (
          <button
            key={mark}
            type="button"
            disabled={disabled || !hasRange || Boolean(error)}
            aria-label={['加粗', '斜体', '下划线', '删除线'][i]}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => format({ mark })}
          >
            {['B', 'I', 'U', 'S'][i]}
          </button>
        ))}
        <label>
          段落
          <select
            aria-label="段落格式"
            disabled={disabled || Boolean(error)}
            value={activeBlock.type === 'heading' ? `h${activeBlock.level}` : activeBlock.type}
            onChange={(e) =>
              format({
                block:
                  e.target.value[0] === 'h'
                    ? { type: 'heading', level: Number(e.target.value[1]) }
                    : { type: e.target.value as RichBlock['type'] },
              })
            }
          >
            <option value="paragraph">正文</option>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={`h${n}`}>
                标题 {n}
              </option>
            ))}
            <option value="bullet">项目列表</option>
            <option value="number">编号列表</option>
          </select>
        </label>
        <label>
          对齐
          <select
            aria-label="段落对齐"
            disabled={disabled || Boolean(error)}
            value={activeBlock.align ?? 'left'}
            onChange={(e) => format({ block: { align: e.target.value as RichBlock['align'] } })}
          >
            <option value="left">左</option>
            <option value="center">中</option>
            <option value="right">右</option>
          </select>
        </label>
        <label>
          字号
          <select
            aria-label="选中文字字号"
            disabled={disabled || !hasRange || Boolean(error)}
            defaultValue=""
            onChange={(e) => {
              selectStyle({ font_size: Number(e.target.value) });
              e.target.value = '';
            }}
          >
            <option value="" disabled>
              字号
            </option>
            {[8, 12, 16, 20, 24, 32, 48, 64, 96, 128].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {(['color', 'background'] as const).map((k) => (
          <label key={k}>
            {k === 'color' ? '字色' : '底色'}
            <input
              type="color"
              aria-label={k === 'color' ? '选中文字颜色' : '选中文字背景色'}
              disabled={disabled || !hasRange || Boolean(error)}
              onInput={(e) => selectStyle({ [k]: e.currentTarget.value })}
              onChange={(e) => selectStyle({ [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <div
        ref={root}
        role="textbox"
        aria-label="富文本内容"
        aria-multiline="true"
        aria-invalid={Boolean(error)}
        contentEditable={!disabled}
        suppressContentEditableWarning
        className="canvas-richtext-surface"
        style={style}
        onInput={input}
        onSelect={remember}
        onKeyUp={remember}
        onMouseUp={remember}
        onBlur={remember}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
          input();
        }}
        onPaste={(e) => {
          e.preventDefault();
          try {
            insertText(e.clipboardData.getData('text/plain'));
          } catch (error) {
            fail(error);
          }
        }}
        onDrop={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && ['b', 'i', 'u'].includes(e.key.toLowerCase())) {
            e.preventDefault();
            remember();
            format({
              mark: ({ b: 'bold', i: 'italic', u: 'underline' } as const)[
                e.key.toLowerCase() as 'b'
              ],
            });
          }
        }}
      />
      {error && (
        <div role="alert">
          {error}
          <button
            type="button"
            onClick={() => {
              setError('');
              onValidityChange(true);
              lastSent.current = '';
              setRevision((r) => r + 1);
            }}
          >
            撤销无效输入
          </button>
        </div>
      )}
    </div>
  );
}
