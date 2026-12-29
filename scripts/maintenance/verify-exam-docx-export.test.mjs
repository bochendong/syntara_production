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
