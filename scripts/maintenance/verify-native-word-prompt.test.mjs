import assert from 'node:assert/strict';
import test from 'node:test';
import { Document, DOMParser, Element, XMLSerializer } from '@xmldom/xmldom';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { practiceDocument, isWordQuestion } = load(
  '../../apps/native/src/components/chat-rich/word-question.ts',
);
const { readBankWordAnswer } = load('../../apps/native/src/components/chat-rich/word-answer.ts');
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

const prompt = { course: 'CSC108', title: 'Quiz', number: 1, question: 'Read the figure.' };
const find = (node, name) => Array.from(node.getElementsByTagNameNS('*', name));

test('wide program data stays in a locked grid when controls are outside the document', async () => {
  const headers = [
    'Year',
    'Seeded area',
    'Harvested area',
    'Yield per acre',
    'Production',
    'Price',
  ];
  const values = ['1992', '2', '3', '4', '5', '6'];
  const question = [headers, headers.map(() => '---'), values].map((r) => r.join(' | ')).join('\n');
  const file = await practiceDocument({ text: '' }, { ...prompt, question, reserveResponse: true });
  const { body } = await wordDocument(file.source);
  const [locked] = body.children;
  assert.ok(isWordQuestion(locked));
  const [grid] = find(locked, 'tbl');
  assert.equal(find(grid, 'gridCol').length, 6);
  assert.deepEqual(
    find(grid, 'tr').map((r) => find(r, 'tc').map((c) => c.textContent)),
    [headers, values],
  );
  assert.equal(find(locked, 'p').at(-1).textContent, '');
});

test('ordering exercises retain the supplied letters in a locked Python example', async () => {
  const lines = ['A. while i < 2:', 'B. i += 1', 'C. print(i)'];
  const question = ['Order the fragments.', ...lines, 'A. prose', 'B. prose'].join('\n');
  const file = await practiceDocument({ text: '' }, { ...prompt, question });
  const { body } = await wordDocument(file.source);
  const [locked] = body.children;
  assert.deepEqual(
    find(locked, 'p')
      .filter((p) => find(p, 'shd').length)
      .map((p) => p.textContent),
    lines,
  );
  assert.equal(await readBankWordAnswer(file.source), '');
});

test('interactive sheets keep the entire document locked and reserve the answer under the last question', async () => {
  const { wordChoiceInstruction, wordCodePrompt } = load(
    '../../apps/native/src/components/problem-bank/word-exam-prompt.ts',
  );
  for (const id of ['single-choice', 'multiple-choice', 'code', 'code-slots']) {
    const { publicContent: content } = problemPreviewFixtures.find((f) => f.id === id);
    const source =
      content.type === 'code' ? wordCodePrompt(content, content.template, 'zh-CN') : content.stem;
    const file = await practiceDocument(
      { text: '' },
      {
        ...prompt,
        language: 'zh-CN',
        question: '阅读以下小问。',
        part: { label: 'a', prompt: source },
        answerHint: wordChoiceInstruction(content, 'zh-CN'),
        reserveResponse: true,
      },
    );
    const { body } = await wordDocument(file.source);
    const [locked] = body.children;
    assert.ok(isWordQuestion(locked));
    assert.deepEqual(
      Array.from(body.children, (node) => node.localName),
      ['sdt', 'sectPr'],
    );
    assert.equal(find(locked, 'lock')[0].getAttribute('w:val'), 'sdtContentLocked');
    const paragraphs = find(locked, 'p');
    assert.equal(paragraphs.length, file.promptParagraphs);
    const label = paragraphs.at(-2);
    if (content.type === 'choice') {
      const hint = id === 'single-choice' ? '选择一项' : '选择所有符合条件的选项';
      assert.deepEqual(
        find(label, 't').map((t) => t.textContent),
        ['作答', hint],
      );
      const [stop, tab] = find(label, 'tab');
      assert.equal(stop.getAttribute('w:val'), 'right');
      const inset = Number(find(label, 'ind')[0].getAttribute('w:left'));
      assert.equal(inset, 210);
      assert.equal(
        Number(stop.getAttribute('w:pos')) + inset,
        Number(find(paragraphs[0], 'tab')[0].getAttribute('w:pos')),
      );
      assert.equal(tab.parentNode, find(label, 'r')[1]);
    } else assert.equal(label.textContent, '作答');
    assert.equal(paragraphs.at(-1).textContent, '');
    assert.equal(find(paragraphs.at(-1), 'spacing')[0].getAttribute('w:lineRule'), 'exact');
    assert.equal(find(body, 'pgSz')[0].getAttribute('w:h'), '16838');
    assert.doesNotMatch(locked.textContent, /\{\{condition\}\}|\{\{increment\}\}/);
    if (id === 'code') assert.match(locked.textContent, /只累加 3 与 5/);
  }
});

test('editable memory diagrams remove the replaced image and never solve a blank', () => {
  const { wordMemoryView } = load(
    '../../apps/native/src/components/problem-bank/word-memory-view.ts',
  );
  const { wordDisplayText, questionImages } = load(
    '../../apps/native/src/components/problem-bank/word-exam-prompt.ts',
  );
  const original = {
    type: 'fill_blank',
    stemTemplate: 'old',
    blankLayout: 'figure',
    blanks: [{ id: 'v' }],
    assets: { images: [{ id: 'legacy' }] },
    memoryDiagram: {
      variables: [{ name: 'x', reference: 'id1' }],
      objects: [{ id: 'id1', pythonType: 'list', value: [] }],
      listCount: { blankId: 'v' },
    },
    memoryDiagramView: { stemTemplate: 'Count {{v}}', removeImages: ['legacy'] },
  };
  const shown = wordMemoryView(original, 'en-US');
  assert.equal(wordDisplayText(original, shown, 'old'), 'Count [1] ____');
  assert.deepEqual(questionImages(shown), []);
  assert.deepEqual(shown.memoryDiagram.listCount, { blankId: 'v' });
});

test('fenced programs, inline code, prose math and pipe tables share a single locked prompt', async () => {
  const question = [
    'Compare **these** `$x$ ** 2` values with $x^2$.',
    '```python',
    'def square(x):',
    '',
    '    return x ** 2  # $x$',
    '```',
    'Input | Output',
    '--- | ---',
    '`a | b` | $|x|$',
    'Finally find $$x + 1$$.',
  ].join('\n');
  const result = await practiceDocument({ text: 'result' }, { ...prompt, question });
  const { body } = await wordDocument(result.source);
  const [locked, answer] = body.children;
  assert.ok(isWordQuestion(locked));
  const paragraphs = find(locked, 'p');
  assert.equal(paragraphs.length, result.promptParagraphs);
  assert.equal(find(locked, 'oMath').length, 3);
  assert.equal(find(locked, 'tab').filter((tab) => tab.getAttribute('w:val') === 'left').length, 2);
  assert.equal(find(locked, 'tbl').length, 0);
  assert.doesNotMatch(locked.textContent, /`|---|\*\*these/);
  assert.match(locked.textContent, /\$x\$ \*\* 2/);
  assert.match(locked.textContent, /a \| b/);
  const code = paragraphs.findIndex((p) => p.textContent === 'def square(x):');
  assert.ok(code > 0);
  assert.equal(paragraphs[code + 1].textContent, '');
  assert.equal(paragraphs[code + 2].textContent, '    return x ** 2  # $x$');
  assert.equal(find(paragraphs[code], 'rFonts')[0].getAttribute('w:ascii'), 'Menlo');
  assert.equal(answer.textContent, 'result');
  assert.equal(await readBankWordAnswer(result.source), 'result');
});

test('SVG assets on the question and subquestion are embedded as PNG, never graded or duplicated', async (t) => {
  const figure = problemPreviewFixtures.find(({ id }) => id === 'fill-figure').publicContent.assets
    .images[0];
  assert.match(figure.src, /^data:image\/svg\+xml,/);
  // Substitute only the browser decoder and canvas. Exercise the actual package writer and reader.
  const pixel =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  let decoded = 0;
  globalThis.Image = class {
    naturalWidth = 720;
    naturalHeight = 240;
    async decode() {
      assert.equal(this.src, figure.src);
      decoded++;
    }
  };
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      return {
        getContext: () => ({ drawImage() {} }),
        toDataURL: (type) => 'data:' + type + ';base64,' + pixel,
      };
    },
  };
  t.after(() => {
    delete globalThis.Image;
    delete globalThis.document;
  });
  const question = {
    ...prompt,
    images: [figure, { ...figure, role: 'explanation', caption: 'private' }],
    part: {
      label: 'a',
      prompt: 'Explain.',
      images: [{ ...figure, alt: '<A & B>', caption: 'Flow $x$' }],
    },
  };
  const draft = await practiceDocument({ text: 'six' }, question);
  const result = await practiceDocument({ word: draft.source }, question);
  assert.equal(decoded, 4);
  const { body, zip } = await wordDocument(result.source);
  const [locked, answer] = body.children;
  assert.ok(isWordQuestion(locked));
  assert.equal(find(locked, 'p').length, result.promptParagraphs);
  assert.equal(find(locked, 'drawing').length, 2);
  assert.equal(find(locked, 'docPr')[1].getAttribute('descr'), '<A & B>');
  assert.equal(find(locked, 'oMath').length, 1);
  assert.doesNotMatch(locked.textContent, /private/);
  assert.equal(find(answer, 'drawing').length, 0);
  assert.equal(await readBankWordAnswer(result.source), 'six');
  const media = zip.file(/^word\/media\/.*\.png$/);
  assert.equal(media.length, 2);
  assert.equal(await media[0].async('base64'), pixel);
  const rels = await zip.file('word/_rels/document.xml.rels').async('string');
  assert.equal(rels.match(/\/relationships\/image/g)?.length, 2);
  assert.doesNotMatch(rels, /svg|External|data:image/);
  const types = await zip.file('[Content_Types].xml').async('string');
  assert.equal(types.match(/image\/png/g)?.length, 1);
  const exam = await practiceDocument(
    { word: result.source },
    {
      ...prompt,
      images: [figure],
      pageHeader: true,
    },
  );
  const sheet = await wordDocument(exam.source);
  const header = await sheet.zip.file('word/header1.xml').async('string');
  const links = await sheet.zip.file('word/_rels/document.xml.rels').async('string');
  assert.doesNotMatch(header, /r:embed|Read the figure/);
  assert.equal(sheet.zip.file('word/_rels/header1.xml.rels'), null);
  assert.match(links, /Id="rIdSyntaraPrompt1"/);
  assert.equal(find(sheet.body.children[0], 'drawing').length, 1);
  assert.equal(
    find(sheet.body.children[0], 'blip')[0].getAttribute('r:embed'),
    'rIdSyntaraPrompt1',
  );
  assert.equal(await readBankWordAnswer(exam.source), 'six');
  for (const question of ['See Figure 2.', '见图 2。']) {
    const { source } = await practiceDocument(
      { text: '' },
      {
        ...prompt,
        question,
        images: [{ ...figure, caption: 'Figure 1', alt: 'Figure 1' }],
      },
    );
    const { body } = await wordDocument(source);
    assert.equal(find(body, 'drawing').length, 1);
    assert.ok(body.textContent.includes(question));
    assert.doesNotMatch(body.textContent, /Figure 1/);
  }
});

test('the first subquestion prints shared table setup once, later sheets keep their copy', async () => {
  const sample = problemPreviewFixtures.find((q) => q.id === 'table');
  const setupCode = 'numbers = [1, 2, 3]';
  const fence = '```python\n' + setupCode + '\n```';
  for (const continuation of [false, true]) {
    const { source } = await practiceDocument(
      { text: '' },
      {
        ...prompt,
        question: 'Use this data.\n' + fence,
        continuation,
        part: { label: 'a', prompt: 'Fill in the table.\n' + fence },
        table: { content: { ...sample.publicContent, setupCode }, cells: {} },
      },
    );
    const { body } = await wordDocument(source);
    assert.equal(body.children[0].textContent.split(setupCode).length, 2);
    assert.equal(find(body, 'tbl').length, 1);
  }
});

test('a complete shared example in the only fixed row is printed once next to its answer', async () => {
  const question = 'Trace the example.\n```python\nx = 7\nprint(x)\n```';
  const columns = [
    { id: 'code', role: 'given', cellKind: 'code', header: 'Code' },
    { id: 'result', role: 'answer', cellKind: 'output', header: 'Result' },
  ];
  const row = { id: '1', cells: { code: 'x = 7\r\nprint(x)\r\n' } };
  const other = { id: '2', cells: { code: 'print(x)' } };
  for (const rows of [[row], [other], [row, other]]) {
    const { source } = await practiceDocument(
      { text: '' },
      {
        ...prompt,
        question,
        part: { label: 'a', prompt: 'Write the output.' },
        table: { content: { columns, rows }, cells: {} },
      },
    );
    const { body } = await wordDocument(source);
    const [locked] = body.children;
    assert.ok(locked.textContent.includes('Trace the example.'));
    assert.ok(locked.textContent.includes('Write the output.'));
    assert.equal(locked.textContent.includes('x = 7'), rows.length > 1 || rows[0] === other);
    assert.equal(find(body, 'tbl')[0].textContent.includes('x = 7'), rows.includes(row));
  }
});

test('locked displays keep row breaks and math alphabets in combined and bare environments', async () => {
  const { wrapBareLatexEnvironments } = load('../../apps/native/src/lib/latex-utils.ts');
  const cases = 'h(t)=\\begin{cases}2,& \\text{if }t>0,\\\\0,& t\\le 0\\end{cases}';
  const bare = '\\begin{gathered}A=\\mathbb{Q}\\\\B=\\mathcal{P}(\\mathbb{Z})\\end{gathered}';
  const wrapped = ['\\[' + cases + '\\]', '$$ ' + cases + ' $$', '$' + cases + '$'];
  const question = [...wrapped, bare].join('\n');
  const expected = [...wrapped, '$$' + bare + '$$'].join('\n');
  assert.equal(wrapBareLatexEnvironments(question), expected);
  assert.equal(wrapBareLatexEnvironments(expected), expected);
  const { source } = await practiceDocument({ text: 'draft' }, { ...prompt, question });
  const { body } = await wordDocument(source);
  const [locked] = body.children;
  const equations = find(locked, 'oMath');
  assert.equal(equations.length, 4);
  assert.match(equations[0].textContent, /if\u00a0t/);
  for (const formula of equations) assert.equal(find(formula, 'mr').length, 2);
  assert.match(equations.at(-1).textContent, /A=ℚB=𝒫\(ℤ\)/);
  assert.doesNotMatch(locked.textContent, /\$|\\begin|\\end|\\math/);
  assert.equal(await readBankWordAnswer(source), 'draft');
});

test('Word prose renders legacy symbols, response lines and prices without consuming adjacent equations', async () => {
  const question = [
    'It costs $12 per unit and increases by$ 6\\%$ after a year. Then pay \\$15.',
    'The \\emph{result} is$ v $and the \\textit{input} is $s$$ today.',
    'Set M = { t | t \\in \\mathbb{N} }.',
    '$$ y=\\underline{\\hspace{2cm}} $$',
    '\\qquad',
    '$$ z=\u200b\\underline{\\phantom{word}} $$',
    'Use $u,v\\geq0$ 1. Explain.',
    'Check $x$$y$ and $c=\\$5$. Keep \x60\\$15\x60.',
  ].join('\n');
  const { source } = await practiceDocument({ text: '' }, { ...prompt, question });
  const [locked] = (await wordDocument(source)).body.children;
  assert.match(
    locked.textContent,
    /costs \$12 per unit and increases by 6% after a year. Then pay \$15\./,
  );
  assert.match(locked.textContent, /result is v and the input is s today/);
  assert.match(locked.textContent, /M=\{t.*t∈ℕ\}/);
  assert.match(locked.textContent, /y=______\s*z=______/);
  assert.doesNotMatch(locked.textContent, /\u200b|word/);
  assert.match(locked.textContent, /u,v≥0 1\. Explain\./);
  assert.match(locked.textContent, /Check xy and c=\$5\. Keep \\\$15/);
  assert.doesNotMatch(locked.textContent, /\\emph|\\textit|\\qquad/);
  assert.equal(find(locked, 'oMath').length, 10);
});

test('unsupported media and uneven prompt tables fail instead of hiding part of the question', async () => {
  await assert.rejects(
    practiceDocument(
      { text: '' },
      { ...prompt, images: [{ role: 'question', src: 'https://invalid.test/prompt.svg' }] },
    ),
    /题图格式/,
  );
  await assert.rejects(
    practiceDocument({ text: '' }, { ...prompt, question: '|X|Y|\n|---|---|\n|1|2|3|' }),
    /题面表格/,
  );
});

test('read-only memory references use the localized display stem without obsolete figures or private values', async () => {
  const { wordMemoryView } = load(
    '../../apps/native/src/components/problem-bank/word-memory-view.ts',
  );
  const content = {
    type: 'short_answer',
    stem: 'Legacy diagram',
    assets: { images: [{ id: 'old' }, { id: 'keep' }] },
    memoryDiagram: {
      variables: [{ name: 'items', reference: 'id10' }],
      objects: [
        { id: 'id10', pythonType: 'list', value: ['id1', 'id1'] },
        { id: 'id1', pythonType: 'str', value: '"$a$\\|b"' },
        { id: 'id11', pythonType: 'list', value: [] },
      ],
      listCount: '2',
    },
    memoryDiagramView: {
      stem: 'Follow the references.',
      translations: { 'zh-CN': { stem: '根据下列引用作答。' } },
      removeImages: ['old'],
    },
  };
  const shown = wordMemoryView(content, 'zh-CN');
  assert.deepEqual(shown.assets.images, [{ id: 'keep' }]);
  assert.equal(shown.memoryDiagram, undefined);
  assert.equal(content.assets.images.length, 2);
  assert.equal(content.stem, 'Legacy diagram');
  const result = await practiceDocument({ text: 'result' }, { ...prompt, question: shown.stem });
  const { body } = await wordDocument(result.source);
  const [locked] = body.children;
  assert.equal(find(locked, 'oMath').length, 0);
  assert.equal(find(locked, 'tbl').length, 0);
  assert.equal(find(locked, 'p').length, result.promptParagraphs);
  assert.match(
    locked.textContent,
    /根据下列引用作答。.*内存模型.*items.*id10.*\[0\] → id1.*\[1\] → id1/,
  );
  assert.ok(locked.textContent.includes('"$a$\\|b"'));
  assert.match(locked.textContent, /id11.*\[\].*不同列表的数量.*2/);
  assert.doesNotMatch(locked.textContent, /Legacy|Follow|`/);
  assert.equal(await readBankWordAnswer(result.source), 'result');
  const interactive = {
    type: 'fill_blank',
    stemTemplate: 'Complete the diagram.',
    blanks: [{ id: 'v' }],
    memoryDiagram: { ...content.memoryDiagram, listCount: { blankId: 'v' } },
  };
  assert.equal(wordMemoryView(interactive, 'en-US'), interactive);
});

test('a code question with visible sections keeps its static object references and removes the replaced section', async () => {
  const { wordMemoryView } = load(
    '../../apps/native/src/components/problem-bank/word-memory-view.ts',
  );
  const { wordCodePrompt } = load(
    '../../apps/native/src/components/problem-bank/word-exam-prompt.ts',
  );
  const content = {
    type: 'code',
    language: 'python',
    stem: 'Legacy diagram',
    statementSections: [
      { id: 'old', title: 'Legacy', body: 'See old diagram.' },
      { id: 'retained', title: 'Task', body: 'Write a function.' },
    ],
    memoryDiagram: {
      variables: [{ name: 'answer', reference: 'id42' }],
      objects: [{ id: 'id42', pythonType: 'int', value: '42' }],
    },
    memoryDiagramView: { removeSections: ['old'] },
  };
  const shown = wordMemoryView(content, 'en-US');
  const question = wordCodePrompt(shown, undefined, 'en-US');
  const { source } = await practiceDocument({ text: '' }, { ...prompt, question });
  const [locked] = (await wordDocument(source)).body.children;
  assert.doesNotMatch(locked.textContent, /Legacy|old diagram/);
  assert.match(locked.textContent, /Task.*Write a function.*Memory model.*answer.*id42.*int.*42/);
  assert.equal(locked.textContent.match(/Memory model/g).length, 1);
  assert.equal(content.statementSections[0].id, 'old');
});
