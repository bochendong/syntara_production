import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { RacketChoices, racketBooleanDraft, racketBooleanTable } = load(
  '../../apps/native/src/components/problem-bank/word-racket-choices.tsx',
);
const { parseRacketTableAnswer, racketTableAnswerSource } = load(
  '../../lib/problem-bank/racket-answer.ts',
);
const spec = { mode: 'constants' };
const table = {
  type: 'table',
  racketAnswer: spec,
  quickAnswers: ['true', 'false'],
  columns: [
    { role: 'given', id: 'statement' },
    { role: 'answer', id: 'answer' },
  ],
  rows: ['a', 'b'].map((id) => ({
    id: 'statement_' + id,
    cells: { statement: 'Statement ' + id },
  })),
};
test('boolean controls preserve unfilled cells, code drafts, and grading keys', () => {
  assert.equal(racketBooleanTable(table), table);
  assert.equal(racketBooleanTable({ ...table, quickAnswers: ['a', 'b'] }), undefined);
  assert.equal(racketBooleanTable({ ...table, racketAnswer: { mode: 'expressions' } }), undefined);
  const code = racketTableAnswerSource(table, spec, { 'statement_a:answer': 'false' });
  const cells = racketBooleanDraft(table, spec, code);
  assert.deepEqual(cells, { 'statement_a:answer': 'false' });
  const html = renderToStaticMarkup(
    createElement(RacketChoices, { table, spec, cells, disabled: true }),
  );
  assert.equal((html.match(/disabled=""/g) ?? []).length, 4);
  assert.equal((html.match(/aria-pressed="true"/g) ?? []).length, 1);
  const click = (row, id) => {
    let next;
    const groups = RacketChoices({
      table,
      spec,
      cells,
      update: (s) => {
        next = s;
      },
    }).props.children;
    groups[row].props.children[1][id].props.onClick();
    return parseRacketTableAnswer(table, spec, next);
  };
  assert.deepEqual(click(1, 0), {
    cells: { 'statement_a:answer': 'false', 'statement_b:answer': 'true' },
    missing: 0,
  });
  assert.deepEqual(click(0, 1), { cells: {}, missing: 2 });
});
test('handwritten definitions are never replaced by automatic selections', () => {
  const code = racketTableAnswerSource(table, spec);
  for (const source of [';; note\n' + code, code + '(', code.replace('???', '4')]) {
    assert.equal(racketBooleanDraft(table, spec, source), undefined);
  }
});
