import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  equationReturn,
  syncEquationUndo,
  wrapEquation,
  equationRows,
  protectRowEdge,
  deletesWholeEquation,
  linearFraction,
  equationParent,
  matrixCells,
  officeArguments,
  splitArgument,
  buildFraction,
  pendingMathCommand,
  mathCommandKey,
  wordBackslash,
  finishScript,
  buildRoot,
} from '../../apps/native/src/components/word-equation-input.ts';

import {
  equation,
  insertEquationRows,
  removeEquation,
} from '../../apps/native/src/components/word-insert.ts';
import { paragraphContent, toLatex } from '../../apps/native/src/components/word-equation-edit.ts';

function math(atoms, position = atoms.length) {
  const offsets = [
    { depth: 0, latex: '' },
    ...atoms.map((a) =>
      typeof a === 'string' ? { depth: 0, latex: a } : { depth: a[0], latex: a[1] },
    ),
  ];
  return {
    getElementInfo: (i) => offsets[i],
    lastOffset: atoms.length,
    position,
    selectionIsCollapsed: true,
    value: atoms.join(''),
    getValue: (a, b) =>
      offsets
        .slice(a + 1, b + 1)
        .map((a) => a.latex)
        .join(''),
  };
}
test('A slash stays linear until both operands are present', () => {
  for (const input of ['3/', '/4', '3/-', '1+3/', 'a/(b+c', 'x/4+', 'x+y'])
    assert.equal(linearFraction(math([...input])), undefined, input);
  const field = math([...'3/4']);
  field.insert = (latex, options) => {
    assert.equal(latex, '\\frac{3}{4}');
    assert.equal(options.selectionMode, 'after');
    return true;
  };
  assert.equal(buildFraction(field), true);
  assert.deepEqual(field.selection.ranges, [[0, 3]]);
  field.selectionIsCollapsed = false;
  assert.equal(buildFraction(field), false);
});
test('Word builds only the local term and unwraps grouped operands', () => {
  const expr = 'x+(a+b)/(c-d)';
  const edit = linearFraction(math([...expr]));
  assert.equal(edit.start, 2);
  assert.equal(edit.end, expr.length);
  assert.equal(edit.latex.replaceAll(' ', ''), '\\frac{a+b}{c-d}');
  assert.equal(
    linearFraction(math(['a', '/', '2', [1, ''], [1, 'k'], '^{k}'])).latex.replaceAll(' ', ''),
    '\\frac{a}{2^{k}}',
  );
});
test('A matrix cell is a boundary for both Enter and fraction conversion', () => {
  const matrix = '\\begin{bmatrix}1&3/4\\end{bmatrix}';
  const field = math([[1, ''], [1, '1'], [1, ''], [1, '3'], [1, '/'], [1, '4'], matrix], 6);
  assert.equal(equationParent(field), matrix);
  assert.deepEqual(linearFraction(field), { start: 3, end: 6, latex: '\\frac{3}{4}' });
  field.position = 7;
  assert.equal(equationParent(field), undefined);
});
test('Return in a denominator stacks only that argument and selects its new line', () => {
  const field = math([[1, ''], [1, '3'], [1, ''], [1, '4'], '\\frac{3}{4}'], 4);
  field.insert = (latex) => {
    assert.deepEqual(field.selection.ranges, [[3, 4]]);
    assert.equal(latex, '\\begin{gathered}4\\\\\\placeholder{}\\end{gathered}');
    field.position = 8;
    return true;
  };
  assert.equal(splitArgument(field), true);
  assert.deepEqual(field.selection.ranges, [[6, 7]]);
});
test('Only empty cells of partially filled matrices export as empty groups', () => {
  const partial = '\\begin{bmatrix}1&\\placeholder{}\\\\□&4\\end{bmatrix}';
  assert.equal(matrixCells(partial), '\\begin{bmatrix}1&{}\\\\{}&4\\end{bmatrix}');
  for (const value of [
    '\\begin{matrix}□&□\\end{matrix}',
    '\\frac{3}{□}',
    '\\begin{pmatrix}1&\\sqrt{□}\\end{pmatrix}',
  ])
    assert.equal(matrixCells(value), value);
});

test('Return splits at the caret, keeping the suffix unselected. End of equation exits.', () => {
  const f = math([...'1234'], 2);
  f.insert = (value) => {
    assert.equal(value, '\\\\');
    f.selectionIsCollapsed = false;
    f.position = 5;
    return true;
  };
  assert.equal(equationReturn(f, false), 'stay');
  assert.equal(f.position, 3);
  assert.equal(equationReturn(math([...'1234']), false), 'paragraph');
  const matrix = math([[1, ''], [1, '4'], '\\begin{matrix}4\\end{matrix}'], 2);
  assert.equal(equationReturn(matrix, false), 'stay');
});
test('A split inside a radical in a fraction leaves the other branches intact', () => {
  const f = math(
    [
      [1, ''],
      [1, '1'],
      [1, ''],
      [1, '4'],
      [2, ''],
      [2, '6'],
      [2, '7'],
      [1, '\\sqrt{67}'],
      '\\frac{1}{4\\sqrt{67}}',
    ],
    6,
  );
  f.insert = (value) => {
    assert.deepEqual(f.selection.ranges, [[5, 7]]);
    assert.equal(value, '\\begin{gathered}6\\\\7\\end{gathered}');
    const result = math([
      [1, ''],
      [1, '1'],
      [1, ''],
      [1, '4'],
      [2, ''],
      [3, ''],
      [3, '6'],
      [3, ''],
      [3, '7'],
      [2, value],
    ]);
    f.getElementInfo = result.getElementInfo;
    f.lastOffset = result.lastOffset;
    f.position = 10;
    return true;
  };
  assert.equal(equationReturn(f, false), 'stay');
  assert.equal(f.position, 8);
  f.position = 6;
  assert.equal(protectRowEdge(f, true), true);
  f.position = 8;
  assert.equal(protectRowEdge(f, true), false);
  f.position = 9;
  assert.equal(protectRowEdge(f, false), true);
});
test('Shift+Return keeps the expression together, further splits use the same rows', () => {
  const f = math(['a', 'b'], 1);
  f.insert = (value) => {
    assert.equal(value, '\\begin{gathered}a\\\\b\\end{gathered}');
    return true;
  };
  assert.equal(equationReturn(f, true), 'stay');
  const g = math(
    [[1, ''], [1, 'a'], [1, ''], [1, 'b'], '\\begin{gathered}a\\\\b\\end{gathered}'],
    4,
  );
  g.insert = (latex) => {
    assert.equal(latex, '\\\\');
    return true;
  };
  assert.equal(equationReturn(g, false), 'stay');
});
test('Independent equation rows preserve inner arrays, matrices, and empty paragraphs', () => {
  const nested = '\\frac{3}{4\\sqrt{\\begin{gathered}6\\\\8\\\\97\\end{gathered}}}';
  const vector = '\\begin{bmatrix}a\\\\b\\end{bmatrix}';
  const exp = 'x^{\\begin{gathered}2\\\\43\\end{gathered}}';
  const rows = ['', nested, vector, exp];
  assert.deepEqual(equationRows('\\displaylines{' + rows.join('\\\\ ') + '}'), rows);
  assert.deepEqual(equationRows(vector), [vector]);
  for (const latex of rows.slice(1)) assert.ok(equation(latex)?.omml, latex);
  const line = (textContent) => ({ localName: 'e', children: [{ localName: 't', textContent }] });
  assert.equal(
    toLatex({ localName: 'eqArr', children: [line('2'), line('43')] }),
    '\\begin{gathered}2\\\\43\\end{gathered}',
  );
});

function docFixture() {
  const ops = [];
  let depth = 8;
  const doc = {
    history: {
      async get() {
        return { undoDepth: depth };
      },
      async beginGroup() {
        ops.push('group');
        return { groupId: 'id' };
      },
      async endGroup({ groupId }) {
        ops.push(groupId);
        return { closed: true };
      },
      async undo() {
        ops.push('undo');
      },
    },
    selection: {
      async extractOoxml() {
        return { fragment: { xml: 'old' } };
      },
    },
    async delete({ target }) {
      ops.push(['delete', target.start.offset, target.end.offset]);
      depth++;
      return { success: true };
    },
    async replace({ value }) {
      ops.push(['replace', value]);
      depth++;
      return { success: true };
    },
    async insert({ target, value }) {
      ops.push(['insert', target.start.offset, value]);
      return { success: true };
    },
    blocks: {
      async split({ offset }) {
        ops.push(['split', offset]);
        return { success: true, inserted: { nodeId: 'next' } };
      },
    },
  };
  const start = { kind: 'text', blockId: 'first', offset: 5 };
  const target = { kind: 'selection', start, end: { ...start, offset: 9 } };
  const rows = [
    { omml: '12', length: 2 },
    { omml: '934', length: 3 },
  ];
  return { doc, instance: { activeEditor: { doc } }, target, rows, ops };
}
test('Replace a formula in prose, splitting at the new length with one history group', async () => {
  const { instance, target, rows, ops } = docFixture();
  const result = await insertEquationRows(instance, target, rows, 'old');
  assert.deepEqual(ops, ['group', ['replace', '12'], ['split', 7], ['insert', 0, '934'], 'id']);
  assert.deepEqual(result.selection.end, { kind: 'text', blockId: 'next', offset: 3 });
});
test('A leading blank line splits before the formula without an empty math run', async () => {
  const { instance, target, rows, ops } = docFixture();
  await insertEquationRows(instance, target, [{ omml: '', length: 0 }, rows[1]], 'old');
  assert.deepEqual(ops, ['group', ['replace', '934'], ['split', 5], 'id']);
});
test('A failed split rolls back only the current group, stale targets leave history intact', async () => {
  const { instance, doc, target, rows, ops } = docFixture();
  doc.blocks.split = async () => ({ success: false });
  await assert.rejects(insertEquationRows(instance, target, rows, 'stale'), /已变化/);
  assert.deepEqual(ops, ['group', 'id']);
  await assert.rejects(insertEquationRows(instance, target, rows, 'old'), /换行失败/);
  assert.deepEqual(ops.slice(-4), ['group', ['replace', '12'], 'id', 'undo']);
});

test('A line break cannot detach a script from its base', () => {
  const f = math(['x', [1, ''], [1, '2'], '^{2}', '+', 'y'], 1);
  f.insert = () => {
    assert.equal(f.position, 4);
    return true;
  };
  assert.equal(equationReturn(f, false), 'stay');
});
test('Partially filled nested matrices keep argument placeholders out of saved cells', () => {
  const matrix = '\\begin{matrix}1&□\\\\\\sqrt{□}&2\\end{matrix}';
  const partial = '\\begin{bmatrix}□&' + matrix + '\\end{bmatrix}';
  assert.equal(
    matrixCells(partial),
    '\\begin{bmatrix}{}&\\begin{matrix}1&{}\\\\\\sqrt{□}&2\\end{matrix}\\end{bmatrix}',
  );
  assert.equal(
    matrixCells('\\begin{gathered}a\\\\\\placeholder{}\\end{gathered}'),
    '\\begin{gathered}a\\\\{}\\end{gathered}',
  );
});

test('Removing an edited equation uses the original exact range and guards stale or empty targets', async () => {
  const { doc, instance, target, ops } = docFixture();
  doc.delete = async (input) => {
    ops.push(input);
    return { success: true };
  };
  await assert.rejects(removeEquation(instance, target, 'stale'), /已变化/);
  await assert.rejects(removeEquation(instance, { ...target, end: target.start }, 'old'), /位置/);
  assert.deepEqual(ops, []);
  const result = await removeEquation(instance, target, 'old');
  assert.deepEqual(ops, [{ target, behavior: 'exact' }]);
  assert.deepEqual(result.end, target.start);
});

test('Empty equations exit before either row-edge guard; the last character is a separate step', () => {
  const f = math(['7']);
  f.selection = { ranges: [[1, 1]] };
  assert.equal(deletesWholeEquation(f), false);
  f.position = 0;
  f.selection = { ranges: [[0, 0]] };
  assert.equal(deletesWholeEquation(f), false);
  const blank = math([]);
  assert.equal(protectRowEdge(blank, true), true);
  assert.equal(protectRowEdge(blank, false), true);
  assert.equal(deletesWholeEquation(blank), true);
});
test('A fully selected expression exits, a single empty argument or partial selection stays', () => {
  const f = math([
    [1, ''],
    [1, '\\placeholder{}'],
    [1, ''],
    [1, '\\placeholder{}'],
    '\\frac{\\placeholder{}}{\\placeholder{}}',
  ]);
  for (const ranges of [
    [[1, 2]],
    [[3, 4]],
    [[5, 5]],
    [[0, 4]],
    [
      [0, 2],
      [3, 5],
    ],
  ]) {
    f.selection = { ranges };
    assert.equal(deletesWholeEquation(f), false);
  }
  for (const direction of ['forward', 'backward']) {
    f.selection = { ranges: [[0, 5]], direction };
    assert.equal(deletesWholeEquation(f), true);
  }
});

test('Return at a selection preserves the suffix for both directions', () => {
  for (const direction of ['forward', 'backward']) {
    const f = math([...'5678'], direction === 'forward' ? 3 : 1);
    f.selection = { ranges: [[1, 3]], direction };
    Object.defineProperty(f, 'position', {
      get() {
        return this.selection.ranges[0][direction === 'forward' ? 1 : 0];
      },
      set(n) {
        this.selection.ranges = [[n, n]];
      },
    });
    Object.defineProperty(f, 'selectionIsCollapsed', {
      get() {
        const [a, b] = this.selection.ranges[0];
        return a === b;
      },
    });
    f.insert = (s) => {
      assert.equal(f.position, 1);
      assert.equal(s, '\\\\');
      f.selection.ranges = [[2, 5]];
      return true;
    };
    equationReturn(f, false);
    assert.deepEqual(f.selection.ranges, [[2, 2]]);
  }
});

test('Soft wrapping preserves nested structures and skips matrices and incomplete scripts', () => {
  const source = 'a+b+\\frac{x+y}{\\sqrt{1+z}}+c+d';
  const wrapped = wrapEquation(source, 3);
  assert.ok(wrapped.startsWith('\\begin{gathered}'));
  assert.ok(wrapped.includes('\\frac{x+y}{\\sqrt{1+z}}'));
  assert.ok(equation(wrapped)?.omml);
  for (const item of [
    'x^{-1}',
    '(-a+b)',
    '\\begin{matrix}a+b&c\\end{matrix}',
    '\\sqrt{x+y}',
    '(a+b)',
    'x^-1',
  ]) {
    assert.equal(wrapEquation(item, 2), item);
  }
});

test('A single undo covers line spacing and both rows of a split formula', async () => {
  const { instance, target, rows, ops } = docFixture();
  await insertEquationRows(instance, target, rows, 'old', async (positions) =>
    ops.push(positions.map((p) => p.blockId)),
  );
  assert.deepEqual(ops.slice(-2), [['first', 'next'], 'id']);
});

test('A mixed replacement rolls back the validated deletion on insertion failure', async () => {
  const { doc, instance, target, rows, ops } = docFixture();
  doc.insert = async () => ({ success: false });
  await assert.rejects(
    insertEquationRows(instance, target, [rows[0]], 'old', undefined, true),
    /插入失败/,
  );
  assert.deepEqual(ops, ['group', ['delete', 5, 9], 'id', 'undo']);
});
test('Mixed text and formula replacement never removes a stale selection', async () => {
  const { instance, target, rows, ops } = docFixture();
  await assert.rejects(
    insertEquationRows(instance, target, [rows[0]], 'stale', undefined, true),
    /已变化/,
  );
  assert.deepEqual(ops, ['group', 'id']);
});
test('A mixed replacement inserts at the old start and restores the new end', async () => {
  const { instance, target, rows, ops } = docFixture();
  const result = await insertEquationRows(instance, target, [rows[0]], 'old', undefined, true);
  assert.deepEqual(ops, ['group', ['delete', 5, 9], ['insert', 5, '12'], 'id']);
  assert.equal(result.selection.end.offset, 7);
});

import {
  wordClipboardText,
  wordLinearMath,
} from '../../apps/native/src/components/word-unicode-math.ts';

const officePicture =
  '<html xmlns:o="urn:schemas-microsoft-com:office:office"><body><img></body></html>';
test('Mac Word clipboard picture plus UnicodeMath restores editable equations', () => {
  for (const [input, latex] of [
    ['12/34', '\\frac{12}{34}'],
    ['∑_(i=1)^n▒√(12/34)', '\\sum _{i=1}^{n}\\sqrt{\\frac{12}{34}}'],
    ['[■(1&2@3&4)]', '\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}'],
    ['∛(x+1)', '\\sqrt[3]{x+1}'],
    ['∫_0^1▒x^2  dx', '\\int _{0}^{1}x^{2}dx'],
    ['(a+b)/x^2 ', '\\frac{a+b}{x^{2}}'],
  ]) {
    const result = wordClipboardText(officePicture, input + '\r\n\r\n');
    assert.equal(result, latex);
    assert.ok(equation(result)?.omml);
  }
});
test('Ordinary clipboard and ambiguous or incomplete equations fall through', () => {
  for (const html of ['', '<img>', officePicture + '<img>', '<p class="mso-normal">3/4</p>'])
    assert.equal(wordClipboardText(html, '3/4'), undefined);
  for (const input of [
    '3/',
    'https://example.com',
    '1\n2',
    '√(a',
    '[■(a&b)',
    '√'.repeat(100) + 'x',
    'x'.repeat(1001),
  ])
    assert.equal(wordLinearMath(input), undefined);
});
test('Cross-paragraph replacement keeps the styled suffix and does not merge undo boundaries', async () => {
  const { instance, doc, rows, ops, target } = docFixture();
  target.end = { kind: 'text', blockId: 'last', offset: 2 };
  doc.getNode = () => ({
    node: {
      kind: 'paragraph',
      paragraph: {
        inlines: [
          {
            kind: 'run',
            run: { text: 'abcd', props: { bold: true, fonts: { ascii: 'Calibri' } } },
          },
        ],
      },
    },
  });
  doc.replace = async ({ content }) => {
    ops.push(content.paragraph.inlines);
    return { success: true };
  };
  doc.blocks.delete = async ({ target }) => {
    ops.push(target.nodeId);
    return { success: true };
  };
  const result = await insertEquationRows(instance, target, [rows[0]], 'old', undefined, true, {
    ids: ['first', 'mid', 'last'],
    length: 1,
    mathLength: 0,
  });
  assert.deepEqual(ops, [
    'group',
    ['delete', 5, 6],
    [{ kind: 'run', run: { text: 'cd', props: { bold: true, fontFamily: 'Calibri' } } }],
    'mid',
    'last',
    ['insert', 5, '12'],
    'id',
  ]);
  assert.equal(result.selection.end.offset, 7);
});
test('Cross-paragraph deletion rejects changed content before touching either paragraph', async () => {
  const { instance, ops, target } = docFixture();
  target.end = { kind: 'text', blockId: 'last', offset: 2 };
  await assert.rejects(
    insertEquationRows(instance, target, [], 'stale', undefined, true, {
      ids: ['first', 'last'],
      length: 1,
      mathLength: 0,
    }),
    /原选区已变化/,
  );
  assert.deepEqual(ops, ['group', 'id']);
});

test('Upward replacement removes the old Office Math before reading the trailing text', async () => {
  const { instance, doc, rows, ops, target } = docFixture();
  target.end = { kind: 'text', blockId: 'last', offset: 3 };
  doc.getNode = () => {
    assert.deepEqual(ops.at(-1), ['delete', 1, 3]);
    return {
      node: { kind: 'paragraph', paragraph: { inlines: [{ kind: 'run', run: { text: '34' } }] } },
    };
  };
  doc.replace = async ({ content }) => {
    ops.push(content.paragraph.inlines.map(({ run }) => run.text).join(''));
    return { success: true };
  };
  doc.blocks.delete = async ({ target }) => {
    ops.push(target.nodeId);
    return { success: true };
  };
  await insertEquationRows(instance, target, [rows[0]], 'old', undefined, true, {
    ids: ['first', 'last'],
    length: 0,
    mathLength: 2,
  });
  assert.deepEqual(ops, ['group', ['delete', 1, 3], '4', 'last', ['insert', 5, '12'], 'id']);
});

test('UnicodeMath converts a complete command only at an eligible delimiter', () => {
  const symbols = new Set(['wedge', 'surd']);
  for (const [name, key, consumed, replacement] of [
    ['wed', ' ', false, undefined],
    ['wed', '+', false, undefined],
    ['wedge', ' ', true, '\\wedge'],
    ['wedge', '+', false, '\\wedge'],
    ['wedge', '2', false, undefined],
    ['wedge', 'ArrowRight', false, undefined],
    ['wedge', 's', true, 's'],
    ['sqrt', ' ', true, '\\surd'],
  ]) {
    const f = math(['a', '\\backslash', ...name, 'b'], 2 + name.length);
    let inserted;
    f.insert = (latex) => {
      inserted = latex;
      return true;
    };
    assert.equal(mathCommandKey(f, key, symbols), consumed);
    assert.equal(inserted, replacement);
    if (inserted?.startsWith('\\')) assert.deepEqual(f.selection.ranges, [[1, 2 + name.length]]);
    else assert.equal(f.selection, undefined);
  }
  assert.equal(pendingMathCommand(math(['\\backslash', 'w', [1, 'e'], [1, 'd']])), undefined);
  assert.equal(pendingMathCommand(math(['\\backslash', 'w', '\\space', 'e', 'd'])), undefined);
});

test('leading, repeated and trailing math spaces each survive MathML and Office Math', () => {
  for (const [source, count] of [
    ['\\space', 1],
    ['\\space x\\space\\space y\\space', 4],
    ['\\frac{a\\space b}{2\\space 3}', 2],
    ['\\backslash wed\\space x', 1],
  ]) {
    const { math: markup, omml } = equation(source);
    assert.equal(markup.match(/<mspace /g)?.length, count);
    assert.equal(omml.match(/<m:t xml:space="preserve"> <\/m:t>/g)?.length, count);
  }
  assert.equal(
    toLatex({ localName: 'r', children: [{ localName: 't', textContent: '  ' }] }),
    '\\space \\space ',
  );
  assert.equal(
    toLatex({ localName: 'r', children: [{ localName: 't', textContent: 'a  b' }] }),
    'a\\space \\space b',
  );
  assert.equal(linearFraction(math(['x', '\\space', '3', '/', '4'])).start, 2);
  assert.equal(linearFraction(math(['a', '\\wedge', '3', '/', '4'])).start, 2);
});

test('only a finished script consumes space, leaving fraction and matrix slots editable', () => {
  for (const parent of [
    '^{2}',
    '_{2}',
    '{}^{2}',
    '\\frac{a}{2}',
    '\\begin{matrix}2\\end{matrix}',
  ]) {
    const f = math(['x', [1, ''], [1, '2'], parent], 3);
    const finished = !parent.startsWith('\\');
    assert.equal(finishScript(f, false), false);
    assert.equal(f.position, 3);
    assert.equal(finishScript(f, true), finished);
    assert.equal(f.position, finished ? 4 : 3);
  }
  assert.equal(finishScript(math(['x', [1, ''], [1, '2'], [1, '3'], '^{23}'], 3), true), false);
});
test('second space builds only the local radical operand', () => {
  const f = math(['a', '+', '\\surd', 'x', 'y']);
  f.insert = (value) => {
    assert.equal(value, '\\sqrt{x y}');
    return true;
  };
  assert.equal(buildRoot(f), true);
  assert.deepEqual(f.selection.ranges, [[2, 5]]);
  assert.equal(buildRoot(math(['\\surd'])), false);
  assert.equal(buildRoot(math(['\\surd', 'a', '\\space', 'b'])), false);
});

test('A cleared nested argument exports an empty Office Math slot without persisting editor placeholders', () => {
  const f = '\\frac{1}{\\sqrt{\\placeholder{}}}';
  assert.equal(officeArguments(f), '\\frac{1}{\\sqrt{}}');
  assert.equal(officeArguments('a^{□}+b_\\placeholder{}'), 'a^{}+b_{}');
  assert.equal(
    officeArguments('\\begin{matrix}□&□\\end{matrix}'),
    '\\begin{matrix}□&□\\end{matrix}',
  );
  assert.equal(officeArguments('a+\\placeholder{}'), 'a+\\placeholder{}');
});

test('Equation navigation records the selection before the next typing group', () => {
  let saved;
  const history = { lastOp: 'insert-mord' };
  const field = {
    position: 5,
    selectionIsCollapsed: true,
    _mathfield: {
      undoManager: history,
      stopCoalescingUndo() {
        saved = field.position;
        history.lastOp = undefined;
      },
    },
  };
  syncEquationUndo(field);
  assert.equal(saved, 5);
  syncEquationUndo(field, ' ');
  assert.equal(history.lastOp, undefined);
  history.lastOp = 'insert-space';
  syncEquationUndo(field, '4');
  assert.equal(history.lastOp, 'insert-mord');
  syncEquationUndo(field, ' ');
  assert.equal(history.lastOp, 'insert-space');
  syncEquationUndo(field, '+');
  assert.equal(history.lastOp, 'insert-space');
  field.selectionIsCollapsed = false;
  syncEquationUndo(field, 'q');
  assert.equal(history.lastOp, 'insert-space');
  assert.doesNotThrow(() => syncEquationUndo({}));
});

test('Reading Office Math braces preserves one accent and no duplicate limits', () => {
  const arg = (localName, textContent) => ({
    localName,
    children: [{ localName: 't', textContent }],
  });
  for (const [kind, symbol, expected] of [
    ['limUpp', '⏞', '\\overbrace{x}'],
    ['limLow', '⏟', '\\underbrace{x}'],
    ['limLow', 'i', 'x_{i}'],
    ['limUpp', 'n', 'x^{n}'],
  ]) {
    assert.equal(
      toLatex({ localName: kind, children: [arg('e', 'x'), arg('lim', symbol)] }),
      expected,
    );
  }
});

test('Visible paragraph marks do not turn an empty paragraph into an inline formula', () => {
  const copy = {
    textContent: '¶',
    querySelectorAll: () => [
      {
        remove() {
          copy.textContent = '';
        },
      },
    ],
  };
  const paragraph = { textContent: '¶', querySelectorAll: () => [{}], cloneNode: () => copy };
  assert.equal(paragraphContent(paragraph), '');
  assert.equal(paragraph.textContent, '¶');
  assert.equal(paragraphContent({ textContent: ' ¶ ', querySelectorAll: () => [] }), '¶');
});

test('Word recognizes the command key on Latin and CJK layouts without consuming other punctuation', () => {
  for (const [key, code] of [
    ['\\', 'Backslash'],
    ['\\', ''],
    ['、', 'Backslash'],
    ['＼', 'IntlBackslash'],
    ['¥', 'IntlYen'],
  ])
    assert.equal(wordBackslash(key, code), true);
  for (const [key, code] of [
    ['<', 'IntlBackslash'],
    ['、', 'Comma'],
    ['|', 'Backslash'],
    ['Process', 'Backslash'],
  ])
    assert.equal(wordBackslash(key, code), false);
});
