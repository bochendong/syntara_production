import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
const { assembleCodeFromSlots, restoreSlotDraft, extractSlotValues } = createJiti(import.meta.url)(
  '../../lib/problem-bank/code-slots.ts',
);
function exercise(template, kind = 'expr') {
  const slots = ['a', 'b'].map((id) => ({ id, kind }));
  return { template, slots, initialValues: {}, derived: false };
}
const assemble = (t, v) => assembleCodeFromSlots(t.template, t.slots, v);

test('switching questions preserves a partial answer when the final slot is empty', () => {
  const t = exercise('def test():\n    {{a}}\n    check()\n    assert {{b}}');
  const values = { a: 'before = original', b: '' };
  const code = assemble(t, values);
  assert.deepEqual(restoreSlotDraft(t, code), values);
  assert.equal(extractSlotValues(t.template, t.slots, code), null);
  assert.deepEqual(restoreSlotDraft(t, code.replace('check()', 'other()'), values), {});
});
test('reopening inline slots skips quoted and nested delimiters', () => {
  for (const [s, a, b] of [
    ['range({{a}}, {{b}})', 'min(1, 2)', 'max(3, 4)'],
    ['L[{{a}}] = L[{{b}}]', "len('] = L[')", '5'],
    ['def f({{a}}) -> {{b}}:', "s: str = ') -> '", 'str'],
  ]) {
    const t = exercise(s);
    const v = { a, b };
    assert.deepEqual(restoreSlotDraft(t, assemble(t, v)), v);
  }
});
test('multiline blocks use indentation or the current round’s original split', () => {
  for (const indent of ['    ', '        ']) {
    const t = exercise('if x:\n    if y:\n        {{a}}\n' + indent + '{{b}}', 'block');
    const v = { a: 'first()\nsecond()', b: 'third()\nfourth()' };
    const code = assemble(t, v);
    assert.deepEqual(restoreSlotDraft(t, code, indent.length === 8 ? v : undefined), v);
    assert.deepEqual(restoreSlotDraft(t, code.replace('if x:', 'if z:'), v), {});
  }
});
