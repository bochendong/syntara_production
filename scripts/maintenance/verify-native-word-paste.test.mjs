import { test } from 'node:test';
import { sheetStarts } from '../../apps/native/src/components/word-paste-pagination.ts';
import assert from 'node:assert/strict';
import {
  capturePaste,
  matchesWordBody,
  wordMarkup,
  officeMathRuns,
  cellPayloads,
  embeddedPictures,
  isNativeFragment,
  restoreMath,
} from '../../apps/native/src/components/word-paste-data.ts';

import {
  applyOfficeParagraphs,
  paragraphXml,
} from '../../apps/native/src/components/word-paste-format.ts';

function paragraph(text) {
  const marks = { color: '336699', bold: true };
  return { kind: 'paragraph', runs: [{ text, marks }], inlines: [{ kind: 'text', text, marks }] };
}
function cells(...text) {
  return { kind: 'table', rows: text.map((t) => ({ cells: [{ blocks: [paragraph(t)] }] })) };
}
test('mixed clipboard captures all flavors before DataTransfer is invalidated', () => {
  const data = new Map([
    ['text/plain', '图前 图后'],
    ['text/html', '<p>图前<img>图后</p>'],
    ['application/rtf', 'rtf'],
  ]);
  const file = new File(['x'], 'test.png', { type: 'image/png' });
  const source = capturePaste({ getData: (key) => data.get(key) ?? '' }, [file]);
  data.clear();
  assert.deepEqual(source, {
    text: '图前 图后',
    html: '<p>图前<img>图后</p>',
    rtf: 'rtf',
    images: [file],
  });
  assert.equal(isNativeFragment(['image/png', 'text/html']), false);
  assert.equal(isNativeFragment(['text/plain', 'application/x-superdoc-v2-fragment-v2.2']), true);
});
test('RTF images only use typed local bytes, in order; no path or binary guessing', () => {
  const png = String.raw`{\pict\pngblip\picw1 89504E47
 0D0A1a0a00}`;
  const jpeg = String.raw`{\pict\jpegblip ffd8ff00}`;
  assert.deepEqual(embeddedPictures(png + jpeg), [
    'data:image/png;base64,iVBORw0KGgoA',
    'data:image/jpeg;base64,/9j/AA==',
  ]);
  for (const v of [
    'file:///image.png',
    png.replace('8950', '4e50'),
    jpeg.replace('ff00', 'ff0'),
    String.raw`\bin3` + png,
  ])
    assert.deepEqual(embeddedPictures(v), []);
  assert.throws(() => embeddedPictures(jpeg.repeat(17)));
});
test('two inline equations and a table equation retain separate styled leaves and original order', () => {
  const p = paragraph('前TOKEN0Z中TOKEN1Z后'),
    t = cells('TOKEN2Z');
  const result = restoreMath(
    { version: 'v2.1', blocks: [p, t] },
    ['fraction', 'sum', 'matrix'],
    'TOKEN',
  );
  assert.equal(result.version, 'v2.2');
  assert.deepEqual(
    p.inlines.map((i) => i.text ?? i.omml),
    ['前', 'fraction', '中', 'sum', '后'],
  );
  assert.deepEqual(
    p.runs.map((r) => r.text),
    ['前', '中', '后'],
  );
  for (const run of p.runs) assert.deepEqual(run.marks, { color: '336699', bold: true });
  const cell = t.rows[0].cells[0].blocks[0];
  assert.deepEqual(cell.runs, []);
  assert.deepEqual(cell.inlines, [{ kind: 'math', omml: 'matrix' }]);
});
test('a lost math token rejects the entire conversion before document mutation', () => {
  assert.throws(() => restoreMath({ blocks: [paragraph('前后')] }, ['missing'], 'TOKEN'));
});
test('cell paste validates the complete grid before any overwrite', () => {
  const t = cells('第一行', '第二行');
  assert.deepEqual(cellPayloads({ blocks: [t] }, 2, 1), [
    [[paragraph('第一行')]],
    [[paragraph('第二行')]],
  ]);
  for (const shape of [
    [1, 2],
    [2, 2],
    [1, 1],
  ])
    assert.equal(cellPayloads({ blocks: [t] }, ...shape), undefined);
  assert.equal(cellPayloads({ blocks: [t, paragraph('尾')] }, 2, 1), undefined);
  t.rows[0].cells[0].vMerge = 'restart';
  assert.equal(cellPayloads({ blocks: [t] }, 2, 1), undefined);
  const p = paragraph('单值');
  assert.deepEqual(cellPayloads({ blocks: [p] }, 2, 2), [[[p]]]);
});

test('Word body comparison accepts linearized formulas but rejects partial or unrelated handouts', () => {
  assert.ok(matchesWordBody('课件\r\nA = x^2 + 1/2\t第一章\n第二章', '课件A=x2+12第一章第二章'));
  assert.ok(matchesWordBody('例题一：a − b = 𝑥', '例题一：a-b=𝑥'));
  assert.equal(matchesWordBody('第一章', '第一章第二章'), false);
  assert.equal(matchesWordBody('课件A第二章', '课件B第二章'), false);
  assert.equal(matchesWordBody(' ', ''), false);
});
test('Word image and textbox markup survives while equation fallback images are excluded', () => {
  const box =
    '<!--[if gte vml 1]><v:textbox><![if !mso]><table><tr><td><![endif]><p>标题</p><![if !mso]></td></tr></table><![endif]></v:textbox><![endif]-->';
  const img = '<v:imagedata src="file:///tmp/a.png"/>';
  const eq =
    '<!--[if gte msEquation 12]><m:oMath><m:r>x</m:r></m:oMath><![endif]--><![if !msEquation]><v:shape><v:imagedata src="file:///tmp/b.emz"/></v:shape><![endif]>';
  assert.equal(
    wordMarkup(box + eq + img),
    '<v:textbox><p>标题</p></v:textbox><m:oMath><m:r>x</m:r></m:oMath>' + img,
  );
  assert.equal(
    wordMarkup('<img src="data:image/png;base64,AA==">'),
    '<img src="data:image/png;base64,AA==">',
  );
});
test('Mac Word HTML direct math runs preserve properties and nested elements', () => {
  const pr = '<m:rPr><m:sty m:val="p"/></m:rPr>';
  const formula =
    '<m:sSup><m:e><i><span lang="en"><m:r>' +
    pr +
    'x</m:r></span></i></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup>';
  assert.equal(
    officeMathRuns(formula),
    '<m:sSup><m:e><m:r>' +
      pr +
      '<m:t>x</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup>',
  );
});
test('RTF nested picture identifiers do not hide embedded PNG bytes', () => {
  assert.deepEqual(embeddedPictures('{\\pict\\pngblip{\\*\\blipuid 0000}89504E470D0A1a0a00}'), [
    'data:image/png;base64,iVBORw0KGgoA',
  ]);
});

function officeParagraph(style, heading = 0, border) {
  return paragraphXml(
    {
      style,
      parentElement: { closest: () => border && { style: border } },
      querySelector: () => null,
      getAttribute: () => null,
    },
    heading,
  );
}

test('Word titles retain full paragraph shading and the border from the outer wrapper', () => {
  const title = officeParagraph({ fontSize: '16pt', textAlign: 'center' }, 0, {
    backgroundColor: 'rgb(8, 112, 185)',
    borderLeftWidth: '3pt',
    borderLeftColor: 'rgb(255, 192, 0)',
    borderLeftStyle: 'solid',
  });
  assert.match(title, /<w:left w:val="single" w:sz="24" w:space="0" w:color="FFC000"/);
  assert.match(title, /w:fill="0870B9"/);
  assert.match(title, /<w:jc w:val="center"/);
  assert.match(title, /<w:sz w:val="32"/);
  const heading = officeParagraph(
    { fontSize: '12pt', lineHeight: '125%', backgroundColor: 'rgb(233, 236, 247)' },
    1,
  );
  assert.match(heading, /w:fill="E9ECF7"/);
  assert.match(heading, /w:line="300" w:lineRule="auto"/);
  assert.match(heading, /<w:outlineLvl w:val="0"/);
  assert.match(heading, /<w:sz w:val="24"/);
});

test('Word list indentation, page breaks and direct spacing survive export without copying arbitrary CSS', () => {
  const xml = officeParagraph({
    marginLeft: '22pt',
    textIndent: '-22pt',
    lineHeight: '13.5pt',
    marginTop: '8px',
    pageBreakBefore: 'always',
    textAlign: 'center"/><w:invalid',
  });
  assert.match(xml, /w:left="440" w:right="0" w:hanging="440"/);
  assert.match(xml, /w:before="120" w:after="0" w:line="270" w:lineRule="atLeast"/);
  assert.match(xml, /<w:pageBreakBefore\/>/);
  assert.doesNotMatch(xml, /invalid/);
});

test('restore repeated text, table cells, empty paragraphs and math using separate transient markers', () => {
  const p = paragraph('TESTP0ZAnd'),
    blank = paragraph('TESTP1Z'),
    table = cells('TESTP2ZAnd', 'TESTP3ZTEST0Z');
  const f = { blocks: [p, blank, table] };
  const formats = ['title', 'blank', 'cell', 'formula'];
  applyOfficeParagraphs(f, 'TESTP', formats);
  const [c, m] = table.rows.map((r) => r.cells[0].blocks[0]);
  assert.deepEqual(
    [p, blank, c, m].map((b) => b.pPrXml),
    formats,
  );
  assert.deepEqual(p.runs, paragraph('And').runs);
  assert.deepEqual(c.inlines, paragraph('And').inlines);
  assert.deepEqual(blank.runs, []);
  assert.equal(blank.complete, true);
  restoreMath(f, ['sum'], 'TEST');
  assert.deepEqual(m.inlines, [{ kind: 'math', omml: 'sum' }]);
  assert.doesNotMatch(JSON.stringify(f), /TEST/);
});

test('Word HTML puts literal space flags after script and style, but OMML requires them first', () => {
  const style = '<m:scr m:val="roman"/><m:sty m:val="bi"/>';
  const expected = '<m:r><m:rPr><m:lit/>' + style + '</m:rPr><m:t> </m:t></m:r>';
  assert.equal(officeMathRuns('<m:r><m:rPr>' + style + '<m:lit/></m:rPr> </m:r>'), expected);
  assert.equal(officeMathRuns(expected), expected);
});

test('Word RTF extracts nested body pictures once even with a large alternate rendering', () => {
  const image = String.raw`{\pict{\*\picprop{\sp{\sn shapeType}{\sv 75}}}\picw42\pngblip\bliptag255{\*\blipuid ABCD}89504E470D0A1A0A00}`;
  const rtf = String.raw`{\rtf1{\headerl${image}}{\footerr${image}}{\*\shppict${image}}{\nonshppict${image}}}`;
  assert.deepEqual(embeddedPictures(rtf), ['data:image/png;base64,iVBORw0KGgoA']);
  assert.deepEqual(
    embeddedPictures(rtf.replace('nonshppict', 'nonshppict ' + '0'.repeat(21 * 1024 * 1024))),
    embeddedPictures(rtf),
  );
  assert.deepEqual(embeddedPictures(rtf.slice(0, -1)), []);
  assert.deepEqual(embeddedPictures(image.replace('0D0A1A0A', '00000000')), []);
});

test('pictures between text and math retain the correct asset even in a table', () => {
  const pic = { kind: 'image', assetId: 'office-0', widthPx: 150, heightPx: 84 };
  const block = cells('图TOKEN1Z和TOKEN0Z');
  restoreMath({ version: 'v2.1', blocks: [block] }, ['sum', pic], 'TOKEN');
  const p = block.rows[0].cells[0].blocks[0];
  assert.deepEqual(
    p.inlines.map((i) => i.text ?? i.omml ?? i),
    ['图', pic, '和', 'sum'],
  );
  assert.deepEqual(
    p.runs.map((i) => i.text),
    ['图', '和'],
  );
});

test('infer only padded sheets and never duplicate manual page starts', () => {
  const lines = Array.from({ length: 60 }, (_, i) => ({
    height: 31,
    empty: i % 20 >= 10,
    heading: i % 20 === 0,
    manual: false,
    reserve: 0,
  }));
  assert.deepEqual(sheetStarts(lines, 640), [20, 40]);
  assert.deepEqual(
    sheetStarts(
      lines.map((l) => ({ ...l, empty: false })),
      640,
    ),
    [],
  );
  lines[20].manual = true;
  assert.deepEqual(sheetStarts(lines, 640), [40]);
  assert.deepEqual(sheetStarts(lines.slice(0, 20), 640), []);
});
