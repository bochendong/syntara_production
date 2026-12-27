import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const { wordPromptBlocks } = createJiti(import.meta.url)(
  '../../apps/native/src/components/chat-rich/word-prompt-blocks.ts',
);

const python = (lines) => ({ kind: 'code', language: 'python', lines });
const prose = (value) => ({ kind: 'prose', value });

test('Python sessions retain indentation, comments, literal output and following directions', () => {
  const lines = [
    '    >>> r = Riding("North")',
    '    >>> r.add_voters([5, 3, 9]) # register',
    '    >>> r.can_vote(3)',
    '    True',
    '    >>> r.can_vote(2)',
    '    False',
  ];
  assert.deepEqual(wordPromptBlocks([...lines, 'Complete the class.'].join('\n')), [
    python(lines),
    prose('Complete the class.'),
  ]);
});

test('a session repeated verbatim in a fence appears once, but distinct sessions stay distinct', () => {
  const session = ['>>> a = [1, 2]', '>>> len(a)', '>>> s + "12"', '>>> a[0] = 1'];
  const render = (lines) =>
    wordPromptBlocks([...session, '', '```python', ...lines, '```'].join('\n'));
  assert.deepEqual(render(session), [python(session)]);
  const changed = [...session, '>>> len(a)'];
  assert.deepEqual(render(changed), [python(session), python(changed)]);
});

test('plain attribute assignments and numbered method calls keep the original sequence', () => {
  for (const lines of [
    ['root = 3', 'root.left = 2', 'root.left.left = 1', 'root.right = 5'],
    [
      "1. ba = BankAccount('id1', 'pw', -10.0)",
      "2. ba.deposit('pw', 50.0)",
      "3. ba.withdraw('pw', 30.0)",
    ],
    ['A. for item in items:', 'B. total += item'],
  ]) {
    assert.deepEqual(wordPromptBlocks(['Trace:', ...lines, 'What is the output?'].join('\n')), [
      prose('Trace:'),
      python(lines),
      prose('What is the output?'),
    ]);
  }
});

test('only standalone Racket forms become code, even when there is more than one on a line', () => {
  for (const line of [
    '(drop-until-odd (cons 2 (cons 5 empty)))',
    '(length lst)',
    '(@htdf total-hours-sr) (@signature Challenge -> Natural) ;; total hours',
    '(check-expect (total C1) 0) (check-expect (total C2) 24)',
  ]) {
    const explanation = '(length lst) should produce 3.';
    assert.deepEqual(wordPromptBlocks(['BSL example', line, explanation].join('\n')), [
      prose('BSL example'),
      { kind: 'code', language: 'racket', lines: [line] },
      prose(explanation),
    ]);
  }
});

test('ordinary text, warnings, malformed examples and math stay in prose', () => {
  for (const text of [
    '>>> PLEASE READ THESE DIRECTIONS. <<<\n>>> RUN YOUR FILE. <<<',
    '>>> Important.\n>>> Check your work.',
    'Use three `>>>` lines.',
    'x = 1\ny = 2\n$y = x + 1$',
    '1. a = Account()\n2. b.deposit(3)',
    '1. a = Account()\n3. a.deposit(3)',
    '(length x)\n(width y)',
    'Racket\n(cons 1 (cons 2 empty)',
    'Racket\n(length lst) should produce (length xs)',
  ])
    assert.deepEqual(wordPromptBlocks(text), [prose(text)]);
});
