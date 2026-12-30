import { richBlockCSS, richRunCSS } from './RichTextView';
import {
  orderedRichSelection,
  validateRichText,
  type RichTextDocument,
  type RichSelection,
  type RichRun,
  type RichBlock,
} from './richText';

// No HTML parser, innerHTML, URL, event handler, or pasted markup is used.
export function writeRichTextDOM(root: HTMLElement, d: RichTextDocument): void {
  const doc = root.ownerDocument,
    nodes: HTMLElement[] = [];
  let list: HTMLElement | undefined;
  let listType = '';
  d.blocks.forEach((b, i) => {
    const isList = b.type === 'bullet' || b.type === 'number';
    if (isList && (!list || listType !== b.type)) {
      list = doc.createElement(b.type === 'bullet' ? 'ul' : 'ol');
      Object.assign(list.style, { margin: '0', paddingInlineStart: '1.5em' });
      listType = b.type;
      nodes.push(list);
    }
    if (!isList) list = undefined;
    const el = doc.createElement(isList ? 'li' : b.type === 'heading' ? `h${b.level}` : 'p');
    el.dataset.richBlock = String(i);
    if (b.align) el.dataset.align = b.align;
    Object.assign(el.style, richBlockCSS(b));
    b.runs.forEach((r) => {
      const span = doc.createElement('span');
      span.dataset.richRun = JSON.stringify({
        ...(r.marks ? { marks: r.marks } : {}),
        ...(r.style ? { style: r.style } : {}),
      });
      Object.assign(span.style, richRunCSS(r));
      if (r.style?.font_size) span.style.fontSize = `${r.style.font_size}px`;
      span.textContent = r.text;
      el.append(span);
    });
    if (!el.textContent) el.append(doc.createElement('br'));
    if (isList) list!.append(el);
    else nodes.push(el);
  });
  root.replaceChildren(...nodes);
}
export function readRichTextDOM(root: HTMLElement): RichTextDocument {
  let count = 0;
  const blocks: RichBlock[] = [];
  let current: RichBlock | undefined;
  const ensure = () => (current ??= { type: 'paragraph', runs: [] });
  const flush = () => {
    if (current) {
      const merged: RichRun[] = [];
      for (const r of current.runs) {
        const previous = merged.at(-1);
        if (
          previous &&
          JSON.stringify(previous.marks) === JSON.stringify(r.marks) &&
          JSON.stringify(previous.style) === JSON.stringify(r.style)
        )
          previous.text += r.text;
        else merged.push(r);
      }
      current.runs = merged.length ? merged : [{ text: '' }];
      blocks.push(current);
      current = undefined;
    }
  };
  function walk(
    n: Node,
    depth: number,
    inherited: Omit<RichRun, 'text'>,
    list?: 'bullet' | 'number',
  ) {
    if (++count > 2048 || depth > 8) throw new Error('富文本层级过深');
    if (n.nodeType === 3) {
      ensure().runs.push({ ...inherited, text: n.textContent ?? '' });
      return;
    }
    if (n.nodeType !== 1) throw new Error('不支持的富文本节点');
    const el = n as HTMLElement,
      tag = el.tagName.toLowerCase();
    if (
      ![
        'p',
        'div',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'ul',
        'ol',
        'li',
        'span',
        'br',
        'b',
        'strong',
        'i',
        'em',
        'u',
        's',
        'strike',
      ].includes(tag) ||
      [...el.attributes].some(
        (a) => !['style', 'data-rich-block', 'data-rich-run', 'data-align'].includes(a.name),
      )
    )
      throw new Error('不支持的富文本节点');
    // CSS is never read back or trusted; only typed metadata produced above.
    let run = inherited;
    if (el.dataset.richRun) {
      if (el.dataset.richRun.length > 1024) throw new Error('富文本样式过大');
      run = JSON.parse(el.dataset.richRun) as Omit<RichRun, 'text'>;
    }
    const mark = (
      {
        b: 'bold',
        strong: 'bold',
        i: 'italic',
        em: 'italic',
        u: 'underline',
        s: 'strike',
        strike: 'strike',
      } as const
    )[tag as 'b'];
    if (mark) run = { ...run, marks: [...new Set([...(run.marks ?? []), mark])] };
    if (tag === 'ul' || tag === 'ol') {
      flush();
      for (const child of el.childNodes)
        walk(child, depth + 1, run, tag === 'ul' ? 'bullet' : 'number');
      flush();
      return;
    }
    const block = ['p', 'div', 'li'].includes(tag) || /^h[1-6]$/.test(tag);
    if (block) {
      flush();
      current = {
        type: tag === 'li' ? (list ?? 'bullet') : tag[0] === 'h' ? 'heading' : 'paragraph',
        runs: [],
        ...(tag[0] === 'h' ? { level: Number(tag[1]) } : {}),
        ...(el.dataset.align ? { align: el.dataset.align as RichBlock['align'] } : {}),
      };
    }
    if (tag === 'br') {
      // A lone BR is a caret placeholder, not another paragraph.
      const p = el.parentElement;
      if (
        p &&
        (p.textContent || p.querySelectorAll('br').length > 1) &&
        !(p.lastChild === el && el.previousSibling?.nodeName === 'BR')
      )
        ensure().runs.push({ ...run, text: '\n' });
    } else for (const child of el.childNodes) walk(child, depth + 1, run, list);
    if (block) flush();
  }
  for (const n of root.childNodes) walk(n, 0, {});
  flush();
  return validateRichText({
    version: 1,
    blocks: blocks.length ? blocks : [{ type: 'paragraph', runs: [{ text: '' }] }],
  });
}
export function readRichSelection(root: HTMLElement): RichSelection | undefined {
  const selection = root.ownerDocument.getSelection();
  if (!selection?.rangeCount) return;
  const r = selection.getRangeAt(0);
  if (!root.contains(r.startContainer) || !root.contains(r.endContainer)) return;
  const elements = [...root.querySelectorAll<HTMLElement>('p,div,h1,h2,h3,h4,h5,h6,li')];
  const point = (node: Node, offset: number) => {
    let block = elements.findIndex((el) => el === node || el.contains(node));
    if (block < 0) {
      block = offset ? Math.max(0, elements.length - 1) : 0;
      return { block, offset: offset ? (elements[block]?.textContent?.length ?? 0) : 0 };
    }
    const range = root.ownerDocument.createRange();
    range.selectNodeContents(elements[block]);
    range.setEnd(node, offset);
    return { block, offset: range.toString().length };
  };
  return { start: point(r.startContainer, r.startOffset), end: point(r.endContainer, r.endOffset) };
}
export function restoreRichSelection(
  root: HTMLElement,
  d: RichTextDocument,
  selection: RichSelection,
): void {
  const { start, end } = orderedRichSelection(d, selection);
  const elements = root.querySelectorAll('[data-rich-block]');
  const locate = (block: number, offset: number): [Node, number] => {
    const el = elements[block],
      walker = root.ownerDocument.createTreeWalker(el, 4);
    let n: Node | null;
    while ((n = walker.nextNode())) {
      const len = n.textContent?.length ?? 0;
      if (offset <= len) return [n, offset];
      offset -= len;
    }
    return [el, el.childNodes.length];
  };
  const range = root.ownerDocument.createRange();
  range.setStart(...locate(start.block, start.offset));
  range.setEnd(...locate(end.block, end.offset));
  const s = root.ownerDocument.getSelection();
  s?.removeAllRanges();
  s?.addRange(range);
}
