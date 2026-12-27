import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEquationNavigation,
  equationJump,
  normalizeEquationDrag,
  caretMetrics,
  argumentMetrics,
  printedOffset,
  printedScriptEdge,
  moveWrappedLine,
  structureRange,
} from '../../apps/native/src/components/word-equation-caret.ts';
import {
  textCaretMetrics,
  equationOffset,
  adjacentText,
  equationRoom,
  equationWidthBudget,
  equationRangeSelected,
  equationInsets,
  equationCaretShift,
} from '../../apps/native/src/components/word-equation-edit.ts';

test('Caret height follows the main font with a readable minimum for nested scripts', () => {
  const main = caretMetrics(20, 20, 70, false);
  const script = caretMetrics(20, 11, 70, true);
  assert.ok(main.height > script.height);
  assert.ok(script.height > script.shade);
  assert.ok(script.height >= 16);
  assert.equal(caretMetrics(20, 20, 18, true).height, 18);
  assert.equal(caretMetrics(40, 22, 140, true).height, 2 * script.height);
});

test('Right exits a script at the full width of its term and the center of its base', () => {
  const term = (left, ...args) => ({
    children: [
      { getBoundingClientRect: () => ({ top: 40, height: 10 }) },
      ...args.map((textContent) => ({ textContent })),
    ],
    getBoundingClientRect: () => ({ width: 24, right: left + 24 }),
  });
  const math = {
    querySelectorAll: () => [term(0, '2'), term(32, 'i'), term(64, 'i', '2'), term(96, '2')],
  };
  for (const [textContent, right] of [
    ['2', 24],
    ['i\u200b', 56],
    ['i2\u200b', 88],
    ['2', 120],
  ]) {
    assert.deepEqual(printedScriptEdge(math, { textContent }, right - 2, 38), {
      right,
      center: 45,
    });
  }
  assert.equal(printedScriptEdge(math, { textContent: 'j' }, 24, 38), undefined);
});

test('A wider printed formula moves the following caret and text, never the preceding caret', () => {
  for (const scale of [0.75, 1, 1.1, 1.5]) {
    const runs = [
      { left: 50 * scale, width: 80 * scale, measured: 55 * scale },
      { left: 145 * scale, width: 20 * scale, measured: 30 * scale },
    ];
    assert.equal(equationOffset(50 * scale, runs, 'left'), 0);
    assert.ok(Math.abs(equationOffset(105 * scale, runs, 'left') - 25 * scale) < 0.01);
    assert.ok(Math.abs(equationOffset(118 * scale, runs, 'left') - 25 * scale) < 0.01);
    assert.ok(Math.abs(equationOffset(150 * scale, runs, 'left') - 15 * scale) < 0.01);
  }
});

test('Centered and right-aligned formulas compensate for both line origin and run size', () => {
  const center = [{ left: 60, width: 80, measured: 50 }];
  assert.equal(equationOffset(75, center, 'center'), -15);
  assert.equal(equationOffset(125, center, 'center'), 15);
  assert.equal(equationOffset(90, center, 'right'), -30);
  assert.equal(equationOffset(140, center, 'right'), 0);
});

test('Shift and arrows span a whole fraction or a scripted base at the boundary', () => {
  const atoms = ['', 'x', '+', '', 'a', '', 'b', '\\frac{a}{b}', '+', 'y', '', 'i', '_i'];
  const depth = [0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 0];
  const field = {
    lastOffset: atoms.length - 1,
    getElementInfo: (i) => ({ latex: atoms[i], depth: depth[i] }),
  };
  assert.deepEqual(structureRange(field, 7, true), [2, 7]);
  assert.deepEqual(structureRange(field, 2, false), [2, 7]);
  assert.deepEqual(structureRange(field, 12, true), [8, 12]);
  assert.deepEqual(structureRange(field, 8, false), [8, 12]);
  assert.equal(structureRange(field, 4, true), undefined);
  assert.equal(structureRange(field, 1, true), undefined);
});

test('Both edges of a fraction keep fractional baseline corrections at any zoom', () => {
  const math = { left: 12, right: 28, top: 8.8, height: 30 };
  for (const left of [math.left, math.right]) {
    const caret = { left, top: 14, bottom: 34, height: 20 };
    assert.ok(Math.abs(equationCaretShift(caret, math, math) + 0.2) < 1e-6);
    assert.equal(equationCaretShift(caret, math, { ...math, top: 9 }), 0);
  }
});

test('a full line preserves its inline formula box and still fits oversized matrices', () => {
  // The printed temperature was incorrectly fitted into just 6px of a 600px line.
  assert.equal(equationWidthBudget(600, 592, 32.0938), 32.0938);
  assert.equal(equationWidthBudget(600, 602, 32), 32);
  assert.equal(equationWidthBudget(600, 320, 32), 278);
  assert.equal(equationWidthBudget(600, 0, 840), 598);
  assert.equal(equationWidthBudget(180, 40, 0), 138);
});

test('Stacked formulas use available paragraph gaps before shrinking', () => {
  assert.deepEqual(equationRoom(20, 38, 9, 16), { limit: 38, up: 6, down: 12 });
  assert.deepEqual(equationRoom(20, 50, 9, 16), { limit: 39, up: 6, down: 13 });
  assert.deepEqual(equationRoom(20, 35, 0, 0), { limit: 20, up: 0, down: 0 });
  assert.deepEqual(equationRoom(20, 30, Infinity, Infinity), { limit: 30, up: 5, down: 5 });
});

test('Enter reserves space inside the previous equation when the new paragraph is flush', () => {
  for (const scale of [0.8, 1, 1.1, 1.5, 2]) {
    const { top, bottom } = equationInsets(9, 0);
    const room = 20 - top - bottom;
    const { limit, up } = equationRoom(room, 30, 9, 0);
    assert.equal((20 - (top - up + limit)) * scale, 2 * scale);
  }
  assert.deepEqual(equationInsets(0, 0), { top: 2, bottom: 2 });
  assert.deepEqual(equationInsets(5, 12), { top: 0, bottom: 0 });
});

test('A root index or operator limit stays readable and a matrix caret stays in its row', () => {
  const limit = argumentMetrics(20, 6, 'limit');
  const cell = argumentMetrics(20, 12, 'cell', 18);
  assert.ok(limit.height > limit.shade && limit.shade >= 6);
  assert.equal(cell.height, 18);
  assert.equal(argumentMetrics(20, 8, 'fraction').height, 9);
  assert.ok(argumentMetrics(20, 14, 'body').height > limit.height);
});

test('Clicking repeated symbols distinguishes a sum index from its operand', () => {
  const bounds = (left, top) => ({
    left,
    top,
    right: left + 6,
    bottom: top + 10,
    width: 6,
    height: 10,
  });
  const boxes = [bounds(0, 20), bounds(28, 10)];
  const math = {
    isConnected: true,
    querySelectorAll: () =>
      boxes.map((b) => ({ textContent: '𝑖', getBoundingClientRect: () => b })),
  };
  const field = {
    lastOffset: 4,
    getElementInfo: (i) => (i % 2 === 0 ? { latex: 'i', bounds: boxes[i / 2 - 1] } : undefined),
  };
  assert.equal(printedOffset(field, math, 1, 22), 1);
  assert.equal(printedOffset(field, math, 5, 22), 2);
  assert.equal(printedOffset(field, math, 33, 12), 4);
  assert.equal(printedOffset(field, math, 26, 17), undefined);
});

test('Home font size includes complete equations across a mixed selection in both directions', () => {
  for (const [a, b, c, d] of [
    [1, 4, 3, 7],
    [3, 7, 1, 4],
  ]) {
    assert.equal(equationRangeSelected(a, b, c, d, 1, 0, 3), false);
    assert.equal(equationRangeSelected(a, b, c, d, 1, 4, 1), true);
    assert.equal(equationRangeSelected(a, b, c, d, 2, 0, 16), true);
    assert.equal(equationRangeSelected(a, b, c, d, 3, 5, 2), true);
    assert.equal(equationRangeSelected(a, b, c, d, 3, 5, 3), false);
    assert.equal(equationRangeSelected(a, b, c, d, 4, 0, 1), false);
  }
  assert.equal(equationRangeSelected(1, 3, 1, 0, 1, 0, 3), true);
  assert.equal(equationRangeSelected(1, 3, 1, 3, 1, 0, 3), false);
});

function navigationField(atoms, position) {
  const nav = createEquationNavigation();
  const field = {
    lastOffset: atoms.length - 1,
    value: 'fixture',
    getElementInfo(i) {
      const a = atoms[i];
      return typeof a === 'string' ? { latex: a, depth: 0 } : a && { depth: a[0], latex: a[1] };
    },
    get position() {
      return this.range[this.selection.direction === 'backward' ? 0 : 1];
    },
    set position(n) {
      this.selection = { ranges: [[n, n]], direction: 'forward' };
    },
    get range() {
      return this.selection.ranges[0];
    },
    insert(text) {
      this.replacement = { range: this.range, text };
      return true;
    },
    press(key, shift = false) {
      return nav.handle(this, key, shift);
    },
  };
  field.position = position;
  return field;
}

const fraction = [
  '',
  'a',
  '+',
  [1, ''],
  [1, '1'],
  [1, '2'],
  [1, ''],
  [1, '3'],
  [1, '4'],
  '\\frac{12}{34}',
  '+',
  'b',
];
test('At fraction boundaries first Delete or Backspace selects only the structure', () => {
  for (const [offset, key] of [
    [2, 'Delete'],
    [9, 'Backspace'],
    [3, 'Backspace'],
    [5, 'Delete'],
    [6, 'Backspace'],
    [8, 'Delete'],
  ]) {
    const f = navigationField(fraction, offset);
    assert.ok(f.press(key));
    assert.deepEqual(f.range, [2, 9]);
    assert.equal(f.press(key), false); // the editor deletes the selected range
  }
  assert.equal(navigationField(fraction, 4).press('Backspace'), false);
});
test('Shift across a fraction and operator shrinks back to the inner selection and caret', () => {
  const f = navigationField(fraction, 4);
  for (const [key, expected] of [
    ['ArrowRight', [4, 5]],
    ['ArrowRight', [2, 9]],
    ['ArrowRight', [2, 10]],
    ['ArrowLeft', [2, 9]],
    ['ArrowLeft', [4, 5]],
    ['ArrowLeft', [4, 4]],
  ]) {
    f.press('Shift', true);
    assert.ok(f.press(key, true));
    assert.deepEqual(f.range, expected);
  }
});
test('Deleting the entire numerator leaves an editable slot; an empty slot selects its parent', () => {
  const f = navigationField(fraction, 3);
  f.press('ArrowRight', true);
  f.press('ArrowRight', true);
  f.press('Delete');
  assert.deepEqual(f.replacement, { range: [3, 5], text: '\\placeholder{}' });
  const g = navigationField(
    ['', [1, ''], [1, '\\placeholder{}'], [1, ''], [1, '3'], '\\frac{\\placeholder{}}{3}'],
    2,
  );
  g.selection = { ranges: [[1, 2]] };
  g.press('Backspace');
  assert.deepEqual(g.range, [0, 5]);
});
test('Promote to a radical before the enclosing fraction and keep its denominator', () => {
  const f = navigationField(
    ['', [1, ''], [2, ''], [2, 'x'], [1, '\\sqrt{x}'], [1, ''], [1, '3'], '\\frac{\\sqrt{x}}{3}'],
    2,
  );
  f.press('Backspace');
  assert.deepEqual(f.range, [1, 4]);
  f.press('Backspace');
  assert.deepEqual(f.replacement, { range: [1, 4], text: '\\placeholder{}' });
});
test('Script arrow navigation and Backspace include the attached base, not the preceding sign', () => {
  const f = navigationField(['', 'a', '+', 'x', [1, ''], [1, '2'], [1, '3'], '^{23}'], 5);
  f.press('ArrowDown');
  assert.equal(f.position, 3);
  f.press('ArrowUp');
  assert.equal(f.position, 6);
  f.position = 7;
  f.press('Backspace');
  assert.deepEqual(f.range, [2, 7]);
});
test('Selecting from a matrix cell keeps the brackets; approaching from outside includes them', () => {
  const matrix = [
    '',
    'a',
    '+',
    [1, ''],
    [1, '1'],
    [1, ''],
    [1, '2'],
    [1, ''],
    [1, '3'],
    [1, ''],
    [1, '4'],
    '\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}',
  ];
  const f = navigationField(matrix, 9);
  f.press('Backspace');
  assert.deepEqual(f.range, [3, 10]);
  f.press('Delete');
  assert.deepEqual(f.replacement, { range: [2, 11], text: '\\left[\\placeholder{}\\right]' });
  const outside = navigationField(matrix, 11);
  outside.press('Backspace');
  assert.deepEqual(outside.range, [2, 11]);
  const inner = navigationField(matrix, 10);
  inner.press('ArrowUp', true);
  assert.deepEqual(inner.range, [3, 10]);
  inner.press('9');
  assert.deepEqual(inner.replacement, { range: [2, 11], text: '\\left[9\\right]' });
});
test('Backspace at a line break remains a native line join', () => {
  const f = navigationField(
    ['', [1, ''], [1, '1'], [1, ''], [1, '2'], '\\begin{gathered}1\\\\2\\end{gathered}'],
    3,
  );
  assert.equal(f.press('Backspace'), false);
});

test('Base and exponent stay together at their inner boundary in a numerator', () => {
  const atoms = [
    '',
    [1, ''],
    [1, 'x'],
    [2, ''],
    [2, '2'],
    [1, '^{2}'],
    [1, ''],
    [1, '3'],
    '\\frac{x^2}{3}',
  ];
  for (const key of ['Delete', 'Backspace']) {
    const f = navigationField(atoms, 2);
    f.press(key);
    assert.deepEqual(f.range, [1, 5]);
  }
  const f = navigationField(atoms, 4);
  assert.equal(f.press('ArrowDown'), true);
  assert.equal(f.position, 2);
  f.position = 1;
  f.press('Delete');
  assert.deepEqual(f.range, [1, 5]);
});
test('Clicking repeated multi-digit numbers respects argument position and digit boundaries', () => {
  const bounds = (left, top, width = 10) => ({
    left,
    right: left + width,
    top,
    bottom: top + 10,
    width,
    height: 10,
  });
  const printed = {
    isConnected: true,
    querySelectorAll: () =>
      [0, 20].map((y) => ({ textContent: '133', getBoundingClientRect: () => bounds(0, y, 30) })),
  };
  const field = {
    lastOffset: 8,
    getElementInfo: (i) => ({
      latex: ['', '1', '3', '3'][(i - 1) % 4],
      depth: 1,
      bounds: bounds((((i - 1) % 4) - 1) * 10, i <= 4 ? 0 : 20),
    }),
  };
  assert.equal(printedOffset(field, printed, 11, 24), 6);
  assert.equal(printedOffset(field, printed, 17, 4), 3);
  assert.equal(printedOffset(field, printed, 29, 24), 8);
});

test('Mouse drags across fraction arguments promote the selection without reversing it', () => {
  for (const direction of ['backward', 'forward']) {
    const field = navigationField(fraction, 4);
    field.selection = { ranges: [[4, 7]], direction };
    normalizeEquationDrag(field);
    assert.deepEqual(field.selection, { ranges: [[2, 9]], direction });
    field.selection = { ranges: [[3, 4]], direction };
    normalizeEquationDrag(field);
    assert.deepEqual(field.range, [3, 4]);
    field.selection = { ranges: [[1, 7]], direction };
    normalizeEquationDrag(field);
    assert.deepEqual(field.range, [1, 9]);
  }
});

test('Home and End operate in a single denominator; word movement respects signs', () => {
  const f = navigationField(fraction, 7);
  assert.ok(equationJump(f, true, false, false));
  assert.equal(f.position, 6);
  assert.ok(equationJump(f, false, true, false));
  assert.deepEqual(f.range, [6, 8]);
  const t = navigationField(['', 'x', '+', '1', '2', '+', 'y'], 6);
  for (const pos of [5, 4, 2, 1, 0]) {
    equationJump(t, true, false, true);
    assert.equal(t.position, pos);
  }
  assert.equal(equationJump(t, false, false, false), false);
});

test('Large operator limits move vertically and their selection includes the following base and script', () => {
  for (const op of ['\\sum', '\\int', '\\prod', '\\oint']) {
    const f = navigationField(
      [
        '',
        'a',
        '+',
        [1, ''],
        [1, '0'],
        [1, ''],
        [1, 'n'],
        op + '_{0}^{n}',
        'x',
        [1, ''],
        [1, '2'],
        '^2',
        '+',
        'b',
      ],
      4,
    );
    assert.ok(f.press('ArrowUp'));
    assert.equal(f.position, 6);
    assert.ok(f.press('ArrowDown'));
    assert.equal(f.position, 4);
    f.position = 7;
    f.press('Backspace');
    assert.deepEqual(f.range, [2, 11]);
    f.position = 6;
    f.press('ArrowDown', true);
    assert.deepEqual(f.range, [2, 11]);
  }
});

test('Crossing matrix cells selects contents, then Shift+Down includes delimiters', () => {
  const f = navigationField(
    [
      '',
      [1, ''],
      [1, '1'],
      [1, ''],
      [1, '2'],
      [1, ''],
      [1, '3'],
      [1, ''],
      [1, '4'],
      '\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}',
    ],
    6,
  );
  f.press('ArrowUp', true);
  assert.deepEqual(f.range, [1, 8]);
  f.press('ArrowDown', true);
  assert.deepEqual(f.range, [0, 9]);
});

test('Document edges move or erase exactly one whole visible character', () => {
  for (const glyph of ['汉', 'e\u0301', '👩‍🔬', '🇨🇦']) {
    const t = 'x' + glyph + 'y';
    assert.equal(adjacentText(t, 1, false), 1 + glyph.length);
    assert.equal(adjacentText(t, t.length - 1, true), 1);
    assert.equal(adjacentText(t, 0, true), 0);
    assert.equal(adjacentText(t, t.length, false), t.length);
  }
});

test('Arrows enter grouped bases and cross to their exponent without an extra wrapper stop', () => {
  const f = navigationField(
    [
      '',
      '+',
      [1, ''],
      [2, ''],
      [2, 'x'],
      [1, '{x}'],
      [2, ''],
      [2, '2'],
      [1, '^2'],
      '\\sqrt{{x}^2}',
    ],
    2,
  );
  for (const n of [3, 4, 6]) {
    assert.ok(f.press('ArrowRight'));
    assert.equal(f.position, n);
  }
  for (const n of [4, 3, 2]) {
    assert.ok(f.press('ArrowLeft'));
    assert.equal(f.position, n);
  }
  f.position = 3;
  f.press('Backspace');
  assert.deepEqual(f.range, [2, 8]);
});

test('Vertical movement from a nested fraction stays on the same side of the outer numerator', () => {
  const atoms = [
    '',
    'a',
    '+',
    [1, ''],
    [1, '1'],
    [1, ''],
    [2, ''],
    [2, '2'],
    [2, ''],
    [2, '3'],
    [1, '\\frac{2}{3}'],
    [1, '+'],
    [1, '4'],
    '\\frac{1}{\\frac{2}{3}+4}',
  ];
  for (const i of [6, 7]) {
    const f = navigationField(atoms, i);
    assert.ok(f.press('ArrowUp'));
    assert.equal(f.position, i - 3);
    f.position = i;
    f.press(i === 6 ? 'Backspace' : 'Delete');
    assert.deepEqual(f.range, [5, 10]);
  }
});

test('Upper limit moves directly to a grouped operand, and integral limits follow horizontal position', () => {
  const f = navigationField(
    [
      '',
      '+',
      [1, ''],
      [1, '0'],
      [1, ''],
      [1, '1'],
      '\\int\\nolimits_0^1',
      [1, ''],
      [1, 'x'],
      '{x}',
    ],
    5,
  );
  assert.ok(f.press('ArrowRight'));
  assert.equal(f.position, 7);
  assert.ok(f.press('ArrowLeft'));
  assert.equal(f.position, 5);
  const info = f.getElementInfo;
  f.getElementInfo = (i) => ({
    ...info(i),
    bounds: i === 3 ? { left: 10, right: 16 } : { left: 15, right: 21 },
  });
  f.position = 3;
  f.press('ArrowUp');
  assert.equal(f.position, 4);
  f.press('ArrowDown');
  assert.equal(f.position, 3);
});

test('Moving down to a matrix cell containing a radical enters its argument', () => {
  const f = navigationField(
    [
      '',
      [1, ''],
      [1, 'a'],
      [1, ''],
      [2, ''],
      [2, 'd'],
      [1, '\\sqrt{d}'],
      '\\begin{matrix}a\\\\\\sqrt{d}\\end{matrix}',
    ],
    2,
  );
  f.selectionIsCollapsed = true;
  f.executeCommand = (key) => {
    assert.equal(key, 'moveDown');
    f.position = 6;
  };
  assert.ok(f.press('ArrowDown'));
  assert.equal(f.position, 5);
});

test('Soft-wrapped math maps clicks and vertical selection to original digit offsets', () => {
  const rows = [0, 1, 2].map((row) => ({
    querySelector: () => ({
      children: [
        {
          localName: 'mn',
          textContent: '1234',
          getBoundingClientRect: () => ({ left: 10, width: 40, height: 12, top: row * 20 }),
        },
      ],
    }),
  }));
  const ink = {
    isConnected: true,
    hasAttribute: (name) => name === 'data-cell-wrapped',
    querySelectorAll: () => rows,
  };
  const field = {
    parentElement: { querySelector: () => ink },
    lastOffset: 12,
    getElementInfo: () => ({ depth: 0 }),
    position: 2,
    selection: { ranges: [[2, 2]] },
  };
  // The end of row one and the start of row two share offset four.
  field.position = printedOffset(field, ink, 50, 6);
  assert.equal(field.position, 4);
  assert.equal(moveWrappedLine(field, false), true);
  assert.equal(field.position, 8);
  assert.equal(moveWrappedLine(field, true), true);
  assert.equal(field.position, 4);
  assert.equal(moveWrappedLine(field, true), false);
  field.position = printedOffset(field, ink, 10, 26);
  assert.equal(field.position, 4);
  assert.equal(moveWrappedLine(field, true), true);
  assert.equal(field.position, 0);
  field.position = 2;
  assert.equal(printedOffset(field, ink, 30, 46), 10);
  assert.equal(moveWrappedLine(field, true), false);
  assert.equal(moveWrappedLine(field, false), true);
  assert.equal(field.position, 6);
  field.selection = { ranges: [[6, 6]] };
  assert.equal(moveWrappedLine(field, true, true), true);
  assert.deepEqual(field.selection.ranges, [[2, 6]]);
  assert.equal(field.selection.direction, 'backward');
});

test('text caret follows the insertion size independently of line spacing and zoom', () => {
  assert.deepEqual(textCaretMetrics(16, undefined, 40, 6), { height: 20, dy: 6 });
  assert.deepEqual(textCaretMetrics(32, undefined, 40, 0), { height: 40, dy: 0 });
  assert.equal(textCaretMetrics(16, undefined, 60, 0).height, 20);
  for (const em of [12, 16, 24, 32]) {
    const line = em * 1.25;
    const sup = textCaretMetrics(em, 'superscript', line, 0);
    const sub = textCaretMetrics(em, 'subscript', line, 0);
    assert.equal(sup.height, em * 0.65);
    assert.equal(sub.height, sup.height);
    assert.ok(sup.dy < 0 && sub.dy > 0);
    assert.ok(sub.dy + sub.height / 2 <= line / 2);
    assert.ok(sup.dy - sup.height / 2 >= -line / 2);
  }
});
