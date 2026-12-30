import assert from 'node:assert/strict';
import test from 'node:test';
import { Document, DOMParser, Element, XMLSerializer } from '@xmldom/xmldom';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { practiceDocument, isWordQuestion } = load(
  '../../apps/native/src/components/chat-rich/word-question.ts',
);
const { insertAnswerTable } = load(
  '../../apps/native/src/components/chat-rich/word-table-answer.ts',
);
const { readBankWordTable, readTableCells } = load(
  '../../apps/native/src/components/chat-rich/word-answer.ts',
);
const { writtenGrid, writtenGridCells, writtenGridText, writtenNotes } = load(
  '../../apps/native/src/components/problem-bank/written-grid.ts',
);
const { wordDocument } = load('../../apps/native/src/ai/workspace-word.ts');
const { equation } = load('../../apps/native/src/components/word-insert.ts');
const { paintCodeLines } = load('../../apps/native/src/components/handout/answer-code.ts');
const { wordRowHeights, tallestRows } = load(
  '../../apps/native/src/components/handout/answer-rows.ts',
);
const { examplePaper, pythonColors } = load('../../lib/code/format.ts');

test('live Word code colors survive split runs, wrapped comments and multiline strings', () => {
  const doc = new DOMParser().parseFromString('<p/>', 'application/xml');
  const chunks = [
    ['ret', 'urn pr', 'int("Hi 🐍", 4', '2) # 中', '文'],
    ['s = """abc'],
    ['def"""'],
    ['plain = ', '1'],
  ];
  const lines = chunks.map((line) => line.map((text) => doc.createTextNode(text)));
  const painted = [];
  paintCodeLines(lines, (node, start, end, color) => {
    assert.ok(start >= 0 && start < end && end <= node.length);
    painted.push([node.data.slice(start, end), color]);
  });
  assert.deepEqual(painted, [
    ['ret', pythonColors.keyword],
    ['urn', pythonColors.keyword],
    ['pr', pythonColors.builtin],
    ['int', pythonColors.builtin],
    ['"Hi 🐍"', pythonColors.string],
    ['4', pythonColors.number],
    ['2', pythonColors.number],
    ['# 中', pythonColors.comment],
    ['文', pythonColors.comment],
    ['"""abc', pythonColors.string],
    ['def"""', pythonColors.string],
    ['1', pythonColors.number],
  ]);
  assert.deepEqual(
    lines.map((line) => line.map((node) => node.data)),
    chunks,
  );
});

test('a bilingual matrix restores its draft only for the protected row and column labels', () => {
  const en = 'Complete the table.\n| A | Yes | No |\n|---|---|---|\n| B | Fill in | Fill in |';
  const zh = '完成表格。\n| 甲 | 是 | 否 |\n|---|---|---|\n| 乙 | 待填 | 待填 |';
  const grid = (stem, other) =>
    writtenGrid({ type: 'short_answer', stem, translations: { other: { stem: other } } }).table;
  const cells = { '1:c1': '$x=3$', '1:c2': '4', [writtenNotes]: 'Proof' };
  const draft = writtenGridText(grid(en, zh), cells);
  assert.deepEqual(writtenGridCells(grid(zh, en), draft), cells);
  const forged = draft.replace('| B |', '| C |');
  assert.deepEqual(writtenGridCells(grid(zh, en), forged), { [writtenNotes]: forged });
  const moreRows = en + '\n| C | Fill in | Fill in |';
  const longer = writtenGridText(grid(moreRows, zh), cells);
  assert.deepEqual(writtenGridCells(grid(zh, moreRows), longer), { [writtenNotes]: longer });
  const translatedOnly = writtenGrid({ type: 'short_answer', stem: zh }, en);
  assert.deepEqual(writtenGridCells(translatedOnly.table, draft), cells);
});

Object.assign(globalThis, { DOMParser, XMLSerializer });
Document.prototype.querySelector = function (name) {
  return this.getElementsByTagName(name)[0] ?? null;
};
Element.prototype.append = function (...nodes) {
  for (const node of nodes) this.appendChild(node);
};
Element.prototype.prepend = function (node) {
  this.insertBefore(node, this.firstChild);
};
Element.prototype.remove = function () {
  this.parentNode.removeChild(this);
};

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const val = (node, name = 'val') => node.getAttributeNS(word, name);
const byName = (node, name) => [...node.getElementsByTagNameNS(word, name)];
async function save({ doc, zip }) {
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  return zip.generateAsync({ type: 'blob' });
}
const content = {
  type: 'table',
  columns: [
    { id: 'expression', role: 'given', cellKind: 'code', header: 'Expression' },
    { id: 'value', role: 'answer', cellKind: 'python_value', header: 'Python value' },
  ],
  rows: ['-2 ** 2', '17 // -3', '17 % -3', '(-2) ** 2'].map((code, index) => ({
    id: ['a', 'b', '12', 'item-4'][index],
    cells: { expression: code },
  })),
};
const prompt = {
  course: 'CSC108',
  number: 1,
  title: 'Exam',
  language: 'en-US',
  question: 'Give the Python value of each expression.',
  table: { content, cells: {} },
};

test('draft and read-only Word copies share row minima, including wrapped and split rows', async () => {
  const view = (cells) => ({
    querySelectorAll: () =>
      cells.map(([id, height]) => ({
        dataset: { sdCellId: 'tbl:00000001.' + id },
        style: { height: height + 'px' },
      })),
  });
  const header = ['r0.c0', 33.3333];
  const reference = view([
    header,
    ['r1.c0', 84],
    ['r1.c1', 84],
    ['r2.c0', 42],
    header,
    ['r3.c0', 42],
    ['r4.c0', 42],
  ]);
  const record = view([
    header,
    ['r1.c0', 42],
    ['r2.c0', 58],
    header,
    ['r2.c0', 40],
    ['r3.c0', 42],
    ['r4.c0', 42],
  ]);
  assert.equal(wordRowHeights(view([header]), 5), undefined);
  const rowMinima = tallestRows([wordRowHeights(reference, 5), wordRowHeights(record, 5)]);
  assert.deepEqual(rowMinima, [500, 1260, 1470, 630, 630]);
  for (const cells of [{}, { 'a:value': '4' }, { 'b:value': '9' }]) {
    const { source } = await practiceDocument({ text: '' }, prompt);
    const sheet = await wordDocument(source);
    await insertAnswerTable(sheet, { content, cells, rowMinima }, 8640, false);
    const heights = byName(sheet.body, 'trHeight');
    assert.deepEqual(
      heights.map((h) => Number(val(h))),
      rowMinima,
    );
    assert.ok(heights.every((h) => val(h, 'hRule') === 'atLeast'));
    const restored = readTableCells(sheet.body, content, []);
    for (const { id } of content.rows)
      assert.equal(restored[id + ':value'], cells[id + ':value'] ?? '');
  }
});

test('editable payoff matrix and follow-up prose form one short answer, without the locked stem', async () => {
  const stem =
    'Payoffs.\n| A / B | C | D |\n| --- | --- | --- |\n| E | 待填写 | 待填写 |\n| F | 待填写 | 待填写 |';
  const grid = writtenGrid({ type: 'short_answer', stem });
  assert.equal(grid.prompt, 'Payoffs.');
  assert.equal(
    writtenGrid({ type: 'short_answer', stem: stem.replace('待填写', '(3,1)') }),
    undefined,
  );
  assert.equal(writtenGrid({ type: 'choice', stem }), undefined);
  const cells = {
    '1:c1': '(3,4)',
    '1:c2': '(0,0)',
    '2:c1': '1 | 2',
    '2:c2': 'D\nC',
    [writtenNotes]: 'My reasoning.\nNext.',
  };
  const text = writtenGridText(grid.table, cells);
  assert.doesNotMatch(text, /Payoffs|待填写/);
  assert.deepEqual(writtenGridCells(grid.table, text), cells);
  assert.equal(writtenGridText(grid.table, {}), '');
  assert.deepEqual(writtenGridCells(grid.table, 'Prior answer'), {
    [writtenNotes]: 'Prior answer',
  });
  const view = { ...prompt, question: grid.prompt, table: { content: grid.table, cells } };
  const { source } = await practiceDocument({ text }, view);
  const doc = await wordDocument(source);
  assert.deepEqual(
    Array.from(doc.body.children, (n) => n.localName),
    ['sdt', 'tbl', 'p', 'p', 'sectPr'],
  );
  assert.deepEqual(await readBankWordTable(source, grid.table), cells);
  const restored = await practiceDocument({ text, word: source }, view);
  assert.deepEqual(await readBankWordTable(restored.source, grid.table), cells);
});

test('iteration tables keep the Python setup, lock givens and round-trip optional rows and notes', async () => {
  const stem = [
    'Complete the table for each iteration.',
    '~~~python',
    'while value > 0:',
    '    value -= 1',
    '~~~',
    '| Iteration number | \x60value\x60 | \x60count\x60 |',
    '|---:|---:|---:|',
    '| 0 | 3 | 0 |',
    '| 1 | {{value_one}} | {{counter_one}} |',
    '|   |   |   |',
  ].join('\n');
  const { table, prompt: question } = writtenGrid({ type: 'short_answer', stem });
  assert.match(question, /~~~python/);
  assert.doesNotMatch(question, /Iteration number|\{\{/);
  const cells = {
    '2:c1': '2',
    '2:c2': '1',
    '3:c0': '',
    '3:c1': '',
    '3:c2': '',
    [writtenNotes]: 'Optional row.',
  };
  const forged = { ...cells, '1:c1': 'tampered', '2:c0': '42' };
  const text = writtenGridText(table, forged);
  assert.doesNotMatch(text, /tampered|42|~~~|\{\{/);
  assert.deepEqual(writtenGridCells(table, text), cells);
  const tampered = text.replace('| 0 | 3 |', '| 0 | 4 |');
  assert.deepEqual(writtenGridCells(table, tampered), { [writtenNotes]: tampered });
  const view = { ...prompt, question, table: { content: table, cells: forged } };
  const { source } = await practiceDocument({ text }, view);
  const { body } = await wordDocument(source);
  const rows = byName(body.children[1], 'tr');
  assert.deepEqual(
    byName(rows[0], 'tc').map((cell) => cell.textContent),
    ['Iteration number', 'value', 'count'],
  );
  assert.deepEqual(
    byName(rows[1], 'tc').map((cell) => cell.textContent),
    ['0', '3', '0'],
  );
  assert.deepEqual(
    rows.map((row) => byName(row, 'lock').length),
    [3, 3, 1, 0],
  );
  assert.deepEqual(await readBankWordTable(source, table), cells);
  const restored = await practiceDocument({ text, word: source }, view);
  assert.deepEqual(await readBankWordTable(restored.source, table), cells);
  assert.equal(writtenGrid({ type: 'short_answer', stem: stem.replace('~~~\n|', '|') }), undefined);
});

test('translation examples remain locked while logic is typeset and Python answers stay literal', async () => {
  const stem = [
    'Translate these statements into Python.',
    '| Propositional logic | Python translation |',
    '|---|---|',
    '| $p \\lor q$ | \x60p or q\x60 (given example) |',
    '| $\\neg p$ | |',
  ].join('\n');
  const { table, prompt: question } = writtenGrid({ type: 'short_answer', stem });
  assert.equal(table.columns[1].cellKind, 'code');
  const cells = { '2:c1': 'not p', [writtenNotes]: 'First part.' };
  const { source } = await practiceDocument(
    { text: '' },
    { ...prompt, question, table: { content: table, cells } },
  );
  const { body } = await wordDocument(source);
  const rows = byName(body.children[1], 'tr');
  const example = byName(rows[1], 'tc')[2];
  assert.equal(example.textContent, 'p or q (given example)');
  const colors = byName(example, 'r').map((run) => [run.textContent, val(byName(run, 'color')[0])]);
  assert.deepEqual(
    colors.find(([text]) => text === 'or'),
    ['or', pythonColors.keyword],
  );
  assert.deepEqual(colors.at(-1), [' (given example)', '161D28']);
  assert.equal(rows[2].getElementsByTagNameNS('*', 'oMath').length, 1);
  assert.deepEqual(
    rows.map((row) => byName(row, 'lock').length),
    [3, 3, 2],
  );
  assert.deepEqual(await readBankWordTable(source, table), cells);
});

test('the answer is one Word table with locked row labels, headers and given expressions', async () => {
  const { source } = await practiceDocument({ text: 'ignored' }, prompt);
  const { body } = await wordDocument(source);
  const [question, table, section] = body.children;
  assert.equal(body.children.length, 3);
  assert.ok(isWordQuestion(question));
  assert.equal(table.localName, 'tbl');
  const width = Number(val(byName(section, 'pgSz')[0], 'w'));
  assert.equal(width, 11906);
  assert.equal(val(byName(section, 'pgSz')[0], 'h'), '16838');
  const margins = byName(section, 'pgMar')[0];
  const grid = byName(table, 'gridCol').map((n) => Number(val(n, 'w')));
  assert.equal(grid.length, 3);
  assert.ok(
    grid.reduce((sum, n) => sum + n, 0) <=
      width - Number(val(margins, 'left')) - Number(val(margins, 'right')),
  );
  assert.equal(byName(table, 'tr').length, 5);
  for (const [i, row] of byName(table, 'tr').entries()) {
    const columns = byName(row, 'tc');
    assert.deepEqual(
      columns.map((n) => n.textContent),
      i
        ? [['a', 'b', '12', '4'][i - 1], content.rows[i - 1].cells.expression, '']
        : ['', 'Expression', 'Python value'],
    );
    for (const [j, cell] of columns.entries()) {
      if (j) {
        const padding = byName(cell, 'tcMar')[0];
        assert.equal(val(byName(padding, 'left')[0], 'w'), '135');
        assert.equal(val(byName(padding, 'right')[0], 'w'), '135');
      }
      if (i && j === 2) {
        assert.equal(val(byName(cell, 'rFonts')[0], 'ascii'), examplePaper.font);
        assert.equal(byName(cell, 'sdt').length, 0);
        assert.equal(byName(cell, 'p').length, 1);
      } else {
        assert.equal(val(byName(cell, 'lock')[0]), 'sdtContentLocked');
        assert.equal(val(byName(cell, 'tag')[0]), `syntara.practice.fixed.${i}.${j}`);
      }
    }
  }
});

test('only dense embedded grids tighten the supplied code, leaving answer cells editable', async () => {
  const rows = Array.from({ length: 8 }, (_, index) => ({
    id: String(index + 1),
    cells: {
      expression: 'def scale(x):\n    y = x * 2\n    return y\nprint(scale(' + index + '))',
    },
  }));
  const grid = { ...content, rows };
  const cells = Object.fromEntries(rows.map(({ id }) => [id + ':value', '']));
  cells['1:value'] = Array.from({ length: 60 }, (_, i) => 'line ' + i).join('\n');
  const { source } = await practiceDocument({ text: '' }, prompt);
  const sheet = await wordDocument(source);
  const inspect = (height, body = sheet.body) => {
    const row = byName(body, 'tr')[1];
    const [, given, editable] = byName(row, 'tc');
    assert.equal(val(byName(given, 'lock')[0]), 'sdtContentLocked');
    assert.equal(byName(given, 'p').length, 4);
    const spacing = byName(given, 'spacing');
    assert.equal(spacing.length, 4);
    for (const line of spacing) {
      assert.equal(val(line, 'line'), height);
      assert.equal(val(line, 'lineRule'), 'atLeast');
    }
    assert.equal(byName(editable, 'lock').length, 0);
    assert.equal(byName(editable, 'p').length, 60);
    assert.equal(val(byName(editable, 'spacing')[0], 'line'), '280');
    assert.equal(byName(row, 'cantSplit').length, 0);
  };
  await insertAnswerTable(sheet, { content: grid, cells }, 8640, false);
  inspect('330');
  const embeddedHeight = 10920;
  await insertAnswerTable(
    sheet,
    { content: { ...grid, rows: rows.slice(0, 2) }, cells, embeddedHeight },
    8640,
    false,
  );
  inspect('330');
  await insertAnswerTable(sheet, { content: grid, cells, embeddedHeight }, 8640, false);
  inspect('255');
  const reopened = await wordDocument(await save(sheet));
  await insertAnswerTable(reopened, { content: grid, cells: {}, embeddedHeight }, 8640, true);
  inspect('255', reopened.body);
  assert.deepEqual(readTableCells(reopened.body, grid, []), cells);
});

test('a long answer grid repeats its intact header and lets each editable row split', async () => {
  const table = {
    ...content,
    rows: Array.from({ length: 40 }, (_, i) => ({
      id: String(i + 1),
      cells: { expression: `print(${i})` },
    })),
  };
  const cells = Object.fromEntries(table.rows.map(({ id }) => [id + ':value', 'row ' + id]));
  cells['1:value'] = Array.from({ length: 120 }, (_, i) => 'output ' + i).join('\n');
  const exam = { ...prompt, pageHeader: true, table: { content: table, cells } };
  const { source } = await practiceDocument({ text: '' }, exam);
  const restored = await practiceDocument(
    { text: '', word: source },
    { ...exam, table: { content: table, cells: {} } },
  );
  for (const file of [source, restored.source]) {
    const { body } = await wordDocument(file);
    assert.equal(byName(body, 'tbl').length, 1);
    const [header, ...rows] = byName(body, 'tr');
    assert.equal(byName(header, 'tblHeader').length, 1);
    assert.equal(byName(header, 'cantSplit').length, 1);
    assert.equal(rows.length, table.rows.length);
    for (const row of rows) {
      assert.equal(val(byName(row, 'trHeight')[0], 'hRule'), 'atLeast');
      for (const tag of ['tblHeader', 'cantSplit', 'keepNext', 'keepLines', 'noWrap'])
        assert.equal(byName(row, tag).length, 0);
    }
    assert.deepEqual(await readBankWordTable(file, table), cells);
  }
});

test('real OMML values and multiple paragraphs survive a save, reopen and page resize', async () => {
  const cells = {
    'b:value': '-6',
    '12:value': '\n A\n\nB  \n',
    'item-4:value': '\\frac{1}{2}',
  };
  const { source } = await practiceDocument({ text: '' }, { ...prompt, table: { content, cells } });
  const opened = await wordDocument(source);
  const row = byName(opened.body, 'tr')[1];
  const [, given, answer] = byName(row, 'tc');
  const math = new DOMParser().parseFromString(
    equation('-4.0').omml,
    'application/xml',
  ).documentElement;
  byName(answer, 'p')[0].append(opened.doc.importNode(math, true));
  byName(given, 't')[0].textContent = 'tampered prompt';
  const saved = await save(opened);
  const expected = { ...cells, 'a:value': '-4.0' };
  assert.deepEqual(await readBankWordTable(saved, content), expected);
  const { source: restored } = await practiceDocument({ text: '', word: saved }, prompt);
  assert.deepEqual(await readBankWordTable(restored, content), expected);
  const { body } = await wordDocument(restored);
  assert.equal(body.getElementsByTagNameNS('*', 'oMath').length, 2);
  assert.equal(byName(body, 'tbl').length, 1);
  assert.match(body.textContent, /-2 \*\* 2/);
  assert.doesNotMatch(body.textContent, /tampered prompt/);
});

test('embedded Word grids keep rich answers, but never submit fixed text, formulas or images', async () => {
  const grid = {
    ...content,
    assets: { images: [{ id: 'graph', role: 'question', src: 'mock' }] },
    columns: [{ ...content.columns[0], cellKind: 'text' }, content.columns[1]],
    rows: [
      { id: 'a', cells: { expression: 'Let $x^2$ be `y`' } },
      { id: 'b', cells: { expression: '![Plot](graph)' } },
    ],
  };
  const { source } = await practiceDocument({ text: '' }, prompt);
  const sheet = await wordDocument(source);
  sheet.body.children[0].remove();
  function image(id) {
    const node = sheet.element('drawing');
    const blip = sheet.doc.createElementNS(
      'http://schemas.openxmlformats.org/drawingml/2006/main',
      'a:blip',
    );
    blip.setAttributeNS(
      'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
      'r:embed',
      id,
    );
    node.append(blip);
    return node;
  }
  const picture = async (asset, printed, width) => {
    assert.equal(asset.alt, 'Plot');
    assert.ok(width > 0 && width < 8640);
    return image('promptRel');
  };
  const cells = { 'a:value': '    print(x)\n  ', 'b:value': '\\frac{1}{2}' };
  await insertAnswerTable(sheet, { content: grid, cells }, 8640, false, picture);
  const rows = byName(sheet.body, 'tr');
  assert.equal(sheet.body.getElementsByTagNameNS('*', 'oMath').length, 2);
  assert.equal(byName(rows[2], 'drawing').length, 1);
  const first = byName(rows[1], 'tc').at(-1);
  byName(first, 'p').at(-1).append(image('answerRel'));
  for (const restore of [false, true]) {
    if (restore) await insertAnswerTable(sheet, { content: grid, cells: {} }, 8640, true, picture);
    const ids = [];
    const saved = readTableCells(sheet.body, grid, ids);
    assert.deepEqual(saved, { ...cells, 'a:value': '    print(x)\n  【图1】' });
    assert.deepEqual(ids, ['answerRel']);
    assert.equal(byName(sheet.body, 'tbl').length, 1);
  }
});

test('malformed tables cannot silently shift answers or submit the question', async () => {
  const { source } = await practiceDocument({ text: '' }, prompt);
  for (const tag of ['sdt', 'tbl', 'tr', 'tc']) {
    const document = await wordDocument(source);
    byName(document.body, tag)[0].remove();
    await assert.rejects(readBankWordTable(await save(document), content), /题面|表格/);
  }
  const moved = await wordDocument(source);
  const [, first, second] = byName(moved.body, 'tr');
  first.parentNode.insertBefore(second, first);
  await assert.rejects(readBankWordTable(await save(moved), content), /表格/);
  const merged = await wordDocument(source);
  byName(merged.body, 'tcPr')[0].append(merged.element('gridSpan', { val: '2' }));
  await assert.rejects(readBankWordTable(await save(merged), content), /表格/);
});

test('multiple answer columns preserve exact code and output, including blank lines', async () => {
  const table = {
    ...content,
    rows: content.rows.slice(0, 1),
    columns: [
      content.columns[0],
      { id: 'code', role: 'answer', cellKind: 'code', header: 'Code' },
      { id: 'out', role: 'answer', cellKind: 'output', header: 'Output' },
    ],
  };
  const cells = { 'a:code': '  x ^ y\n', 'a:out': '\n\n017.000\n  1 ^ 2\n' };
  const { source } = await practiceDocument(
    { text: '' },
    { ...prompt, table: { content: table, cells } },
  );
  assert.deepEqual(await readBankWordTable(source, table), cells);
});

test('long locked Python lines fit without borrowing the whole output column', async () => {
  for (const example of [
    '    return source.readline().strip()',
    'write_spending_report("lunch.txt", "report.txt", "NBA", 12)',
  ]) {
    const contentWithCode = {
      ...content,
      rows: [{ id: 'a', cells: { expression: example } }],
    };
    const cells = { 'a:value': 'Output' };
    const { source } = await practiceDocument(
      { text: '' },
      { ...prompt, table: { content: contentWithCode, cells } },
    );
    const { body } = await wordDocument(source);
    const table = byName(body, 'tbl')[0];
    const [, code, output] = byName(table, 'gridCol').map((n) => Number(val(n, 'w')));
    const cell = byName(byName(table, 'tr')[1], 'tc')[1];
    assert.equal(cell.textContent, example);
    const size = Number(val(byName(cell, 'sz')[0]));
    assert.ok(size >= 17 && size <= 21);
    assert.ok(code - 270 >= size * 6.03 * example.length);
    assert.ok(output >= (code + output) * 0.24);
    assert.deepEqual(await readBankWordTable(source, contentWithCode), cells);
  }
});

test('a wide numeric grid keeps full-width unit labels together and preserves each answer key', async () => {
  const measurement = {
    ...content,
    columns: [
      { id: 'label', header: '距离 $s$（公里）', cellKind: 'text', role: 'given' },
      ...Array.from({ length: 7 }, (_, i) => ({
        id: 'c' + i,
        role: 'answer',
        cellKind: 'text',
        header: String(i),
      })),
    ],
    rows: [{ id: 'a', cells: { label: '时间 $d^{-1}(s)$（分钟）' } }],
  };
  const cells = Object.fromEntries(Array.from({ length: 7 }, (_, i) => ['a:c' + i, String(i * 5)]));
  const { source } = await practiceDocument(
    { text: '' },
    { ...prompt, table: { content: measurement, cells } },
  );
  const { body } = await wordDocument(source);
  const table = byName(body, 'tbl')[0];
  const [, label, ...answers] = byName(table, 'gridCol').map((n) => Number(val(n, 'w')));
  assert.ok(label >= 4 * 240 + 270);
  assert.equal(answers.length, 7);
  assert.ok(answers.every((w) => w >= label / 2));
  assert.deepEqual(await readBankWordTable(source, measurement), cells);
});
