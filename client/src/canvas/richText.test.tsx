import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  formatRichSelection,
  plainToRichText,
  richTextPlainText,
  validateRichText,
  replaceRichTextContent,
  type RichTextDocument,
} from './richText';
import { validateScene, legacyToScene } from './sceneModel';
import { SceneRenderer } from './SceneRenderer';
import type { CanvasScene, CanvasVariables } from './scene';

const fixture = (): RichTextDocument => ({
  version: 1,
  blocks: [
    {
      type: 'heading',
      level: 2,
      align: 'center',
      runs: [
        {
          text: 'Hello ',
          marks: ['bold', 'italic'],
          style: { font_size: 32, color: '#ff0000', background: '#00224488' },
        },
        { text: '{{device.hostname}}', marks: ['underline', 'strike'] },
      ],
    },
    { type: 'paragraph', runs: [{ text: '</script><img src=x onerror=alert(1)>' }] },
    { type: 'bullet', runs: [{ text: 'one' }] },
    { type: 'bullet', runs: [{ text: 'two' }] },
    { type: 'number', runs: [{ text: 'three' }] },
  ],
});
const scene = (rich_text?: RichTextDocument): CanvasScene => ({
  version: 1,
  elements: [
    {
      id: 't',
      type: 'text',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      text: 'legacy',
      rich_text,
      style: {},
    },
  ],
});
describe('rich text v1', () => {
  it('validates and roundtrips without altering read source or legacy payload', () => {
    const d = fixture(),
      copy = validateRichText(JSON.parse(JSON.stringify(d)));
    expect(copy).toEqual(d);
    copy.blocks[0].runs[0].text = 'edited';
    expect(d.blocks[0].runs[0].text).toBe('Hello ');
    const s = scene(d);
    expect(validateScene(s)).toEqual(s);
    const old = legacyToScene([
      {
        id: 'old',
        type: 'text',
        x: 0,
        y: 0,
        width: 30,
        height: 20,
        text: '旧文\n'.repeat(80),
        url: '',
        font_size: 32,
        color: '#ffffff',
      },
    ]);
    expect(old.elements[0].rich_text).toBeUndefined();
    expect(validateScene(old)).toEqual(old);
    expect(richTextPlainText(plainToRichText(old.elements[0].text!))).toBe(old.elements[0].text);
  });
  it('renders actual semantic lists/headings/styles, escapes text and resolves expiring variables', () => {
    const now = Date.parse('2026-11-15T00:00:00Z');
    const variables: CanvasVariables = {
      'device.hostname': {
        state: 'available',
        value: '<host>',
        observed_at: new Date(now).toISOString(),
        expires_at: new Date(now + 30000).toISOString(),
      },
    };
    const before = JSON.stringify(variables),
      s = scene(fixture());
    const html = renderToStaticMarkup(<SceneRenderer scene={s} variables={variables} now={now} />);
    for (const part of [
      '<h2',
      '<ul',
      '<ol',
      '<li',
      'font-weight:700',
      'font-style:italic',
      'underline line-through',
      'font-size:32px',
      'color:#ff0000',
      'text-align:center',
      '&lt;/script&gt;&lt;img',
      '&lt;host&gt;',
    ])
      expect(html).toContain(part);
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script');
    expect(JSON.stringify(variables)).toBe(before);
    expect(
      renderToStaticMarkup(<SceneRenderer scene={s} variables={variables} now={now + 30001} />),
    ).toContain('不可用');
    s.elements[0].bindings = { text: 'device.hostname' };
    const override = renderToStaticMarkup(
      <SceneRenderer scene={s} variables={variables} now={now} />,
    );
    expect(override).toContain('&lt;host&gt;');
    expect(override).not.toContain('Hello');
    expect(override).toContain('color:#ff0000');
    expect(replaceRichTextContent(fixture(), 'bound').blocks).toHaveLength(1);
    const boundVariables: CanvasVariables = {
      ...variables,
      'device.hostname': { ...variables['device.hostname'], value: '{{api.other.value}}' },
    };
    const literal = renderToStaticMarkup(
      <SceneRenderer scene={s} variables={boundVariables} now={now} />,
    );
    expect(literal).toContain('{{api.other.value}}'); // No second template evaluation from bound values.
  });
  it('formats only selection, toggles marks, preserves text/styles and formats selected paragraphs', () => {
    const d = plainToRichText('abcdef'),
      selection = { start: { block: 0, offset: 1 }, end: { block: 0, offset: 4 } };
    const bold = formatRichSelection(d, selection, { mark: 'bold' });
    expect(bold.blocks[0].runs).toEqual([
      { text: 'a' },
      { text: 'bcd', marks: ['bold'] },
      { text: 'ef' },
    ]);
    const styled = formatRichSelection(bold, selection, {
      style: { font_size: 48, color: '#123456' },
    });
    expect(styled.blocks[0].runs[1]).toEqual({
      text: 'bcd',
      marks: ['bold'],
      style: { font_size: 48, color: '#123456' },
    });
    expect(
      formatRichSelection(styled, selection, { mark: 'bold' }).blocks[0].runs[1].marks,
    ).toEqual([]);
    expect(
      formatRichSelection(d, selection, { block: { type: 'heading', level: 3, align: 'right' } })
        .blocks[0],
    ).toMatchObject({ type: 'heading', level: 3, align: 'right' });
    expect(richTextPlainText(styled)).toBe('abcdef');
    expect(d).toEqual(plainToRichText('abcdef'));
    const list = formatRichSelection(
      fixture(),
      { start: { block: 3, offset: 1 }, end: { block: 0, offset: 1 } },
      { block: { type: 'number' } },
    );
    expect(list.blocks.slice(0, 4).every((b) => b.type === 'number' && b.level === undefined)).toBe(
      true,
    );
  });
  it('keeps variable tokens and surrogate pairs atomic when marking', () => {
    const d = plainToRichText('a{{device.hostname}}😀z');
    const out = formatRichSelection(
      d,
      { start: { block: 0, offset: 3 }, end: { block: 0, offset: 21 } },
      { mark: 'italic' },
    );
    expect(validateRichText(out)).toEqual(out);
    expect(richTextPlainText(out)).toBe(richTextPlainText(d));
    expect(out.blocks[0].runs.some((r) => r.text.includes('{{device.hostname}}'))).toBe(true);
  });
  const bad: Array<[string, (d: any) => void]> = [
    ['version', (d) => (d.version = 2)],
    ['unknown root', (d) => (d.html = '<b>bad</b>')],
    ['empty', (d) => (d.blocks = [])],
    ['too many blocks', (d) => (d.blocks = Array(65).fill(d.blocks[0]))],
    ['unknown block', (d) => (d.blocks[0].children = [])],
    ['nested', (d) => (d.blocks[0].runs[0].runs = [])],
    ['heading level', (d) => (d.blocks[0].level = 7)],
    ['heading missing level', (d) => delete d.blocks[0].level],
    ['paragraph level', (d) => (d.blocks[1].level = 1)],
    ['alignment', (d) => (d.blocks[0].align = 'justify')],
    ['event', (d) => (d.blocks[0].runs[0].onclick = 'bad')],
    ['url', (d) => (d.blocks[0].runs[0].url = 'javascript:x')],
    ['mark', (d) => (d.blocks[0].runs[0].marks = ['link'])],
    ['duplicate mark', (d) => (d.blocks[0].runs[0].marks = ['bold', 'bold'])],
    ['css', (d) => (d.blocks[0].runs[0].style.color = 'url(javascript:x)')],
    ['unknown style', (d) => (d.blocks[0].runs[0].style.position = 'fixed')],
    ['zero size', (d) => (d.blocks[0].runs[0].style.font_size = 0)],
    ['fraction size', (d) => (d.blocks[0].runs[0].style.font_size = 12.5)],
    ['oversized text', (d) => (d.blocks[0].runs[0].text = '文'.repeat(1366))],
    ['invalid template', (d) => (d.blocks[0].runs[0].text = '{{device.password}}')],
    ['split template', (d) => (d.blocks[0].runs = [{ text: '{{device.' }, { text: 'hostname}}' }])],
    ['control', (d) => (d.blocks[0].runs[0].text = '\u0000')],
    ['lone surrogate', (d) => (d.blocks[0].runs[0].text = '\ud800')],
    ['runs limit', (d) => (d.blocks[0].runs = Array(257).fill({ text: '' }))],
    [
      'json limit',
      (d) =>
        (d.blocks = [
          {
            type: 'paragraph',
            runs: Array(256).fill({
              text: '',
              marks: ['bold', 'italic', 'underline', 'strike'],
              style: { font_size: 300, color: '#ffffff', background: '#000000' },
            }),
          },
        ]),
    ],
    ['null style', (d) => (d.blocks[0].runs[0].style = null)],
    ['null rich', (d) => (d.blocks = null)],
  ];
  it.each(bad)('rejects %s', (_, mutate) => {
    const d = fixture();
    mutate(d);
    expect(() => validateRichText(d)).toThrow();
  });
  it('rejects rich documents on non-text elements and malformed object shapes', () => {
    const s = scene(fixture());
    s.elements[0].type = 'shape';
    expect(() => validateScene(s)).toThrow();
    for (const d of [
      null,
      [],
      {},
      { version: 1, blocks: [null] },
      { version: 1, blocks: [{ type: 'paragraph', runs: [null] }] },
    ])
      expect(() => validateRichText(d)).toThrow();
  });
});
