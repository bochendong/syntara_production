import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = fileURLToPath(new URL('../../', import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { '@': root } });
const { normalizeMathMarkdown: normalize } = await jiti.import(
  '@/lib/server/notebook-problems/import.core.text.ts',
);

function check(raw, expected = raw) {
  const once = normalize(raw);
  assert.equal(once, expected, raw);
  assert.equal(normalize(once), once, 'Repeat import of ' + raw);
}

test('short choice labels and mixed prose keep existing inline math boundaries', () => {
  for (const label of [
    '$x=y$.',
    '$x=y$',
    '$x=y$。',
    '($x=y$)',
    '$a=1$ or $b=2$.',
    'If $x=y$, $a=b$.',
    'If $x=y$ then $a=b$.',
    '“$x=y$”',
    '$g$’s value',
  ]) {
    check(label);
  }
});

test('explicit LaTeX delimiters and bare equations normalize exactly once', () => {
  check('\\(a = b\\).', '$a = b$.');
  check('\\[a=b\\]', '$a=b$');
  check('$$x=y$$', '$x=y$');
  check('$$\nx=y\n$$', '$x=y$');
  check('x=y\n$a=1$.', '$x=y$\n$a=1$.');
  check('$a=1$.\nx=y', '$a=1$.\n$x=y$');
  check('x=y\na=b', '$x=y$\n$a=b$');
  check('x=y', '$x=y$');
  check('x ≤ y', '$x ≤ y$');
  check('No equality here.');
});

test('formula-like dollar text in code survives import verbatim', () => {
  check('`$x=y$`');
  check('~~~text\n$x=y$.\n~~~');
});

test('PDF heuristics do not rewrite an already typeset linear expression or cases', () => {
  check('$y(t)=10t+1$');
  check('\\(y(t)=10t+1\\)', '$y(t)=10t+1$');
  check('$$\\begin{cases}a&x>0\\\\b&x<0\\end{cases}$$');
  check('x2 = 4', '$x^2 = 4$');
});
