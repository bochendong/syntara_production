import assert from 'node:assert/strict';
import test from 'node:test';
import { Document, DOMParser, Element, XMLSerializer } from '@xmldom/xmldom';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { practiceDocument, isWordQuestion } = load(
  '../../apps/native/src/components/chat-rich/word-question.ts',
);
const { readBankWordAnswer, readBankWordTable } = load(
  '../../apps/native/src/components/chat-rich/word-answer.ts',
);
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');
const { wordDocument } = load('../../apps/native/src/ai/workspace-word.ts');
const { problemPreviewFixtures } = load('../../apps/native/src/qa/problem-preview-fixtures.ts');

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
const find = (node, name) => [...node.getElementsByTagNameNS(word, name)];
const val = (node) => node?.getAttributeNS(word, 'val');
const shaded = (node) =>
  find(node, 'shd').some((s) => /^[\da-f]{6}$/i.test(s.getAttributeNS(word, 'fill')));
const colors = (node) =>
  new Set(
    find(node, 'r')
      .filter((r) => r.textContent.trim())
      .map((r) => val(find(r, 'color')[0])),
  );
const prompt = { course: 'CSC108', title: 'Quiz', number: 13 };

test('wide text previews use one readable font size without altering data or spacing', async () => {
  const lines = ['column A     B', '9'.repeat(71)];
  const question = ['~~~text', ...lines, '~~~'].join('\n');
  const { source } = await practiceDocument({ text: '' }, { ...prompt, question });
  const locked = (await wordDocument(source)).body.children[0];
  const rows = find(locked, 'p').filter(shaded);
  assert.deepEqual(
    rows.map((p) => p.textContent),
    lines,
  );
  assert.deepEqual(
    rows.map((p) => val(find(p, 'sz')[0])),
    ['19', '19'],
  );
});

test('Python trace sheets highlight only the locked code and return only student answers', async () => {
  const { publicContent } = problemPreviewFixtures.find((f) => f.id === 'table');
  const fields = wordFieldsFor(publicContent);
  const answers = {
    'r1:output': '4',
    'r2:output': 'print(123)',
    'r3:output': 'NOTHING',
    'r4:output': 'ERROR',
  };
  const { source } = await practiceDocument(
    { text: '' },
    {
      ...prompt,
      question: fields.prompt,
      table: { content: fields.table, cells: fields.toCells(answers) },
    },
  );
  const { body } = await wordDocument(source);
  const [locked, table] = body.children;
  assert.ok(isWordQuestion(locked));
  assert.equal(val(find(locked, 'lock')[0]), 'sdtContentLocked');
  const setup = find(locked, 'p').filter((p) => p.textContent === publicContent.setupCode);
  assert.equal(setup.length, 1);
  assert.ok(shaded(setup[0]));
  assert.ok(colors(setup[0]).size > 1);

  const rows = find(table, 'tr').slice(1);
  assert.equal(rows.length, publicContent.rows.length);
  for (const [i, row] of rows.entries()) {
    const [, code, answer] = find(row, 'tc');
    assert.equal(code.textContent, publicContent.rows[i].cells.code);
    assert.equal(val(find(code, 'lock')[0]), 'sdtContentLocked');
    assert.ok(shaded(code));
    assert.ok(colors(code).size > 1);
    assert.equal(find(answer, 'sdt').length, 0);
    assert.equal(shaded(answer), false);
    assert.equal(colors(answer).size, 1);
  }
  assert.deepEqual(await readBankWordTable(source, fields.table), answers);
});

test('Word code fences preserve blank lines, indentation, literal math and multiline Python string context', async () => {
  const lines = [
    'def f():',
    '    """first <&>',
    '',
    '    return $x$ {{value}}"""',
    '    return 42',
  ];
  const question = [
    'Read the following.',
    '```python',
    ...lines,
    '```',
    '```text',
    'print(42)',
    '```',
  ].join('\n');
  const { source, promptParagraphs } = await practiceDocument(
    { text: 'answer' },
    { ...prompt, question },
  );
  const { body } = await wordDocument(source);
  const [locked] = body.children;
  const paragraphs = find(locked, 'p');
  assert.equal(paragraphs.length, promptParagraphs);
  const start = paragraphs.findIndex((p) => p.textContent === lines[0]);
  assert.ok(start > 0);
  const block = paragraphs.slice(start, start + lines.length);
  assert.deepEqual(
    block.map((p) => p.textContent),
    lines,
  );
  assert.ok(colors(block[0]).size > 1);
  assert.deepEqual(colors(block[1]), colors(block[3]));
  assert.equal(colors(block[3]).size, 1);
  assert.ok(colors(block[4]).size > 1);
  const plain = paragraphs.find((p) => p.textContent === 'print(42)');
  assert.ok(plain);
  assert.equal(colors(plain).size, 1);
  assert.equal(await readBankWordAnswer(source), 'answer');
});
