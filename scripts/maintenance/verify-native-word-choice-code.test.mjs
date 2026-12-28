import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { createJiti } from 'jiti';

registerHooks({
  load(url, context, nextLoad) {
    return /\.(css|webp)$/.test(url)
      ? { format: 'module', source: 'export default ""', shortCircuit: true }
      : nextLoad(url, context);
  },
});
const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { renderProblemRichTextHtml: render } = await load.import(
  '../../apps/native/src/components/problem-bank/problem-rich-text.tsx',
);
const { examplePaper, wordExampleLines } = await load.import(
  '../../apps/native/src/components/word-code-example.ts',
);
const choice = (label, stem = '') => render(label, stem, undefined, true);

test('quoted regex options use literal code and keep backslashes, prose stays plain', () => {
  const prompt = 'Which of the following regular expressions would match?';
  const pattern = "'sparkle\\d*'";
  const html = choice(pattern, prompt);
  assert.match(html, /word-choice-code/);
  assert.equal(
    new DOMParser().parseFromString(html, 'text/html').documentElement.textContent,
    pattern,
  );
  assert.doesNotMatch(choice('None of the above', prompt), /word-choice-code/);
  assert.doesNotMatch(choice(pattern, 'Which word?'), /word-choice-code/);
});

test('only a spare trailing choice is omitted, with stable keys and historical selections', async () => {
  const { displayedOptions } = await load.import(
    '../../apps/native/src/components/problem-bank/problem-presentation.tsx',
  );
  const options = [
    { id: 'A', label: 'One' },
    { id: 'B', label: 'Two' },
    { id: 'C', label: 'No answer text provided.' },
  ];
  const problem = { publicContent: { options }, grading: { correctOptionIds: ['B'] } };
  assert.deepEqual(displayedOptions(problem), options.slice(0, 2));
  assert.deepEqual(displayedOptions(problem, ['C']), options);
  assert.deepEqual(displayedOptions({ ...problem, grading: { correctOptionIds: ['C'] } }), options);
  assert.equal(displayedOptions({ publicContent: { options: options.slice(1) } }).length, 2);
  assert.deepEqual(
    displayedOptions({ publicContent: { options: [...options].reverse() } }),
    [...options].reverse(),
  );
  assert.equal(options.length, 3);
});

test('dragging across words in a choice leaves the answer unchanged and keyboard activation works', async () => {
  const { ProblemChoices } = await load.import(
    '../../apps/native/src/components/problem-bank/problem-presentation.tsx',
  );
  const selected = [];
  const choices = ProblemChoices({
    problem: { publicContent: { options: [{ id: 'A', label: 'one two three' }] } },
    word: true,
    onSelect: (id) => selected.push(id),
  });
  const click = choices.props.children[0].props.onClick;
  const text = {};
  const selection = { anchorNode: text, isCollapsed: false };
  const currentTarget = {
    ownerDocument: { getSelection: () => selection },
    contains: (node) => node === text,
  };
  click({ currentTarget, detail: 1 });
  assert.deepEqual(selected, []);
  click({ currentTarget, detail: 0 });
  selection.isCollapsed = true;
  click({ currentTarget, detail: 1 });
  selection.isCollapsed = false;
  selection.anchorNode = {};
  click({ currentTarget, detail: 1 });
  assert.deepEqual(selected, ['A', 'A', 'A']);
});

test('Word choice labels reuse locked code runs, preserving blank lines and indentation', () => {
  const lines = ['def f():', '    """first', '', '    return 1"""', '    return 42  # done'];
  const html = choice(['```python', ...lines, '```'].join('\n'));
  assert.match(html, /word-choice-code is-block/);
  assert.ok(html.includes(examplePaper.font));
  assert.ok(html.includes(examplePaper.fill));
  const code = new DOMParser().parseFromString(html, 'application/xml').documentElement;
  assert.equal(code.textContent, lines.join('\n'));
  const runs = wordExampleLines(lines, 'python').flat();
  assert.deepEqual(
    Array.from(html.matchAll(/color:#([A-F0-9]{6})/g), ([, color]) => color),
    runs.map((run) => run.color),
  );
  assert.match(html, /font-style:italic/);
});

test('mixed options retain the explanation, math, outputs and literal untrusted text', () => {
  const html = choice(
    [
      'Compare `x` with $x^2$.',
      '',
      '~~~text',
      '<script>print(42)</script>',
      '~~~',
      '',
      'Done.',
    ].join('\n'),
  );
  assert.match(html, /word-choice-code is-inline/);
  assert.match(html, /data-syntara-math/);
  assert.match(html, /word-choice-code is-line/);
  assert.match(html, /&lt;script&gt;print\(42\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /Done\./);
});

test('short Word choices stay compact and ordinary previews keep their existing renderer', () => {
  const short = '~~~python\nprint(1)\n~~~';
  assert.match(choice(short), /word-choice-code is-line/);
  assert.match(choice('s = "cat"; s[0] = "b"'), /word-choice-code is-line/);
  assert.match(choice('`len(xs)`', 'Python'), /word-choice-code is-line/);
  assert.doesNotMatch(choice('42', 'Six times seven?'), /<code/);
  assert.doesNotMatch(choice('None of the above', 'Python'), /<code/);
  assert.match(render(short, 'Python'), /problem-rich-code-block/);
  assert.equal(render('`len(xs)`', 'Python'), render('`len(xs)`'));
  assert.doesNotMatch(render(short), /word-choice-code/);
});
