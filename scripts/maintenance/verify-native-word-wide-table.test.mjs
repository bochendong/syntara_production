import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createJiti } from 'jiti';

registerHooks({
  load(url, context, nextLoad) {
    return url.endsWith('.css')
      ? { format: 'module', source: '', shortCircuit: true }
      : nextLoad(url, context);
  },
});
const load = createJiti(import.meta.url, {
  alias: { '@': process.cwd() },
  jsx: { runtime: 'automatic' },
});
const { NativeTableAnswer } = await load.import(
  '../../apps/native/src/components/problem-bank/native-table-answer.tsx',
);
const { wordFieldsFor } = await load.import(
  '../../apps/native/src/components/problem-bank/word-fields.ts',
);

const given = (id, cellKind = 'code') => ({ id, header: id, role: 'given', cellKind });
const answer = (id) => ({ id, header: id, role: 'answer', cellKind: 'text' });
const table = {
  type: 'table',
  stem: 'Track the outcomes.',
  columns: [
    given('Case', 'text'),
    given('Setup'),
    given('Call'),
    answer('Outcome'),
    answer('Value'),
  ],
  rows: ['i', 'ii'].map((id) => ({
    id,
    cells: { Case: 'File has changed', Setup: 'flag = True', Call: 'read_file(flag)' },
  })),
  answerOptions: { 'i:Outcome': ['run', 'error'], 'ii:Outcome': ['run', 'error'] },
};
const render = (props = {}) =>
  renderToStaticMarkup(
    React.createElement(NativeTableAnswer, {
      content: table,
      locale: 'en-US',
      values: { 'i:Outcome': 'run', 'ii:Value': 'prior text' },
      onChange: () => {},
      ...props,
    }),
  );

test('mixed file-tracing rows retain one select and one writable cell per row', () => {
  // DOCX answer cells cannot hold the per-row list of allowed values.
  assert.equal(wordFieldsFor(table), undefined);
  assert.ok(wordFieldsFor({ ...table, answerOptions: {} }));
  const html = render();
  assert.match(html, /data-wide="true"/);
  assert.equal((html.match(/scope="col"/g) ?? []).length, 5);
  assert.equal((html.match(/class="native-table-caption" aria-hidden="true"/g) ?? []).length, 10);
  assert.match(html, /native-table-row-label">ii<\/span>/);
  assert.equal((html.match(/role="combobox"/g) ?? []).length, 2);
  assert.equal((html.match(/<textarea/g) ?? []).length, 2);
  assert.equal((html.match(/aria-label="Copy previous row"/g) ?? []).length, 1);
  assert.match(html, /<textarea aria-label="2 Value"[^>]*>prior text<\/textarea>/);
  for (const [, cell] of html.matchAll(/<td class="native-table-given"[^>]*>([\s\S]*?)<\/td>/g)) {
    assert.doesNotMatch(cell, /<textarea|<button|<input/);
  }
});

test('disabled, reference and narrow tables retain their original controls', () => {
  const disabled = render({ disabled: true });
  assert.doesNotMatch(disabled, /Copy previous row/);
  assert.equal((disabled.match(/<(?:button|textarea)[^>]+ disabled=/g) ?? []).length, 4);
  const reference = render({ reference: true });
  assert.doesNotMatch(reference, /data-wide|<textarea|<button|native-table-caption/);
  assert.match(reference, /prior text/);
  const narrow = render({ content: { ...table, columns: [table.columns[0], table.columns[3]] } });
  assert.doesNotMatch(narrow, /data-wide|native-table-caption/);
  assert.equal((narrow.match(/role="combobox"/g) ?? []).length, 2);
});
