import type { CSSProperties, ReactNode } from 'react';
import { canvasTemplate, type CanvasVariables } from './scene';
import {
  replaceRichTextContent,
  validateRichText,
  type RichBlock,
  type RichRun,
  type RichTextDocument,
} from './richText';

export function richRunCSS(r: RichRun): CSSProperties {
  return {
    fontWeight: r.marks?.includes('bold') ? 700 : undefined,
    fontStyle: r.marks?.includes('italic') ? 'italic' : undefined,
    textDecoration:
      [
        r.marks?.includes('underline') ? 'underline' : '',
        r.marks?.includes('strike') ? 'line-through' : '',
      ]
        .filter(Boolean)
        .join(' ') || undefined,
    fontSize: r.style?.font_size,
    color: r.style?.color,
    backgroundColor: r.style?.background,
  };
}
export function richBlockCSS(b: RichBlock): CSSProperties {
  return {
    margin: 0,
    minHeight: '1em',
    whiteSpace: 'pre-wrap',
    textAlign: b.align,
    ...(b.type === 'heading'
      ? { fontSize: `${[2, 1.5, 1.25, 1.1, 1, 0.9][(b.level ?? 1) - 1]}em`, fontWeight: 700 }
      : {}),
  };
}
export function RichTextView({
  document,
  variables = {},
  now = 0,
  overrideText,
}: {
  document: RichTextDocument;
  variables?: CanvasVariables;
  now?: number;
  overrideText?: string;
}) {
  let d: RichTextDocument;
  try {
    d = validateRichText(document);
  } catch {
    return <>富文本不可用</>;
  }
  if (overrideText !== undefined) d = replaceRichTextContent(d, overrideText);
  const nodes: ReactNode[] = [];
  for (let i = 0; i < d.blocks.length;) {
    const b = d.blocks[i];
    const runs = (b: RichBlock) =>
      b.runs.map((r, j) => (
        <span key={j} style={richRunCSS(r)}>
          {overrideText !== undefined ? r.text : canvasTemplate(r.text, variables, now)}
        </span>
      ));
    if (b.type === 'bullet' || b.type === 'number') {
      const Tag = b.type === 'bullet' ? 'ul' : 'ol',
        items: ReactNode[] = [],
        key = i;
      do {
        const item = d.blocks[i];
        items.push(
          <li key={i} style={richBlockCSS(item)}>
            {runs(item)}
          </li>,
        );
        i++;
      } while (i < d.blocks.length && d.blocks[i].type === b.type);
      nodes.push(
        <Tag key={key} style={{ margin: 0, paddingInlineStart: '1.5em' }}>
          {items}
        </Tag>,
      );
    } else {
      const Tag = b.type === 'heading' ? (`h${b.level}` as 'h1') : 'p';
      nodes.push(
        <Tag key={i} style={richBlockCSS(b)}>
          {runs(b)}
        </Tag>,
      );
      i++;
    }
  }
  return <>{nodes}</>;
}
