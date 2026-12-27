import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
import JSZip from 'jszip';

const load = createJiti(import.meta.url);
const { examFile } = load('../../apps/native/src/components/problem-bank/ut/exam-file.ts');
const { activeResponse, paperEdition, editionKey, quizSource } = load(
  '../../apps/native/src/components/problem-bank/ut/edition.ts',
);
const edition = { course: 'Example', source: 'Practice', marks: 3 };
async function read(content) {
  const bytes = await examFile(content, edition, false);
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  return zip.file('word/document.xml').async('string');
}
test('unreviewed and changed revisions cannot inherit an edition', () => {
  const p = { courseId: 'course', id: 'question', updatedAt: 1000, status: 'published' };
  assert.equal(paperEdition(p), null);
  assert.notEqual(editionKey(p), editionKey({ ...p, updatedAt: p.updatedAt + 1 }));
  assert.notEqual(editionKey(p), editionKey({ ...p, courseId: 'another' }));
});
test('quiz headers do not contradict an explicit version in either language', () => {
  assert.equal(quizSource('UTM 2016 Quiz A', 'Quiz 2 · Version B\n\nText'), 'UTM 2016 Quiz');
  assert.equal(quizSource('UTM 2016 Quiz B', '小测 1 · 版本 A\n\n题面'), 'UTM 2016 Quiz');
  assert.equal(quizSource('Quiz A', 'Quiz 1 · Version A'), 'Quiz A');
  assert.equal(quizSource('Quiz A', 'Refer to Version B.'), 'Quiz A');
});
test('writing and typing are submitted separately without deleting either draft', () => {
  const draft = { kind: 'text', text: 'My answer', images: [], handwriting: { pages: [{}] } };
  assert.equal(activeResponse(draft, true).text, '');
  assert.equal(activeResponse(draft, true).handwriting, draft.handwriting);
  assert.equal(activeResponse(draft, false).handwriting, undefined);
  assert.equal(activeResponse(draft, false).text, 'My answer');
  assert.equal(draft.text, 'My answer');
});
test('export uses native math, fields and checkboxes and excludes private or unrequested content', async () => {
  const xml = await read({
    type: 'choice',
    stem: 'For $x^2$, choose < or >.',
    options: [
      { id: 'A', label: '<' },
      { id: 'B', label: '>' },
    ],
    solutionCode: 'not-public',
    translations: { 'zh-CN': { stem: 'not-public' } },
  });
  assert.match(xml, /<m:sSup>/);
  assert.match(xml, /<w:pgSz w:w="11906" w:h="16838"\/>/);
  assert.match(xml, /<w:tab w:val="right" w:pos="9006"\/>/);
  assert.match(xml, /&#60;/);
  assert.equal(xml.match(/<w14:checkbox>/g).length, 2);
  assert.doesNotMatch(xml, /not-public|correctOptionIds|\$x/);
});
test('slot inside docstring is editable and code keeps its syntax runs', async () => {
  const xml = await read({
    type: 'code',
    language: 'python',
    stem: 'Complete this example.',
    template: 'def f():\n    """{{examples}}"""\n    {{body}}',
    publicTestCode: 'not-public',
    sampleIO: [],
    constraints: [],
  });
  assert.equal(xml.match(/<w:sdt>/g).length, 2);
  assert.match(xml, /6736A4/);
  assert.match(xml, /126544/);
  assert.doesNotMatch(xml, /\{\{|not-public/);
});
test('table and inline fields stay in one multipart document with continuation for a proof', async () => {
  const xml = await read({
    type: 'multipart',
    stem: 'Complete both tasks.',
    parts: [
      {
        label: 'a',
        content: {
          type: 'table',
          stem: 'Result?',
          columns: [
            { role: 'given', id: 'v', header: 'Value' },
            { role: 'answer', id: 'r', header: 'Result' },
          ],
          rows: [{ cells: { v: '1' } }],
        },
      },
      {
        label: 'b',
        content: { type: 'fill_blank', stemTemplate: 'Now {{input}}.', blanks: [{ id: 'input' }] },
      },
      { label: 'c', content: { type: 'proof', stem: 'Justify.' } },
    ],
  });
  assert.equal(xml.match(/<w:sdt>/g).length, 3);
  assert.match(xml, /<w:pageBreakBefore\/>/);
  assert.match(xml, /w:hRule="atLeast"/);
  assert.doesNotMatch(xml, /\{\{|SYNPROTECTED/);
});

test('MAT102 separates past papers from mocks without applying CSC108 aliases', () => {
  const { mat102PaperSourceTag, mat102PaperKind, usesMat102Papers, usesCsc108PaperNames } = load(
    '../../apps/native/src/data/problem-bank-filters.ts',
  );
  const course = { name: 'UTM-MAT102', courseCode: 'MAT102H5F' };
  assert.equal(usesMat102Papers(course), true);
  assert.equal(usesCsc108PaperNames(course), false);
  assert.equal(usesMat102Papers({ name: 'CSC108', courseCode: 'MAT1020' }), false);
  for (const [name, kind] of [
    ['UTM 2023F TT1 B', 'tt1'],
    ['UTM 2025F TT2', 'tt2'],
    ['UTM 2025W Final', 'final'],
    ['UTM 2016 Quiz A', 'test'],
    ['UTM 2025F Make-Up', 'test'],
  ]) {
    assert.equal(mat102PaperSourceTag(name), '考试原题');
    assert.equal(mat102PaperKind(name), kind);
  }
  for (const title of ['TT1原版模拟A卷', 'TT2模拟B卷', 'UTM 2025F Final Practice'])
    assert.equal(mat102PaperSourceTag(title), '模拟题');
  assert.equal(mat102PaperSourceTag('Worksheet 2'), undefined);
});

test('reviewed exams require all and only the keyed options, while mocks keep partial credit', () => {
  const { gradeLocalProblem } = load('../../apps/native/src/data/local-problem-grading.ts');
  const answer = (selectedOptionIds) => ({ kind: 'choice', selectedOptionIds });
  for (const course of ['MAT102', 'MAT135', 'MAT136', 'CSC108']) {
    const problem = {
      type: 'choice',
      grading: { graderKind: 'exact_choice', correctOptionIds: ['A', 'C'] },
      tags: [course, '考试原题'],
    };
    assert.equal(gradeLocalProblem(problem, answer(['C', 'A'])).score, 1);
    for (const options of [[], ['A'], ['B'], ['B', 'C'], ['A', 'B', 'C']])
      assert.equal(gradeLocalProblem(problem, answer(options)).score, 0);
    assert.equal(
      gradeLocalProblem({ ...problem, tags: [course, '模拟题'] }, answer(['C'])).status,
      'partial',
    );
  }
});

test('a second full truth table starts on a new page with compact editable fields', async () => {
  const content = {
    type: 'table',
    stem: 'Complete the table.',
    columns: Array.from({ length: 8 }, (_, i) => ({
      role: i < 3 ? 'given' : 'answer',
      id: String(i),
      header: String(i),
    })),
    rows: Array.from({ length: 8 }, () => ({ cells: { 0: 'T', 1: 'T', 2: 'F' } })),
  };
  const xml = await read({
    type: 'multipart',
    stem: 'Compare.',
    parts: [
      { label: 'i', content },
      { label: 'ii', content },
    ],
  });
  assert.equal(xml.match(/<w:sdt>/g).length, 80);
  assert.match(xml, /<w:pageBreakBefore\/>/);
  assert.match(xml, />____</);
  assert.doesNotMatch(xml, /_____/);
});

test('calculus uses explicit exam evidence and keeps review packets out of exams', () => {
  const { usesCalculusPapers, calculusPaperSourceTag, paperSetPositionTag, problemPaperSets } =
    load('../../apps/native/src/data/problem-bank-filters.ts');
  for (const name of ['UTM-MAT135', 'UTSG-MAT136', 'mat 136H1S'])
    assert.ok(usesCalculusPapers({ name, courseCode: null }));
  for (const name of ['MAT1350', 'MAT137', 'MAT102'])
    assert.equal(usesCalculusPapers({ name, courseCode: null }), false);
  for (const name of [
    'UTM 2020F TT1 V1',
    'UTSG 2019 Final',
    'UTSG 2024S Midterm',
    'UTSG TT1 Version A',
    'UTSG 2023F Term Test',
  ])
    assert.equal(calculusPaperSourceTag(name), '考试原题');
  for (const name of ['期中复习题集', 'TT1 Practice 2', 'UTSG 2022W Final Review'])
    assert.equal(calculusPaperSourceTag(name), '模拟题');
  for (const name of ['UTSG 2022W', 'TT1', 'LEC 13', 'Weekly Homework Workbook'])
    assert.equal(calculusPaperSourceTag(name), undefined);
  const rows = ['11', '1', '9', '2'].map((id) => ({
    id,
    tags: [paperSetPositionTag('UTSG TT1 Version A', id)],
  }));
  assert.deepEqual(
    problemPaperSets(rows)[0].problems.map((q) => q.id),
    ['1', '2', '9', '11'],
  );
});
test('every mapped paper position is unique within its course source and fits the tag format', () => {
  const { calculusPaperSourceTag, paperSetPositionTag, paperSetPosition } = load(
    '../../apps/native/src/data/problem-bank-filters.ts',
  );
  const placements = load('../../apps/native/src/components/problem-bank/ut/placements.json');
  const editions = load('../../apps/native/src/components/problem-bank/ut/editions.json');
  const seen = new Set();
  for (const [key, [name, order, topic]] of Object.entries(placements)) {
    assert.ok(editions[key]);
    if (!name) {
      assert.ok(topic);
      continue;
    }
    assert.ok(calculusPaperSourceTag(name));
    const tag = paperSetPositionTag(name, String(order));
    assert.equal(paperSetPosition([tag], name).number, order);
    if (calculusPaperSourceTag(name) === '考试原题') {
      assert.ok(!seen.has(tag));
      seen.add(tag);
    }
  }
});
test('stacked math reserves room on the same page for an expandable answer', async () => {
  const dense = await read({
    type: 'short_answer',
    stem: 'Find the integral. $$\\begin{cases}x&x>0\\\\0&x\\leq0\\end{cases}$$',
  });
  const brief = await read({ type: 'short_answer', stem: 'Find the integral.' });
  const height = (xml) => Number(xml.match(/<w:trHeight w:val="(\d+)" w:hRule="atLeast"/)?.[1]);
  assert.ok(height(dense) >= 7000 && height(dense) < height(brief));
  assert.doesNotMatch(dense, /<w:cantSplit/);
});

test('a reused exam question shows the topic independently of the import packet', () => {
  const { paperQuestionTitle } = load('../../apps/native/src/data/problem-bank-filters.ts');
  assert.equal(paperQuestionTitle('TT2模拟B卷 · Q1 · While loops', ''), 'While loops');
  assert.equal(paperQuestionTitle('Set 02 · Q3a · Slicing', ''), 'Slicing');
  assert.equal(
    paperQuestionTitle('UTM 2025 Final · MCQ 6', 'Select one statement.'),
    'Select one statement.',
  );
  assert.equal(paperQuestionTitle('Quartiles · Q3 estimate', ''), 'Quartiles · Q3 estimate');
});
