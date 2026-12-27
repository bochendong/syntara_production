import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' }, fsCache: false });
const { AnswerTableBlocks } = load(
  '../../apps/native/src/components/word-editor/answer-selection.ts',
);
const { answerCell, editAnswerCell } = load(
  '../../apps/native/src/components/word-editor/answer-table-session.ts',
);
const table = {
  type: 'table',
  stem: 'Evaluate each row.',
  rows: [
    { id: 'a', cells: { code: 'print(4)' } },
    { id: 'b', cells: { code: 'print(5)' } },
  ],
  columns: [
    { id: 'code', header: 'Code', role: 'given', cellKind: 'code' },
    { id: 'out', header: 'Output', role: 'answer', cellKind: 'output' },
    { id: 'val', header: 'Value', role: 'answer', cellKind: 'text' },
  ],
  runnable: true,
};
const point = (blockId, offset = 0) => ({ kind: 'text', blockId, offset });
const at = (start, end = start) => ({ kind: 'selection', start: point(start), end: point(end) });

function mock() {
  const blocks = [
    { nodeId: 'prompt', text: 'Question' },
    ...table.rows.flatMap(({ id }, i) =>
      table.columns.map((col, j) => ({
        nodeId: id + col.id,
        text: col.id,
        tableContext: {
          tableOrdinal: 0,
          rowIndex: i + 1,
          columnIndex: j + 1,
          rowspan: 1,
          colspan: 1,
        },
      })),
    ),
  ];
  const guard = new AnswerTableBlocks();
  guard.update(blocks, table);
  const writes = [];
  const history = [];
  const selection = {
    target: at('bout'),
    getSnapshot: () => ({ status: 'ready', selectionTarget: selection.target }),
    capture: () => null,
    apply: (target) => {
      selection.target = target;
    },
  };
  const doc = {
    extract: () => ({ blocks }),
    history: {
      get: () => ({ undoDepth: writes.length ? 1 : 0 }),
      beginGroup: () => history.push('begin'),
      endGroup: () => {
        history.push('end');
        return { closed: true };
      },
      undo: () => history.push('undo'),
    },
    clipboard: {
      serializeSelection: ({ target }) => ({
        plan: { source: target.start.blockId, fragment: { blocks: [{ kind: 'paragraph' }] } },
      }),
      insert: (input) => {
        writes.push(input);
        return { success: true };
      },
    },
    delete: (input) => {
      writes.push(input);
      return { success: true };
    },
  };
  const root = { isConnected: true, closest: () => null };
  const instance = { activeEditor: { doc }, ui: { selection }, focus: () => {} };
  return { session: { instance, guard, root, table }, blocks, writes, history, selection, doc };
}

test('quick answer replaces only the selected output cell in the live document', async () => {
  const { session, blocks, writes, history, selection } = mock();
  const selected = answerCell(session);
  assert.equal(selected.rowIndex, 2);
  assert.equal(selected.columnIndex, 2);
  blocks.find((block) => block.nodeId === 'bout').text = 'unsaved output';
  await editAnswerCell(session, selected, 'ERROR');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].payload.items[0].data, 'ERROR');
  assert.deepEqual(writes[0].target, {
    ...at('bout'),
    end: point('bout', 'unsaved output'.length),
  });
  assert.equal(selection.target.start.blockId, 'bout');
  assert.deepEqual(history, ['begin', 'end']);
});

test('copy previous row keeps the two native fragments in one undo group and skips given cells', async () => {
  const { session, writes, history } = mock();
  await editAnswerCell(session, answerCell(session));
  assert.deepEqual(
    writes.map(({ target, plan, formattingMode }) => [
      target.start.blockId,
      plan.source,
      formattingMode,
    ]),
    [
      ['bout', 'aout', 'preserve-source'],
      ['bval', 'aval', 'preserve-source'],
    ],
  );
  assert.deepEqual(history, ['begin', 'end']);
});

test('copying an empty cell clears only its target and a partial failure rolls back the edit', async () => {
  const { session, blocks, doc, writes, history } = mock();
  blocks.find((block) => block.nodeId === 'aout').text = '';
  doc.clipboard.insert = () => ({ success: false, failure: { code: 'INVALID_TARGET' } });
  await assert.rejects(editAnswerCell(session, answerCell(session)));
  assert.equal(writes[0].behavior, 'exact');
  assert.equal(writes[0].target.start.blockId, 'bout');
  assert.deepEqual(history, ['begin', 'end', 'undo']);
});

test('invalid commands and locked, mixed, stale or disconnected targets cannot write', async () => {
  const { session, writes, selection } = mock();
  const initial = answerCell(session);
  await assert.rejects(editAnswerCell(session, initial, 'not a quick answer'));
  for (const invalid of [at('prompt'), at('bcode'), at('bout', 'bval'), at('unmapped')]) {
    selection.target = invalid;
    assert.equal(answerCell(session), undefined);
    await assert.rejects(editAnswerCell(session, initial, 'ERROR'));
  }
  selection.target = at('aout');
  await assert.rejects(editAnswerCell(session, initial, 'ERROR'));
  await assert.rejects(editAnswerCell(session, answerCell(session)));
  selection.target = at('bval');
  await assert.rejects(editAnswerCell(session, answerCell(session), 'ERROR'));
  selection.target = at('bout');
  session.root.isConnected = false;
  await assert.rejects(editAnswerCell(session, initial, 'ERROR'));
  assert.deepEqual(writes, []);
});

test('the compact Word actions show output shortcuts and enable the runner only after grading', () => {
  const { extensions } = createRequire(import.meta.url);
  const css = extensions['.css'];
  try {
    extensions['.css'] = () => {};
    const { WordTableActions } = load(
      '../../apps/native/src/components/problem-bank/WordTableActions.tsx',
    );
    const render = (props = {}) =>
      renderToStaticMarkup(createElement(WordTableActions, { table, locale: 'zh-CN', ...props }));
    const before = render();
    assert.match(before, /报错/);
    assert.match(before, /无输出/);
    assert.match(before, /复制上一行/);
    assert.doesNotMatch(before, /运行这一行/);
    assert.match(render({ results: [{ key: 'a:out', correct: true }] }), /运行这一行/);
    assert.equal(
      render({ table: { ...table, columns: [table.columns[0], table.columns[2]] } }),
      '',
    );
  } finally {
    if (css) extensions['.css'] = css;
    else delete extensions['.css'];
  }
});
