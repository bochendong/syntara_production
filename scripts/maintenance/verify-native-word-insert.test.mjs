import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  equationCaretShift,
  equationFormatChange,
  equationDefaults,
  equationFontSize,
  equationPixels,
  equationFrame,
  equationKey,
  fractionSeparation,
} from '../../apps/native/src/components/word-equation-edit.ts';
import {
  chartData,
  equation,
  insertionPoint,
  insertWordContent,
} from '../../apps/native/src/components/word-insert.ts';

import {
  structures,
  symbols,
  templateLatex,
  insertSource,
} from '../../apps/native/src/components/word-equations.ts';
import katex from 'katex';
const start = { kind: 'text', blockId: 'first', offset: 2 };
const end = { kind: 'text', blockId: 'second', offset: 4 };
const range = { kind: 'selection', start, end };

test('Word templates generate native Office Math, excluding LaTeX annotations', () => {
  for (const [label, tag] of Object.entries({
    上下分式: 'f',
    平方根: 'rad',
    求和: 'nary',
    求根公式: 'rad',
    定积分: 'nary',
    二阶矩阵: 'm',
    向量: 'acc',
    极限: 'limLow',
    上标: 'sSup',
  })) {
    const [, latex] = structures
      .flatMap((group) => [...group.items, ...(group.examples ?? [])])
      .find(([name]) => name === label);
    const { omml, html } = equation(latex.replaceAll('□', 'x'));
    assert.match(omml, /^<m:oMath /);
    assert.ok(omml.includes('<m:' + tag + '>'));
    assert.doesNotMatch(omml, /annotation|\\frac/);
    assert.match(html, /katex/);
  }
  assert.ok(equation('x<y').omml.includes('&lt;'));
  assert.equal(equation(''), null);
  assert.equal(equation('\\frac{1}{'), null);
  assert.equal(equation('x'.repeat(1001)), null);
});

test('Chart preview rejects empty and invalid data and enforces pie limits', () => {
  const rows = [
    { label: '甲', value: '0' },
    { label: ' 乙 ', value: '-2.5' },
  ];
  assert.deepEqual(chartData(rows, 'line'), [
    { name: '甲', value: 0 },
    { name: '乙', value: -2.5 },
  ]);
  assert.equal(chartData(rows, 'pie'), null);
  assert.equal(chartData(rows.slice(0, 1), 'pie'), null);
  for (const value of ['', '  ', 'Infinity', 'NaN'])
    assert.equal(chartData([{ label: '甲', value }], 'bar'), null);
  assert.equal(chartData([{ label: ' ', value: '2' }], 'pie'), null);
  assert.equal(chartData([{ label: '甲', value: '2' }], 'pie')[0].value, 2);
});

test('A document insertion preserves selected text and rejects ambiguous positions', async () => {
  assert.equal(insertionPoint(null), null);
  assert.equal(insertionPoint({ ...range, story: { storyType: 'headerFooterSlot' } }), null);
  assert.equal(insertionPoint({ ...range, end: { kind: 'nodeEdge' } }), null);
  const target = insertionPoint(range);
  assert.deepEqual(target, { kind: 'selection', start: end, end });
  assert.equal(range.start, start);
  const calls = [];
  const write = (payload, options) => {
    calls.push({ payload, options });
    return { success: true };
  };
  const instance = {
    activeEditor: { doc: { insert: write, create: { image: write, table: write } } },
  };
  const { omml } = equation('a^2');
  await insertWordContent(instance, target, { kind: 'formula', omml });
  await insertWordContent(instance, target, {
    kind: 'image',
    src: 'data:image/png;base64,abc',
    alt: '图表',
    width: 480,
    height: 264,
  });
  await insertWordContent(instance, target, { kind: 'table', rows: 3, columns: 2 });
  assert.equal(calls[0].payload.type, 'ooxml');
  assert.equal(calls[0].payload.value, omml);
  assert.deepEqual(calls[0].payload.target, target);
  for (const { payload, options } of calls.slice(1)) {
    assert.equal(payload.at.kind, 'inParagraph');
    assert.equal(payload.at.target.nodeId, end.blockId);
    assert.equal(payload.at.offset, end.offset);
    assert.equal(options.changeMode, 'direct');
  }
  assert.deepEqual(calls[1].payload.size, { width: 480, height: 264 });
  instance.activeEditor.doc.insert = () => ({ success: false });
  await assert.rejects(insertWordContent(instance, target, { kind: 'formula', omml }), /插入失败/);
});

test('Every gallery item previews in KaTeX and converts to Word after filling all slots', () => {
  for (const group of structures) {
    katex.renderToString(group.icon, { throwOnError: true });
    for (const [name, tex] of [...group.items, ...(group.examples ?? [])]) {
      katex.renderToString(templateLatex(tex, 'preview'), { throwOnError: true });
      if (tex.includes('□')) {
        assert.equal(equation(templateLatex(tex, 'visual')), null);
        assert.equal(equation(tex), null);
      }
      const result = equation(tex.replaceAll('□', 'x'));
      assert.ok(result, name);
      assert.doesNotMatch(result.omml, /undefined|<w:rPr\/>|m:scrLvl|<m:t[^>]*>[^<]*<m:r>/);
    }
  }
  for (const code of Object.values(symbols).flat()) {
    const result = equation('\\' + code);
    assert.ok(result, code);
    assert.doesNotMatch(result.omml, /undefined|<w:rPr\/>/);
  }
});

test('Templates replace only the selected source and focus the first slot', () => {
  const next = insertSource('z=x+1', 2, 3, '\\frac{□}{□}');
  assert.equal(next.source, 'z=\\frac{□}{□}+1');
  assert.equal(next.source.slice(next.start, next.end), '□');
  const filled = insertSource(next.source, next.start, next.end, '\\pi ');
  assert.equal(filled.source, 'z=\\frac{\\pi }{□}+1');
  assert.equal(filled.start, filled.end);
  assert.equal(templateLatex('□^2', 'visual'), '\\placeholder{}^2');
});

test('Set operators keep stacked limits and determinants use vertical delimiters', () => {
  for (const [command, glyph] of [
    ['bigcup', '⋃'],
    ['bigcap', '⋂'],
  ]) {
    const { omml } = equation('\\' + command + '_{i=1}^n A_i');
    assert.match(omml, /<m:limUpp>.*<m:limLow>/);
    assert.ok(omml.includes(glyph));
    assert.doesNotMatch(omml, /\u2061/);
  }
  const { omml } = equation('\\begin{vmatrix}1&2\\\\3&4\\end{vmatrix}');
  assert.match(omml, /<m:begChr m:val="\|"\/><m:endChr m:val="\|"\/>/);
});

test('Editing math replaces only the verified original selection and never falls back to insert', async () => {
  const at = { kind: 'selection', start: { ...end, offset: 1 }, end };
  const originalXml = equation('A\\land B').omml;
  const omml = equation('A\\land C').omml;
  const calls = [];
  let xml = originalXml;
  const doc = {
    selection: {
      extractOoxml: ({ at: range }) => {
        assert.deepEqual(range, at);
        return { fragment: { xml } };
      },
    },
    replace: (input, options) => {
      calls.push({ input, options });
      return { success: true };
    },
    insert: () => assert.fail('should not insert a duplicate'),
  };
  const item = { kind: 'formula', originalXml, omml };
  const editor = { activeEditor: { doc } };
  await insertWordContent(editor, at, item);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].input.value, omml);
  assert.deepEqual(calls[0].input.target, at);
  assert.equal(calls[0].options.changeMode, 'direct');
  xml = omml;
  await assert.rejects(insertWordContent(editor, at, item), /已变化/);
  assert.equal(calls.length, 1);
});

test('The hover and edit frame stays centered on the painted formula at different zooms', () => {
  const canvas = { getBoundingClientRect: () => ({ left: 315, top: 133 }) };
  for (const [width, height] of [
    [30, 16],
    [16, 42],
    [94.5, 67.25],
  ]) {
    for (const zoom of [0.75, 1.1]) {
      const box = { left: 452, top: 540, width: width * zoom, height: height * zoom };
      const frame = equationFrame(canvas, { getBoundingClientRect: () => box });
      assert.equal(frame.left, 130);
      assert.equal(frame.width, box.width + 14);
      assert.equal(frame.height, Math.max(32, box.height + 16));
      assert.equal(frame.top + frame.height / 2, 407 + box.height / 2);
    }
  }
});

test('A caret at either edge of A ∧ B centers on the glyphs without moving ordinary text', () => {
  for (const scale of [0.75, 1, 1.1, 2]) {
    const run = { left: 22 * scale, right: 94 * scale };
    const math = { top: 71 * scale, height: 20 * scale };
    const caret = { top: 67 * scale, height: 52 * scale, bottom: 119 * scale };
    for (const left of [run.left, run.right]) {
      const shift = equationCaretShift({ ...caret, left }, run, math);
      assert.ok(Math.abs(caret.top + caret.height / 2 + shift - 81 * scale) < 0.001);
    }
    assert.equal(equationCaretShift({ ...caret, left: 106 * scale }, run, math), 0);
    assert.equal(equationCaretShift({ ...caret, left: run.right }, run, { ...math, top: 0 }), 0);
  }
});

test('Fraction spacing tracks the base glyphs in n / 2^k independently of zoom', () => {
  for (const zoom of [0.75, 1, 1.1]) {
    const row = (top, height, baseTop) => ({
      matches: () => false,
      getBoundingClientRect: () => ({ top: top * zoom, height: height * zoom }),
      querySelector: () => ({
        getBoundingClientRect: () => ({ top: baseTop * zoom, height: 10 * zoom }),
      }),
    });
    const fraction = { children: [row(100, 10, 100), row(112, 16, 118)] };
    const run = { querySelectorAll: () => [fraction] };
    assert.ok(Math.abs(fractionSeparation(run, 15 * zoom) - 1.2) < 1e-6);
    assert.equal(
      fractionSeparation({ querySelectorAll: () => [fraction, fraction] }, 15),
      undefined,
    );
  }
});

test('Equation editing applies the document scale once, including after fit-width changes', () => {
  const run = {
    ownerDocument: {},
    hasAttribute: () => false,
    style: { fontSize: '14px', width: '40px' },
    getBoundingClientRect: () => ({ width: 30 }),
  };
  const size = equationFontSize(0.75, run);
  assert.equal(size * 0.75, 10.5);
  assert.equal((size * 1.1).toFixed(1), '15.4');
  assert.equal(equationPixels(12), 16);
});

test('Paragraph and selection math keys tolerate omitted spacing but distinguish adjacent formulas', () => {
  const integral = equation('\\int x\\,dx').omml;
  const withoutSpace = integral.replace(/<m:r><m:rPr><m:nor\/>.*?<\/m:r>/, '');
  assert.notEqual(integral, withoutSpace);
  assert.equal(equationKey(integral), equationKey(withoutSpace));
  assert.notEqual(equationKey(integral), equationKey(equation('\\int y\\,dx').omml));
});

test('Word equations distinguish inherited half-points, style-only edits and regenerated runs', () => {
  const inherited = equationDefaults({}, 14);
  assert.deepEqual(inherited, { family: 'Cambria Math', size: 10.5 });
  assert.deepEqual(equationFormatChange({}, 14, { ...inherited, family: 'Arial' }, true), {
    family: 'Arial',
  });
  const styled = { family: 'Georgia', size: 24 };
  assert.deepEqual(equationFormatChange(styled, 32, { ...styled, size: 10.5 }, true), {
    size: 10.5,
  });
  assert.deepEqual(equationFormatChange(styled, 32, styled, false), styled);
  assert.equal(equationPixels(24) * 0.75, 24);
});

test('Insert Link wraps a selected phrase in either direction, without duplicating its text', async () => {
  const calls = [];
  const hyperlinks = {
    wrap(input) {
      calls.push(['wrap', input]);
      return { success: true };
    },
    insert(input) {
      calls.push(['insert', input]);
      return { success: true };
    },
  };
  const instance = { activeEditor: { doc: { hyperlinks } } };
  const item = { kind: 'link', href: 'https://example.org', text: '课程' };
  const point = { ...start, offset: 4 };
  const span = { kind: 'selection', start, end: point };
  await insertWordContent(instance, span, item);
  await insertWordContent(instance, { ...span, start: point, end: start }, item);
  assert.deepEqual(calls[0], calls[1]);
  assert.deepEqual(calls[0], [
    'wrap',
    {
      target: { kind: 'text', blockId: start.blockId, range: { start: 2, end: 4 } },
      link: { destination: { href: item.href } },
    },
  ]);
  await insertWordContent(instance, { ...span, end: start }, item);
  assert.equal(calls[2][0], 'insert');
  assert.equal(calls[2][1].text, item.text);
  await assert.rejects(insertWordContent(instance, range, item), /跨段/);
  assert.equal(calls.length, 3);
});

test('Prepare minimal DOCX for links, pictures and section references without rewriting Office files', async () => {
  const { default: JSZip } = await import('jszip');
  const { prepareWordFile } =
    await import('../../apps/native/src/components/word-relationships.ts');
  const zip = new JSZip();
  const part = 'word/document.xml';
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p/></w:body></w:document>';
  zip.file(part, xml);
  zip.file('word/media/image.png', new Uint8Array([3, 1, 4]));
  const source = new File([await zip.generateAsync({ type: 'arraybuffer' })], '练习.docx');
  const prepared = await prepareWordFile(source);
  const result = await JSZip.loadAsync(await prepared.arrayBuffer());
  assert.equal(
    await result.file(part).async('string'),
    xml.replace(
      '><w:body>',
      ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>',
    ),
  );
  assert.deepEqual(
    await result.file('word/media/image.png').async('uint8array'),
    new Uint8Array([3, 1, 4]),
  );
  assert.equal(await prepareWordFile(prepared), prepared);
});

test('only apply the Word washout preset to picture watermarks, not headers or full-color watermarks', async () => {
  const { isWashedPicture } =
    await import('../../apps/native/src/components/word-relationships.ts');
  const id = 'WordPictureWatermark42';
  assert.equal(isWashedPicture(id, '19661f', '22938f'), true);
  assert.equal(isWashedPicture(id, '0.3', '0.35'), true);
  assert.equal(isWashedPicture(id, null, null), false);
  assert.equal(isWashedPicture(id, '19661f', null), false);
  assert.equal(isWashedPicture(id, '1', '0'), false);
  assert.equal(isWashedPicture('Logo', '19661f', '22938f'), false);
  assert.equal(isWashedPicture('PowerPlusWaterMarkObject2', '19661f', '22938f'), false);
});

test('Switching away during a DOCX read cancels obsolete preparation before XML and font work', async () => {
  const { prepareWordFile } =
    await import('../../apps/native/src/components/word-relationships.ts');
  const controller = new AbortController();
  let reads = 0;
  const file = {
    async arrayBuffer() {
      reads++;
      controller.abort();
      return new ArrayBuffer(0);
    },
  };
  const open = () => prepareWordFile(file, assert.fail, assert.fail, controller.signal);
  await assert.rejects(open(), { name: 'AbortError' });
  await assert.rejects(open(), { name: 'AbortError' });
  assert.equal(reads, 1);
});

test('imported prime glyphs in a calculus prompt render like LaTeX derivatives', () => {
  const expected = equation("w''(x)", 'prompt')?.omml;
  assert.ok(expected);
  assert.equal(equation('w′′(x)', 'prompt')?.omml, expected);
  assert.equal(equation('w″(x)', 'prompt')?.omml, expected);
});
