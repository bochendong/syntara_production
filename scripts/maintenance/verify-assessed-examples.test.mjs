import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import JSZip from 'jszip';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, {
  jsx: { runtime: 'automatic' },
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
});
const { notebookProblemImportDraftSchema, getLocalizedProblemContent } = load(
  '../../lib/problem-bank/index.ts',
);
const { verifyNotebookCodeDraftReferenceAnswer } = load(
  '../../lib/server/notebook-problems/judge.ts',
);
const { visibleCodeTests } = load('../../lib/problem-bank/visible-code-tests.ts');
const { codeReadyToSubmit, allPublicTestsPassed } = load(
  '../../apps/native/src/data/public-test-gate.ts',
);
const { examFile } = load('../../apps/native/src/components/problem-bank/ut/exam-file.ts');
const { wordCodePrompt } = load(
  '../../apps/native/src/components/problem-bank/word-exam-prompt.ts',
);
const { CodeProblemStatement, ProblemStatement, asCodeContent, NativeCodePlayground } = (() => {
  const { extensions } = createRequire(import.meta.url);
  const saved = { ...extensions };
  try {
    for (const ext of ['.css', '.webp']) extensions[ext] = () => {};
    return {
      ...load('../../components/problem-bank/code-problem-statement.tsx'),
      ...load('../../apps/native/src/components/problem-bank/problem-presentation.tsx'),
      ...load('../../apps/native/src/components/problem-bank/native-code-playground.tsx'),
    };
  } finally {
    for (const ext of ['.css', '.webp']) {
      if (saved[ext]) extensions[ext] = saved[ext];
      else delete extensions[ext];
    }
  }
})();

const draft = notebookProblemImportDraftSchema.parse({
  draftId: 'write-examples',
  source: 'pdf',
  title: 'Write the examples',
  type: 'code',
  publicContent: {
    type: 'code',
    assessExamples: true,
    stem: 'Write two doctests.',
    starterCode: 'def twice(x):\n    pass',
    sampleIO: [
      { input: 'twice(47371)', output: '94742', explanation: 'Example detail' },
      { input: 'twice(-47371)', output: '-94742' },
    ],
    publicTestCode: `import unittest
from submission import twice
class Public(unittest.TestCase):
    def test_positive(self):
        self.assertEqual(twice(47371), 94742)
    def test_negative(self):
        self.assertEqual(twice(-47371), -94742)`,
    translations: {
      'zh-CN': {
        stem: '请自行编写两个示例。',
        sampleExplanations: [{ index: 0, explanation: '示例答案' }],
      },
    },
  },
  grading: { type: 'code', solutionCode: 'def twice(x):\n    return 2 * x' },
  secretJudge: {
    secretTests: [0, 5, -9].map((x, index) => ({
      id: 'hidden-' + index,
      expression: 'twice(' + x + ')',
      expected: String(2 * x),
    })),
  },
});
const content = draft.publicContent;
const answers = /47371|94742|Example detail|示例答案/;
const render = (component, props) => renderToStaticMarkup(createElement(component, props));

test('both problem banks render the same code, constraints and sample results', () => {
  const statement = {
    ...content,
    assessExamples: undefined,
    language: 'python',
    statementSections: [
      {
        id: 'instructions',
        kind: 'examples',
        title: 'Trace this call',
        items: ['Keep the list.'],
        code: 'print(42)',
      },
    ],
    sampleIO: [{ input: 'values.append(1)', output: 'None', explanation: 'The list changes.' }],
    constraints: ['0 < n < 10'],
  };
  for (const component of [CodeProblemStatement, ProblemStatement]) {
    const html = render(component, { content: statement, locale: 'en-US' });
    assert.match(html, /Trace this call/);
    assert.match(html, /Keep the list\./);
    assert.match(html, /data-code="block"/);
    assert.match(html, /data-code="inline"/);
    assert.match(html, /data-code="console".*Return value:.*None/s);
    assert.equal(html.split('The list changes.').length, 2);
  }
});

test('assessed calls stay out of both languages, web, native, Word and the downloadable paper', async () => {
  assert.equal(content.assessExamples, true);
  for (const locale of ['en-US', 'zh-CN']) {
    const localized = getLocalizedProblemContent(content, locale);
    const doc = await examFile(
      localized,
      { course: 'Example', source: 'Practice' },
      locale === 'zh-CN',
    );
    const zip = await JSZip.loadAsync(doc, { checkCRC32: true });
    for (const output of [
      render(CodeProblemStatement, { content: localized, locale }),
      render(ProblemStatement, { content: localized, locale }),
      wordCodePrompt(asCodeContent(localized), undefined, locale),
      await zip.file('word/document.xml').async('string'),
    ]) {
      assert.doesNotMatch(output, answers);
      assert.ok(output.includes(localized.stem), output);
    }
  }
  const instructions = {
    id: 'directions',
    kind: 'examples',
    title: 'Examples',
    body: 'Use two different inputs.',
  };
  assert.match(
    wordCodePrompt({ ...content, statementSections: [instructions] }, undefined, 'en-US'),
    /Use two different inputs/,
  );
  const ordinary = { ...content, assessExamples: undefined };
  assert.match(wordCodePrompt(ordinary, undefined, 'en-US'), /twice\(47371\)/);
  assert.match(render(CodeProblemStatement, { content: ordinary, locale: 'en-US' }), answers);
});

test('native cases run unchanged and stay individually accessible without giving away calls or placeholders', () => {
  const code = 'def twice(x): return x * 2';
  for (const input of [
    content,
    {
      ...content,
      publicTests: [{ id: 'positive', expression: 'twice(47371)', expected: '94742' }],
    },
  ]) {
    const tests = visibleCodeTests(asCodeContent(input));
    const normal = visibleCodeTests({ ...input, assessExamples: undefined });
    assert.deepEqual(
      tests,
      normal.map((row) => ({ ...row, assessExamples: true })),
    );
    const panel = (rows) =>
      render(NativeCodePlayground, {
        code,
        files: [],
        tests: rows,
        example: input.sampleIO[0].input,
      });
    const html = panel(tests);
    assert.doesNotMatch(html, answers);
    assert.match(html, /运行全部/);
    assert.equal(html.match(/data-testid="native-code-test-case"/g).length, tests.length);
    assert.match(panel(normal), answers);
    const receipt = { code, passed: true };
    const results = Object.fromEntries(tests.map(({ id }) => [id, receipt]));
    assert.ok(allPublicTestsPassed(tests, results, code));
    assert.equal(codeReadyToSubmit(input, undefined, code), false);
    assert.equal(codeReadyToSubmit(input, receipt, code + ' '), false);
    assert.ok(codeReadyToSubmit(input, receipt, code));
  }
});

test('preflight still requires two executable correct examples and checks both suites', async () => {
  const check = (sampleIO) =>
    verifyNotebookCodeDraftReferenceAnswer({
      ...draft,
      publicContent: { ...content, sampleIO },
    });
  const good = await check(content.sampleIO);
  assert.ok(good.passed, JSON.stringify(good.errors));
  assert.equal(good.publicTestCount, 2);
  assert.equal(good.secretTestCount, 3);
  const missing = await check(content.sampleIO.slice(0, 1));
  assert.equal(missing.passed, false);
  assert.match(missing.errors.join(' '), /sampleIO/);
  const wrong = await check([content.sampleIO[0], { ...content.sampleIO[1], output: '99' }]);
  assert.equal(wrong.passed, false);
  assert.match(wrong.errors.join(' '), /example_2/);
});
