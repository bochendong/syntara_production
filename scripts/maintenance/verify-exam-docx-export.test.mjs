import assert from 'node:assert/strict';
import test from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { createJiti } from 'jiti';
import JSZip from 'jszip';

const load = createJiti(import.meta.url);
const { examPaperFile } = load('../../apps/native/src/components/problem-bank/ut/exam-file.ts');
const { draftPaperQuestions } = load(
  '../../apps/native/src/components/problem-bank/draft-word-paper.ts',
);
const { paperMarks } = load('../../lib/problem-bank/paper-marks.ts');
const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const math = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const elements = (root, tag) => Array.from(root.getElementsByTagName(tag));
const item = (content, number) => ({
  content,
  edition: { course: 'A & B', source: 'Q' + number, marks: number },
});
const data =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const image = { role: 'statement', src: 'data:image/png;base64,' + data, alt: 'private-note' };
const convert = async (src) => {
  assert.equal(src, image.src);
  return { data, width: 1, height: 1 };
};
async function read(questions, zh = false) {
  const bytes = await examPaperFile(questions, zh, convert);
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  const parser = new DOMParser({
    onError(level, message) {
      assert.fail(level + ' ' + message);
    },
  });
  const parts = {};
  for (const file of Object.keys(zip.files)) {
    if (zip.files[file].dir) continue;
    assert.match(
      file,
      /^(?:\[Content_Types\]\.xml|_rels\/\.rels|word\/(?:document\.xml|footer\.xml|_rels\/document\.xml\.rels|media\/image\d+\.png))$/,
    );
    if (file.endsWith('.png')) {
      assert.equal(await zip.file(file).async('base64'), data);
      continue;
    }
    const xml = await zip.file(file).async('string');
    assert.doesNotMatch(xml, /SYNPROTECTEDMATH|private-|TargetMode="External"|\{\{|data:image/);
    parts[file] = parser.parseFromString(xml, 'application/xml');
  }
  const doc = parts['word/document.xml'];
  const rels = elements(parts['word/_rels/document.xml.rels'], 'Relationship');
  const targets = new Map(rels.map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
  assert.equal(targets.size, rels.length);
  for (const path of targets.values()) assert.ok(zip.file('word/' + path));
  return { doc, targets, footer: parts['word/footer.xml'] };
}
test('an editable paper keeps figures, control IDs and native equations separate across questions', async () => {
  const choice = {
    type: 'choice',
    stem: 'Choose $x^2$ for $x \\in \\mathbb{R}$.',
    options: [
      { id: 'private-id', label: '< 1' },
      { id: 'B', label: '> 2' },
    ],
    assets: { images: [image, { role: 'explanation', src: 'private-solution.png' }] },
    correctOptionIds: ['private-id'],
    translations: { 'zh-CN': { stem: 'private-translation' } },
  };
  const { doc, targets, footer } = await read([
    item(choice, 1),
    item(choice, 2),
    item({ type: 'proof', stem: 'Explain $\\frac{1}{2}$.' }, 3),
  ]);
  assert.equal(doc.getElementsByTagNameNS(math, 'oMath').length, 5);
  assert.equal(elements(doc, 'm:sSup').length, 2);
  assert.equal(elements(doc, 'm:f').length, 1);
  assert.match(doc.documentElement.textContent, /ℝ/);
  assert.match(doc.documentElement.textContent, /A & B/);
  assert.equal(elements(doc, 'w14:checkbox').length, 4);
  assert.equal(elements(doc, 'w:sdtContent').length, 5);
  assert.equal(elements(doc, 'w:lock').length, 0);
  assert.equal(new Set(elements(doc, 'w:id').map((i) => i.getAttributeNS(word, 'val'))).size, 5);
  assert.deepEqual(
    elements(doc, 'a:blip').map((el) => targets.get(el.getAttributeNS(rel, 'embed'))),
    ['media/image1.png', 'media/image2.png'],
  );
  assert.equal(elements(doc, 'w:pageBreakBefore').length, 1);
  assert.equal(
    targets.get(elements(doc, 'w:footerReference')[0].getAttributeNS(rel, 'id')),
    'footer.xml',
  );
  assert.deepEqual(
    elements(footer, 'w:instrText').map((n) => n.textContent.trim()),
    ['PAGE', 'NUMPAGES'],
  );
});
test('code answers remain editable, suppress graded examples and reproduce an observable None', async () => {
  const code = {
    type: 'code',
    language: 'python',
    stem: 'Complete the function.',
    template: 'def f():\n    {{body}}',
    sampleIO: [{ input: '>>> f()', output: 'None' }],
    solutionCode: 'private-solution',
    publicTestCode: 'private-public',
    secretTestCode: 'private-tests',
  };
  const { doc } = await read([
    item(code, 1),
    item(
      {
        ...code,
        assessExamples: true,
        sampleIO: [{ input: 'private-call', output: 'private-answer' }],
      },
      2,
    ),
  ]);
  assert.match(doc.documentElement.textContent, />>> print\(f\(\)\)None/);
  assert.equal(elements(doc, 'w:sdt').length, 2);
  assert.ok(
    elements(doc, 'w:rFonts').some((n) => n.getAttributeNS(word, 'ascii') === 'Courier New'),
  );
});
test('untrusted answer cells and metadata stay out of nested prompts', async () => {
  const { doc } = await read(
    [
      item(
        {
          type: 'multipart',
          stem: '题目\u000B内容',
          parts: [
            {
              label: 'a',
              content: {
                type: 'table',
                stem: '填写结果',
                columns: [{ id: 'result', header: '结果', role: 'answer' }],
                rows: [{ cells: { result: 'private-cell' } }],
              },
            },
            {
              label: 'b',
              content: {
                type: 'short_answer',
                stem: '描述思路',
                grading: { referenceAnswer: 'private-answer' },
              },
            },
          ],
        },
        1,
      ),
    ],
    true,
  );
  assert.match(doc.documentElement.textContent, /题目内容/);
  assert.match(doc.documentElement.textContent, /Q1\(b\)/);
  assert.equal(elements(doc, 'w:sdt').length, 2);
  assert.equal(elements(doc, 'w:trHeight').at(-1).getAttributeNS(word, 'hRule'), 'atLeast');
});
test('empty exports and remote figures fail before accessing a network or issuing a partial paper', async () => {
  await assert.rejects(examPaperFile([], false), /没有可导出/);
  const bad = {
    type: 'short_answer',
    stem: 'Question',
    assets: { images: [{ src: 'https://example.invalid/private-image' }] },
  };
  await assert.rejects(examPaperFile([item(bad, 1)], false), /Unsupported picture/);
});

test('tables touching surrounding text become native cells without losing adjacent instructions', async () => {
  const stem = 'Use this data.\n| A | B |\n| --- | --- |\n| 1 | 2 |\nExplain the result.';
  const { doc } = await read([item({ type: 'short_answer', stem }, 1)]);
  const table = elements(doc, 'w:tbl')[0];
  assert.deepEqual(
    elements(table, 'w:tc').map((c) => c.textContent),
    ['A', 'B', '1', '2'],
  );
  assert.doesNotMatch(doc.documentElement.textContent, /---/);
  assert.match(doc.documentElement.textContent, /Use this data.AB12Explain the result./);
});

function markedDraft(sourceLabel, stem, labels, marks, partMarks) {
  const publicContent = {
    type: 'multipart',
    stem,
    parts: labels.map((label) => ({
      label,
      weight: 100,
      content: { type: 'short_answer', stem: 'Explain your reasoning.' },
    })),
  };
  return {
    sourceLabel,
    sourceFileName: 'private-filename.pdf',
    id: 'private-draft',
    publicContent,
    ...paperMarks('pdf', { marks, partMarks, notes: 'private-note' }, publicContent),
  };
}

const printedLines = (doc) =>
  elements(doc, 'w:p').map((p) => p.textContent.replace(/\s+/g, ' ').trim());

function minimumHeights(doc) {
  return elements(doc, 'w:trHeight').map((node) => {
    assert.equal(node.getAttributeNS(word, 'hRule'), 'atLeast');
    return Number(node.getAttributeNS(word, 'val'));
  });
}

test('sized writing and code use the printable A4 height, including part overrides in both languages', async () => {
  const draft = markedDraft('9', 'Work from this graph.', ['a', 'b', 'c', 'd'], 8);
  const { publicContent: paper } = draft;
  paper.handoutAnswerSize = 'medium';
  paper.assets = { images: [image] };
  paper.parts[1].content = {
    type: 'calculation',
    stem: 'Give a number.',
    handoutAnswerSize: 'small',
  };
  paper.parts[2].content = {
    type: 'proof',
    stem: 'Prove each assertion.\n'.repeat(45),
    handoutAnswerSize: 'large',
  };
  paper.parts[3].content = {
    type: 'code',
    language: 'python',
    stem: 'Implement f.',
    template: '# starter\n'.repeat(45) + 'def f(x):\n    {{body}}',
  };
  for (const zh of [false, true]) {
    const { doc } = await read(draftPaperQuestions([draft], zh), zh);
    const page = elements(doc, 'w:pgSz')[0];
    const margins = elements(doc, 'w:pgMar')[0];
    const capacity =
      Number(page.getAttributeNS(word, 'h')) -
      Number(margins.getAttributeNS(word, 'top')) -
      Number(margins.getAttributeNS(word, 'bottom'));
    const fraction = (n) => Math.max(100, Math.floor(capacity / 15 / n)) * 15;
    assert.deepEqual(minimumHeights(doc), [fraction(4), fraction(8), fraction(2), fraction(4)]);
    const title = zh ? '作答 · 第 9 题' : 'Answer · Q9';
    for (const part of ['a', 'b', 'c', 'd']) {
      const label = elements(doc, 'w:p').find((p) => p.textContent === title + '(' + part + ')');
      assert.equal(elements(label, 'w:keepNext').length, 1);
      assert.equal(label.nextSibling.tagName, 'w:tbl');
    }
    assert.equal(elements(doc, 'w:sdt').length, 4);
    assert.equal(elements(doc, 'w:cantSplit').length, 0);
    assert.match(doc.documentElement.textContent, /def f\(x\)/);
    assert.equal(elements(doc, 'w:drawing').length, 1);
  }
});

test('auto reserves remaining space after shared material and preceding parts, then starts a new page', async () => {
  const brief = { type: 'short_answer', stem: 'Explain.', handoutAnswerSize: 'auto' };
  const draft = markedDraft('1', 'Shared material.\n'.repeat(5), ['a', 'b', 'c'], 6);
  draft.publicContent.handoutAnswerSize = 'small';
  draft.publicContent.assets = { images: [image] };
  draft.publicContent.parts[1].content = brief;
  const { doc } = await read([
    ...draftPaperQuestions([draft], false),
    item(brief, 2),
    item({ ...brief, stem: 'Step.\n'.repeat(65) }, 3),
    item({ ...brief, assets: { images: [image] } }, 4),
  ]);
  const [first, middle, last, alone, long, figure] = minimumHeights(doc);
  assert.equal(first, 1815);
  assert.equal(last, first);
  assert.ok(middle > 1500 && middle + first < alone);
  assert.ok(figure < alone && figure > middle);
  assert.equal(long, 1500);
  const start = elements(doc, 'w:p').find((p) => p.textContent.trim() === 'Q1(c)');
  assert.equal(elements(start, 'w:pageBreakBefore').length, 1);
});

test('auto code accounts for the public prompt without measuring hidden examples', async () => {
  const code = {
    type: 'code',
    language: 'python',
    stem: 'Define f.',
    handoutAnswerSize: 'auto',
    template: 'def f():\n    {{body}}',
  };
  const { doc } = await read([
    item(code, 1),
    item(
      {
        ...code,
        sampleIO: [{ input: '>>> f()', output: 'True', explanation: 'A visible example.' }],
      },
      2,
    ),
    item(
      {
        ...code,
        assessExamples: true,
        sampleIO: [{ input: 'private-input', output: 'private-output' }],
      },
      3,
    ),
  ]);
  const [plain, withSample, assessed] = minimumHeights(doc);
  assert.ok(withSample < plain);
  assert.equal(plain, assessed);
  assert.equal(elements(doc, 'w:sdt').length, 3);
});

test('an inherited large minimum is shared by native options, table rows or inline blanks', async () => {
  const { doc } = await read([
    item(
      {
        type: 'multipart',
        stem: 'Read the following.',
        handoutAnswerSize: 'large',
        parts: [
          {
            label: 'a',
            content: {
              type: 'choice',
              stem: 'Choose.',
              options: [
                { id: 'A', label: 'yes' },
                { id: 'B', label: 'no' },
              ],
            },
          },
          {
            label: 'b',
            content: {
              type: 'table',
              stem: 'Trace.',
              columns: [{ id: 'n', role: 'answer', header: 'N' }],
              rows: [{ cells: { n: 'private-answer' } }, { cells: {} }],
            },
          },
          {
            label: 'c',
            content: {
              type: 'fill_blank',
              stemTemplate: 'Fill {{x}}.',
              blanks: [{ id: 'x' }, { id: 'y' }],
            },
          },
        ],
      },
      1,
    ),
  ]);
  const [options, grid, blanks] = elements(doc, 'w:tbl');
  assert.deepEqual(minimumHeights(options), [7290]);
  assert.deepEqual(minimumHeights(grid), [580, 3355, 3355]);
  assert.deepEqual(minimumHeights(blanks), [7290]);
  assert.equal(elements(doc, 'w:tblBorders').length, 1);
  assert.equal(elements(grid, 'w:tblHeader').length, 1);
  assert.equal(elements(doc, 'w14:checkbox').length, 2);
  assert.equal(elements(doc, 'w:sdt').length, 6);
});

test('structured auto uses the remaining space and resets the next question or part', async () => {
  const choice = {
    type: 'choice',
    stem: 'Choose.',
    handoutAnswerSize: 'auto',
    options: [
      { id: 'A', label: 'Yes.' },
      { id: 'B', label: 'No.' },
    ],
  };
  const blank = {
    type: 'fill_blank',
    stemTemplate: 'Fill {{a}}.',
    blanks: [{ id: 'a' }],
    handoutAnswerSize: 'auto',
  };
  const grid = {
    type: 'table',
    stem: 'Trace.',
    columns: [{ id: 'n', role: 'answer', header: 'N' }],
    rows: [{ cells: {} }],
    handoutAnswerSize: 'auto',
  };
  const { doc } = await read([
    item(choice, 1),
    item({ ...choice, handoutAnswerSize: 'medium' }, 2),
    item(
      {
        type: 'multipart',
        stem: 'Read.\n'.repeat(5),
        parts: [
          { label: 'a', content: choice },
          { label: 'b', content: blank },
          { label: 'c', content: grid },
          { label: 'd', content: { ...choice, handoutAnswerSize: 'small' } },
        ],
      },
      3,
    ),
  ]);
  const [full, medium, shared, field, header, row, last] = minimumHeights(doc);
  assert.equal(last, 1815);
  assert.equal(medium, 3645);
  assert.ok(full > shared && shared > 1500);
  assert.ok(field > shared && field < 14598);
  assert.ok(header + row > shared && header + row < 14598);
  assert.equal(elements(doc, 'w:pageBreakBefore').length, 5);
  assert.equal(elements(doc, 'w:sdt').length, 10);
});

test('small reserves one eighth per group and legacy prompts retain their natural size', async () => {
  const group = [
    {
      type: 'choice',
      stem: 'Choose.',
      options: [
        { id: 'A', label: 'Yes.' },
        { id: 'B', label: 'No.' },
      ],
    },
    { type: 'fill_blank', stemTemplate: 'Input {{x}}.', blanks: [{ id: 'x' }] },
    {
      type: 'table',
      stem: 'Trace.',
      columns: [{ id: 'n', role: 'answer', header: 'N' }],
      rows: [{ cells: {} }],
    },
  ];
  for (const handoutAnswerSize of [undefined, 'small']) {
    const { doc } = await read(
      group.map((content, i) => item({ ...content, handoutAnswerSize }, i + 1)),
    );
    assert.deepEqual(minimumHeights(doc), handoutAnswerSize ? [1815, 1815, 580, 1235] : [580, 580]);
    assert.equal(elements(doc, 'w:sdt').length, 4);
  }
});

test('compact choice groups do not drag the next question along, and long options can split', async () => {
  const choice = {
    type: 'choice',
    handoutAnswerSize: 'small',
    stem: 'Choose.',
    options: [
      { id: 'A', label: 'Yes.' },
      { id: 'B', label: 'Read.\n```py\nx = 2\n```\nThen compare.' },
    ],
  };
  const long = {
    ...choice,
    options: [
      { id: 'A', label: 'A line of text.\n'.repeat(120) + 'Last line.' },
      { id: 'B', label: 'Another option.' },
    ],
  };
  const { doc } = await read([item(choice, 1), item(choice, 2), item(long, 3)]);
  assert.equal(elements(doc, 'w:pageBreakBefore').length, 0);
  const [first, second, overflow] = elements(doc, 'w:tbl');
  for (const compact of [first, second]) {
    assert.equal(elements(compact, 'w:cantSplit').length, 1);
    assert.equal(elements(compact, 'w:keepNext').length, 0);
    assert.equal(elements(compact, 'w14:checkbox').length, 2);
  }
  assert.equal(elements(overflow, 'w:cantSplit').length, 0);
  assert.equal(elements(elements(overflow, 'w:p')[0], 'w:keepLines').length, 0);
  assert.match(overflow.textContent, /Last line\..*Another option\./);
  assert.deepEqual(minimumHeights(doc), [1815, 1815, 1815]);
});

test('unset and unknown sizes retain the prior automatic layout for older documents', async () => {
  const proof = { type: 'proof', stem: 'Prove it.' };
  const { doc } = await read([
    item(proof, 1),
    item({ ...proof, handoutAnswerSize: 'private-layout' }, 2),
  ]);
  assert.deepEqual(minimumHeights(doc), [9300, 9300]);
});

test('the downloaded Word paper prints original part marks by label on the same line in both languages', async () => {
  const draft = markedDraft('Question 4', 'Complete each part.', ['a', 'b.i', 'b.ii'], 5, {
    'b.ii': 2.5,
    a: 1,
    'b.i': 1.5,
  });
  for (const zh of [false, true]) {
    const { doc } = await read(draftPaperQuestions([draft], zh), zh);
    const lines = printedLines(doc);
    const number = zh ? '第 4 题' : 'Q4';
    assert.ok(lines[0].endsWith(zh ? '[5 分]' : '[5 marks]'));
    assert.deepEqual(
      lines.filter((line) => line.startsWith(number + '(')),
      [
        number + (zh ? '(a) [1 分]' : '(a) [1 mark]'),
        number + (zh ? '(b.i) [1.5 分]' : '(b.i) [1.5 marks]'),
        number + (zh ? '(b.ii) [2.5 分]' : '(b.ii) [2.5 marks]'),
      ],
    );
    assert.equal(elements(doc, 'w:sdt').length, 3);
    assert.doesNotMatch(doc.documentElement.textContent, /100/);
  }
});

test('grouped marks stay in the prompt without inventing scores for the individual subparts', async () => {
  const note =
    'Part (a) is worth 4 marks in total. Parts (b), (c.i) and (c.ii) are worth 1, 1 and 2 marks, respectively.';
  const labels = ['a.i', 'a.ii', 'a.iii', 'a.iv', 'b', 'c.i', 'c.ii'];
  const grouped = markedDraft('1', note, labels, 8, { a: 4, b: 1, 'c.i': 1, 'c.ii': 2 });
  const detailed = markedDraft('2', 'Read the code.', ['a', 'b'], 6, { a: 5, b: 1 });
  const inconsistent = markedDraft('3', 'Explain.', ['a', 'b'], 6, { a: 4, b: 1 });
  const { doc } = await read(draftPaperQuestions([grouped, detailed, inconsistent], false));
  const lines = printedLines(doc);
  assert.ok(lines[0].endsWith('[8 marks]'));
  assert.equal(lines.filter((line) => line === note).length, 1);
  assert.deepEqual(
    lines.filter((line) => /^Q\d+\(/.test(line)),
    [
      ...labels.map((label) => 'Q1(' + label + ')'),
      'Q2(a) [5 marks]',
      'Q2(b) [1 mark]',
      'Q3(a)',
      'Q3(b)',
    ],
  );
  assert.equal(elements(doc, 'w:sdt').length, 11);
  assert.doesNotMatch(doc.documentElement.textContent, /100/);
});
