import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  equationHit,
  structureActions,
} from '../../apps/native/src/components/word-equation-actions.ts';
import { equation } from '../../apps/native/src/components/word-insert.ts';
import { structures } from '../../apps/native/src/components/word-equations.ts';
import { printedScriptHit } from '../../apps/native/src/components/word-equation-caret.ts';

function action(source, label) {
  const item = structureActions(source)?.actions.find((a) => a.label === label);
  assert.ok(item, label);
  return item;
}

test('Nested scripts and their limit placement survive conversion to native Word math', () => {
  const sum = '\\sum\\limits_{i=0}^{k_{n}-1}';
  const [stacked, side] = action(sum, '更改限值位置').children;
  assert.equal(stacked.latex, sum);
  assert.match(equation(stacked.latex + 'x').omml, /<m:limLoc m:val="undOvr"/);
  assert.match(equation(side.latex + 'x').omml, /<m:limLoc m:val="subSup"/);
  assert.equal(action(sum, '隐藏下限').latex, '\\sum\\limits^{k_{n}-1}');
  assert.equal(action('^2_i', '删除上标').latex, '_{i}');
  assert.equal(action('_i', '删除下标').latex, '');
  assert.equal(action('^\\alpha', '添加下标').latex, '_{\\placeholder{}}^{\\alpha}');
});

test('Word argument sizes round trip through compact numeric MathLive scripts', () => {
  const larger = action('\\int_0^1', '增大参数字号').latex;
  const xml = equation(larger + 'x').omml;
  assert.equal(xml.match(/<m:argSz m:val="1"/g)?.length, 2);
  assert.equal(action('\\int_{\\large0}^{\\large1}', '减小参数字号').latex, '\\int_{0}^{1}');
  assert.match(equation('x' + action('^2', '减小参数字号').latex).omml, /<m:argSz m:val="-1"/);
  assert.doesNotMatch(equation('x^2').omml, /argSz/);
});

test('Templates preserve prescripts and native matrix cells', () => {
  const template = (label) =>
    structures
      .flatMap((g) => g.items)
      .find((i) => i[0] === label)[1]
      .replaceAll('□', 'x');
  assert.match(equation(template('左上下标')).omml, /<m:sPre>/);
  const matrix = template('两行三列');
  const rows = equation(matrix).omml.match(/<m:mr>.*?<\/m:mr>/g);
  assert.deepEqual(
    rows.map((row) => row.match(/<m:e>/g).length),
    [3, 3],
  );
  assert.equal(action(matrix, '在下方插入行').command, 'addRowAfter');
  assert.equal(action(matrix, '删除列').command, 'removeColumn');
  assert.ok(!structureActions(template('分段函数')).actions.some((a) => a.label.includes('列')));
});

test('Nested radicals and fractions are replaced without flattening arguments', () => {
  const source = '\\frac{\\sqrt[3]{a+b}}{x^{2}}';
  assert.equal(action(source, '交换分子分母').latex, '\\frac{x^{2}}{\\sqrt[3]{a+b}}');
  assert.equal(action('\\sqrt[3]{a+b}', '平方根').latex, '\\sqrt{a+b}');
  assert.equal(structureActions(source + '+1'), undefined);
  assert.equal(structureActions('\\frac{a}{'), undefined);
});

test('Pointer hit testing picks the inner atom without including adjacent terms', () => {
  const bounds = (left, right) => ({ left, right, width: right - left, top: 0, bottom: 14 });
  const atoms = [
    {},
    { latex: '=', depth: 0 },
    { depth: 1 },
    { depth: 2 },
    { latex: 'x', depth: 2, bounds: bounds(8, 13) },
    { latex: '\\sqrt{x}', depth: 1, bounds: bounds(4, 14) },
    { depth: 1 },
    { latex: 'y', depth: 1, bounds: bounds(15, 20) },
    { latex: '\\frac{\\sqrt{x}}{y}', depth: 0, bounds: bounds(0, 21) },
    { latex: '+', depth: 0 },
  ];
  const field = {
    lastOffset: atoms.length - 1,
    getElementInfo: (i) => atoms[i],
    getOffsetFromPoint: () => 4,
  };
  const root = equationHit(field, 10, 4);
  assert.deepEqual([root.kind, root.start, root.end], ['根式', 2, 5]);
  const frac = equationHit(field, 19, 9);
  assert.deepEqual([frac.kind, frac.start, frac.end], ['分式', 1, 8]);
  assert.equal(equationHit(field, 30, 40), undefined);
});

test('Right-click highlights the printed script even if the hidden input is narrower', () => {
  for (const [symbol, latex] of [
    ['2', '^2'],
    ['i', '_i'],
  ]) {
    const bounds = { left: 42, top: 8, width: 6, height: 8, right: 48, bottom: 16 };
    const token = { textContent: symbol, getBoundingClientRect: () => bounds };
    const math = { isConnected: true, querySelectorAll: () => [token] };
    const atoms = [
      { depth: 0 },
      { latex: 'n', depth: 0 },
      { depth: 1 },
      { latex: symbol, depth: 1, bounds: { ...bounds, left: 30, right: 36 } },
      { latex, depth: 0 },
    ];
    const field = {
      lastOffset: atoms.length - 1,
      getElementInfo: (i) => atoms[i],
      getOffsetFromPoint: () => 4,
    };
    for (const x of [43, 47]) {
      const script = printedScriptHit(field, math, x, 12);
      const hit = equationHit(field, x, 12, script);
      assert.deepEqual([hit.start, hit.end, hit.latex, hit.bounds], [1, 4, latex, bounds]);
    }
    assert.equal(printedScriptHit(field, math, 49, 12), undefined);
  }
});
