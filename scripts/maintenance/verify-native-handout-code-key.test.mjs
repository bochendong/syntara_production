import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const { handoutCodeKey } = createJiti(import.meta.url)(
  '../../apps/native/src/data/handout-code-key.ts',
);

test('a partial test key completes the original setup without repeating a given call or including prose', () => {
  const starter = [
    'def test_change():',
    '    """Check mutation."""',
    '    data = [1]',
    '    alias = ...',
    '    modify(data)',
    '    assert alias == ...',
  ].join('\n');
  const { code, explanation } = handoutCodeKey(
    starter,
    'Answer\n    alias = data\n    modify(data)\n    assert alias == [2]\nalias 指向原列表。',
  );
  assert.equal(code, starter.replace('...', 'data').replace('...', '[2]'));
  assert.equal(explanation, 'alias 指向原列表。');
});

test('matching assertion prefixes preserve indentation and the existing import', () => {
  const starter =
    'import pytest\n\ndef test_average():\n    value = average()\n    expected = ...\n    assert ...';
  const result = handoutCodeKey(
    starter,
    'Answer\n    expected = 0.2\nassert value == pytest.approx(expected)',
  );
  assert.equal(
    result.code,
    starter.replace('...', '0.2').replace('...', 'value == pytest.approx(expected)'),
  );
  const assertions =
    'def test_copy():\n    copy = items.copy()\n    assert copy == ...\n    assert copy is not ...';
  assert.equal(
    handoutCodeKey(assertions, 'Answer\n    assert copy == items\n    assert copy is not items')
      .code,
    assertions.replaceAll('...', 'items'),
  );
  assert.equal(handoutCodeKey(assertions, 'Answer\n    return 5').code, '    return 5');
});

test('named test bodies use their own functions, even out of order', () => {
  const starter = 'def first():\n    ...\n\ndef second():\n    ...';
  const source =
    'Answer 1\n    # Body of second\n    assert y\n\n    # Body of first\n    for item in items:\n        assert item\n分别测试。';
  assert.deepEqual(handoutCodeKey(starter, source), {
    code: starter
      .replace('...', 'for item in items:\n        assert item')
      .replace('...', 'assert y'),
    explanation: '分别测试。',
  });
});

test('a raw expression fills its assignment while the example stays in the explanation', () => {
  const starter = 'import re\n\nrule = r""';
  const answer = 'rule = r"^a\\d+$"';
  const result = handoutCodeKey(
    starter,
    ['Answer', 'import re', '', 's = "a1"', answer, 'if re.match(rule, s):', '    print(s)'].join(
      '\n',
    ),
  );
  assert.equal(result.code, 'import re\n\n' + answer);
  assert.equal(result.explanation, '~~~python\ns = "a1"\nif re.match(rule, s):\n    print(s)\n~~~');
});

test('complete keys preserve indentation, imports and alternatives', () => {
  const code = 'def f():\n    if foo:\n        return 2\n    return 1';
  const starter = 'def f():\n    ...';
  assert.deepEqual(handoutCodeKey(starter, code), { code });
  assert.deepEqual(handoutCodeKey(starter, 'Answer\n' + code), { code });
  const other = 'def f():\n    return 2 if foo else 1';
  assert.deepEqual(handoutCodeKey(starter, 'Answer 1\n' + code + '\nAnswer 2\n' + other), {
    code,
    explanation: '~~~python\n' + other + '\n~~~',
  });
});
