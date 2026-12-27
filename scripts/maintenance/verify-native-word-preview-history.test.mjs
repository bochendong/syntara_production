import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { buildWordPreviewHistory } = load('../../apps/native/src/qa/word-preview-history.ts');
const { buildAdditionalPreviewProblems } = load(
  '../../apps/native/src/qa/problem-preview-fixtures.ts',
);
const { gradeLocalProblem } = load('../../apps/native/src/data/local-problem-grading.ts');
const now = Date.UTC(2026, 11, 27, 15);
const history = buildWordPreviewHistory(now);
const fixtures = buildAdditionalPreviewProblems({}, 'handwriting-qa');
const latest = (name) => history.get('handwriting-qa-' + name)[0];

test('all 14 Word preview questions have distinct attempts in newest-first order', () => {
  const ids = [
    'handwriting-qa-single',
    'handwriting-qa-parts',
    'word-table-signs',
    ...fixtures.map(({ id }) => id),
  ];
  assert.equal(ids.length, 14);
  assert.deepEqual(new Set(history.keys()), new Set(ids));
  const seen = new Set();
  for (const [id, attempts] of history) {
    assert.equal(attempts.length, 2, id);
    const [passed, first] = attempts;
    assert.ok(first.createdAt < passed.createdAt && passed.createdAt <= now, id);
    assert.ok(['partial', 'failed'].includes(first.status), id);
    assert.equal(passed.status, 'passed', id);
    assert.equal(passed.score, 1, id);
    for (const attempt of attempts) {
      assert.equal(attempt.problemId, id);
      assert.ok(attempt.id && !seen.has(attempt.id), id);
      seen.add(attempt.id);
      assert.ok(attempt.result.feedback?.trim(), id);
    }
  }
});

test('examples use the fixture answer keys and agree with the local graders', () => {
  for (const fixture of fixtures.filter(({ type }) => ['choice', 'fill_blank'].includes(type))) {
    for (const attempt of history.get(fixture.id)) {
      const grade = gradeLocalProblem(fixture, attempt.answer);
      assert.equal(attempt.status, grade.status, fixture.id);
      assert.equal(attempt.score, grade.score, fixture.id);
    }
  }
  assert.deepEqual(history.get('word-table-signs')[0].answer.cells, {
    'a:value': '-4',
    'b:value': '-6',
    'c:value': '-1',
    'd:value': '4',
  });
  assert.equal(latest('table').answer.cells['r3:output'], 'NOTHING');
  assert.match(latest('code').answer.code, /def sum_positive\(/);
  assert.match(latest('code-slots').answer.code, /def count_even\(/);
  const mixed = latest('mixed-parts');
  assert.deepEqual(Object.keys(mixed.answer.parts).sort(), [...'abcdefg']);
  assert.deepEqual(
    mixed.result.parts.map(({ label }) => label),
    [...'abcdefg'],
  );
});

function loadHistory() {
  const { extensions } = createRequire(import.meta.url);
  const previous = { '.css': extensions['.css'], '.webp': extensions['.webp'] };
  try {
    for (const key of Object.keys(previous))
      extensions[key] = (module) => {
        module.exports = 'asset';
      };
    return load('../../apps/native/src/components/problem-bank/attempt-history.tsx').AttemptHistory;
  } finally {
    for (const [key, loader] of Object.entries(previous)) {
      if (loader) extensions[key] = loader;
      else delete extensions[key];
    }
  }
}

test('sample history is readable before submission and does not renumber a live attempt', () => {
  const AttemptHistory = loadHistory();
  const examples = history.get('handwriting-qa-fill-figure');
  const live = { ...examples[0], id: 'current', createdAt: now, result: { feedback: '本轮反馈' } };
  const render = (attempts, samples) =>
    renderToStaticMarkup(createElement(AttemptHistory, { attempts, examples: samples })).replace(
      /<[^>]*>/g,
      '',
    );
  for (const [id, samples] of history) {
    const text = render([], samples);
    assert.doesNotMatch(text, /没有作答内容|我的提交/, id);
    assert.match(text, /示例 #2 · 通过.*示例 #1/s, id);
  }
  const preview = render([], examples);
  assert.match(preview, /示例 #2 · 通过.*示例作答.*第 1 空：6.*示例 #1/s);
  const reset = { ...live, id: 'reset', result: { event: 'answer_reset' } };
  const mixed = render([reset, live], examples);
  assert.match(mixed, /重置作答.*#1 · 通过.*我的提交.*本轮反馈.*示例 #2.*示例 #1/s);
  assert.doesNotMatch(render([live]), /示例/);
});
