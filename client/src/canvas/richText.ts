// Flat, bounded v1: list items are consecutive bullet/number blocks, never trees.
export type RichMark = 'bold' | 'italic' | 'underline' | 'strike';
export type RichRunStyle = { font_size?: number; color?: string; background?: string };
export type RichRun = { text: string; marks?: RichMark[]; style?: RichRunStyle };
export type RichBlock = {
  type: 'paragraph' | 'heading' | 'bullet' | 'number';
  level?: number;
  align?: 'left' | 'center' | 'right';
  runs: RichRun[];
};
export type RichTextDocument = { version: 1; blocks: RichBlock[] };
export const richMarks: RichMark[] = ['bold', 'italic', 'underline', 'strike'];
const color = /^#[\da-f]{6}([\da-f]{2})?$/i;
const path =
  /^(device\.(hostname|name|group_name)|api\.[A-Za-z][A-Za-z0-9_-]{0,63}\.[A-Za-z][A-Za-z0-9_-]{0,63})$/;
const invalid = (): never => {
  throw new Error('富文本格式或大小无效');
};
function record(v: unknown, allowed: string[], required: string[]): Record<string, unknown> {
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(v))
  )
    return invalid();
  const o = v as Record<string, unknown>;
  if (
    Object.keys(o).some((k) => !allowed.includes(k) || o[k] === undefined || o[k] === null) ||
    required.some((k) => !Object.hasOwn(o, k))
  )
    return invalid();
  return o;
}
export function validateRichText(value: unknown): RichTextDocument {
  const d = record(value, ['version', 'blocks'], ['version', 'blocks']);
  if (d.version !== 1 || !Array.isArray(d.blocks) || !d.blocks.length || d.blocks.length > 64)
    invalid();
  let runs = 0;
  for (const item of d.blocks as unknown[]) {
    const b = record(item, ['type', 'level', 'align', 'runs'], ['type', 'runs']);
    if (
      !['paragraph', 'heading', 'bullet', 'number'].includes(b.type as string) ||
      (b.type === 'heading'
        ? !Number.isInteger(b.level) || Number(b.level) < 1 || Number(b.level) > 6
        : b.level !== undefined) ||
      (b.align !== undefined && !['left', 'center', 'right'].includes(b.align as string)) ||
      !Array.isArray(b.runs) ||
      !b.runs.length ||
      (runs += b.runs.length) > 256
    )
      invalid();
    for (const item of b.runs as unknown[]) {
      const r = record(item, ['text', 'marks', 'style'], ['text']);
      if (
        typeof r.text !== 'string' ||
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ud800-\udfff]/u.test(r.text)
      )
        invalid();
      const rest = (r.text as string).replace(/\{\{([^{}]+)\}\}/g, (_, p: string) => {
        if (!path.test(p)) invalid();
        return '';
      });
      if (rest.includes('{{') || rest.includes('}}')) invalid();
      if (
        r.marks !== undefined &&
        (!Array.isArray(r.marks) ||
          r.marks.length > 4 ||
          new Set(r.marks).size !== r.marks.length ||
          r.marks.some((m) => !richMarks.includes(m)))
      )
        invalid();
      if (r.style !== undefined) {
        const s = record(r.style, ['font_size', 'color', 'background'], []);
        if (
          s.font_size !== undefined &&
          (!Number.isInteger(s.font_size) || Number(s.font_size) < 6 || Number(s.font_size) > 300)
        )
          invalid();
        for (const k of ['color', 'background'])
          if (s[k] !== undefined && (typeof s[k] !== 'string' || !color.test(s[k] as string)))
            invalid();
      }
    }
  }
  const document = value as RichTextDocument;
  if (
    new TextEncoder().encode(richTextPlainText(document)).length > 4096 ||
    new TextEncoder().encode(JSON.stringify(document)).length > 16384
  )
    invalid();
  return structuredClone(document);
}
export function richTextPlainText(d: RichTextDocument): string {
  return d.blocks.map((b) => b.runs.map((r) => r.text).join('')).join('\n');
}
export function plainToRichText(text: string): RichTextDocument {
  return validateRichText({ version: 1, blocks: [{ type: 'paragraph', runs: [{ text }] }] });
}
// Whole-element text bindings override content, retaining the first run's style.
export function replaceRichTextContent(d: RichTextDocument, text: string): RichTextDocument {
  return { version: 1, blocks: [{ ...d.blocks[0], runs: [{ ...d.blocks[0].runs[0], text }] }] };
}
export type RichPoint = { block: number; offset: number };
export type RichSelection = { start: RichPoint; end: RichPoint };
export function orderedRichSelection(d: RichTextDocument, s: RichSelection): RichSelection {
  const clamp = (p: RichPoint) => {
    const block = Math.max(0, Math.min(d.blocks.length - 1, p.block));
    return {
      block,
      offset: Math.max(
        0,
        Math.min(d.blocks[block].runs.map((r) => r.text).join('').length, p.offset),
      ),
    };
  };
  const a = clamp(s.start),
    b = clamp(s.end);
  return a.block < b.block || (a.block === b.block && a.offset <= b.offset)
    ? { start: a, end: b }
    : { start: b, end: a };
}
// Template tokens are atomic for formatting; a mark must not bisect a lookup.
function tokenBoundary(text: string, offset: number, end: boolean): number {
  for (const m of text.matchAll(/\{\{[^{}]+\}\}/g))
    if (offset > m.index && offset < m.index + m[0].length)
      return m.index + (end ? m[0].length : 0);
  // Likewise do not split UTF-16 surrogate pairs.
  if (
    offset > 0 &&
    /[\ud800-\udbff]/.test(text[offset - 1]) &&
    /[\udc00-\udfff]/.test(text[offset] ?? '')
  )
    return offset + (end ? 1 : -1);
  return offset;
}
export function formatRichSelection(
  d: RichTextDocument,
  selection: RichSelection,
  change: {
    mark?: RichMark;
    style?: RichRunStyle;
    block?: Partial<Pick<RichBlock, 'type' | 'level' | 'align'>>;
  },
): RichTextDocument {
  const { start, end } = orderedRichSelection(d, selection);
  if (!change.block && start.block === end.block && start.offset === end.offset)
    return structuredClone(d);
  const next = structuredClone(d);
  const pieces: RichRun[] = [];
  for (let i = start.block; i <= end.block; i++) {
    const b = next.blocks[i],
      text = b.runs.map((r) => r.text).join('');
    const from = tokenBoundary(text, i === start.block ? start.offset : 0, false);
    const to = tokenBoundary(text, i === end.block ? end.offset : text.length, true);
    if (change.block) {
      Object.assign(b, change.block);
      if (b.type !== 'heading') delete b.level;
    }
    let at = 0;
    b.runs = b.runs.flatMap((r) => {
      const lo = Math.max(0, from - at),
        hi = Math.min(r.text.length, to - at);
      at += r.text.length;
      if (lo >= hi) return [r];
      const middle = { ...r, text: r.text.slice(lo, hi) };
      pieces.push(middle);
      return [
        ...(lo ? [{ ...r, text: r.text.slice(0, lo) }] : []),
        middle,
        ...(hi < r.text.length ? [{ ...r, text: r.text.slice(hi) }] : []),
      ];
    });
  }
  const remove =
    change.mark && pieces.length > 0 && pieces.every((r) => r.marks?.includes(change.mark!));
  for (const r of pieces) {
    if (change.mark)
      r.marks = richMarks.filter((m) => (m === change.mark ? !remove : r.marks?.includes(m)));
    if (change.style) r.style = { ...r.style, ...change.style };
  }
  for (const b of next.blocks) {
    const merged: RichRun[] = [];
    for (const r of b.runs) {
      const previous = merged.at(-1);
      if (
        previous &&
        JSON.stringify(previous.marks) === JSON.stringify(r.marks) &&
        JSON.stringify(previous.style) === JSON.stringify(r.style)
      )
        previous.text += r.text;
      else merged.push(r);
    }
    b.runs = merged;
  }
  return validateRichText(next);
}
