import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
import katex from 'katex';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { mat102Notation } = load('../../apps/native/src/components/handout/mat102-notation.ts');
const { symbolEdits, replaceSymbols } = load(
  '../../apps/native/src/components/handout/handout-symbols.ts',
);
const { styledPromptRuns } = load(
  '../../apps/native/src/components/chat-rich/word-prompt-blocks.ts',
);
const { logicPrompts } = load('../../apps/native/src/data/handout-prompts-logic.ts');

function formulas(text) {
  const result = [];
  for (const run of styledPromptRuns(text)) {
    if (run.type === 'math') {
      katex.renderToString(run.value, { strict: 'ignore', throwOnError: true });
      result.push(run.value);
    } else assert.doesNotMatch(run.value, /[$\\]/);
  }
  return result;
}

test('MAT102 definitions and proof rows use the actual Word anchors and keep distractors false', () => {
  const sets = symbolEdits['MAT102-01'];
  const union = 'Union: 𝐴 ∪ 𝐵 = {𝑥: 𝑥 ∈ 𝐴 𝑜r 𝑥 ∈ 𝐵}';
  assert.deepEqual(formulas(replaceSymbols(union, sets['3D82C813'])), [
    'A\\cup B=\\{x:x\\in A\\lor x\\in B\\}',
  ]);
  const edit = union.replace('𝑜r', 'and');
  assert.equal(replaceSymbols(edit, sets['3D82C813']), edit);
  const claim = 'The equality {𝑎, 𝑏, 𝑐} ∪ ∅ = {𝑎, 𝑏, 𝑐, ∅} is incorrect. Why?';
  assert.deepEqual(formulas(replaceSymbols(claim, sets['3DFC0725'])), [
    '\\{a,b,c\\}\\cup\\emptyset=\\{a,b,c,\\emptyset\\}',
  ]);
  const proof = 'n₁² + 1 = n₂² + 1 and 3 − m₁ = 3 − m₂,';
  assert.deepEqual(formulas(replaceSymbols(proof, symbolEdits['MAT102-05']['283A1A73'])), [
    'n_1^2+1=n_2^2+1',
    '3-m_1=3-m_2',
  ]);
});

test('function decisions share the same notation in the statement and the numbered response', () => {
  const original = '(b) Define f₂ : Q → Z by f₂(a/b) = a.';
  const statement = mat102Notation(original);
  assert.deepEqual(formulas(statement), [
    'f_2\\colon\\mathbb{Q}\\to\\mathbb{Z}',
    'f_2(\\frac{a}{b})=a',
  ]);
  const template = '  {{2}} ' + original + '\r\n{{3}} Edited';
  assert.equal(mat102Notation(template), '  {{2}} ' + statement + '\r\n{{3}} Edited');
  assert.equal(mat102Notation(statement), statement);
  const edited = original.replace('= a.', '= b.');
  assert.equal(mat102Notation(edited), edited);
  assert.equal(mat102Notation('Yes\nNo\nC'), 'Yes\nNo\nC');
});

test('set solutions, induction hypotheses and all four transcribed postage choices are typeset', () => {
  assert.deepEqual(formulas(mat102Notation('正确等式为 {a,b,c} ∪ ∅ = {a,b,c}。')), [
    '\\{a,b,c\\}\\cup\\emptyset=\\{a,b,c\\}',
  ]);
  assert.deepEqual(
    formulas(
      mat102Notation(
        '以 P(2k) 为假设，证明 P(2k+2)。若 10²ᵏ − 1 = 11m，则 10²ᵏ⁺² − 1 = 100(10²ᵏ − 1) + 99 = 11(100m + 9)。',
      ),
    ),
    ['P(2k)', 'P(2k+2)', '10^{2k}-1=11m', '10^{2k+2}-1=100(10^{2k}-1)+99=11(100m+9)'],
  );
  assert.deepEqual(logicPrompts['334D66B6'].options.map(formulas), [
    ['n', 'n-1'],
    ['n+1', 'n+1'],
    ['n-1', 'n'],
    ['n=4', 'n'],
  ]);
  assert.ok(formulas(logicPrompts['1E369D3D'].text).includes('n'));
});
