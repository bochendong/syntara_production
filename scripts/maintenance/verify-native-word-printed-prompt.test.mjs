import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { printedPart, printedPromptBlocks } = load(
  '../../apps/native/src/components/chat-rich/word-printed-prompt.ts',
);
const { styledPromptRuns, wordPromptBlocks } = load(
  '../../apps/native/src/components/chat-rich/word-prompt-blocks.ts',
);
const written = { answerBox: true, pageHeader: true };

test('a replacement figure with the dimensions of an old scan keeps the whole image', async () => {
  const { printedImageBounds } = load(
    '../../apps/native/src/components/chat-rich/word-figure-bounds.ts',
  );
  const full = { x: 0, y: 0, width: 213, height: 277 };
  assert.deepEqual(await printedImageBounds('data:image/png;base64,YWJj', 213, 277), full);
  assert.deepEqual(await printedImageBounds('data:image/png;base64,?', 213, 277), full);
});

test('quoted sentences on paper lose only the Markdown marker', () => {
  const source =
    'Translate.\n\n> All roses are red.\n\n> “Already quoted.”\n\n$x > 0$\n\n~~~text\n> Hello here.\n~~~';
  const blocks = printedPromptBlocks(source, written);
  assert.match(blocks[0].value, /“All roses are red\.”/);
  assert.ok(blocks[0].value.includes('“Already quoted.”'));
  assert.ok(blocks[0].value.includes('$x > 0$'));
  assert.deepEqual(blocks[1].lines, ['> Hello here.']);
});

test('the introduction and identical figures print once, and remain on continuation sheets', () => {
  const question = 'Consider: “For each $x$, $P(x)$ holds.”';
  const image = { id: '1', role: 'question', src: 'data:a', alt: 'Diagram', caption: 'Figure 1' };
  const variants = [
    { ...image, alt: 'Other diagram' },
    { ...image, caption: 'Figure 2' },
    { ...image, src: 'data:b' },
    { ...image, role: 'option' },
  ];
  const part = {
    label: 'a',
    prompt: question + '\n\nNegate this statement.',
    images: [{ ...image }, ...variants],
  };
  const prompt = { question, part, images: [image] };
  assert.deepEqual(printedPart(prompt), {
    ...part,
    prompt: 'Negate this statement.',
    images: variants,
  });
  assert.equal(printedPart({ ...prompt, continuation: true }), part);
  assert.equal(part.images.length, variants.length + 1);
  assert.equal(part.prompt, question + '\n\nNegate this statement.');
});

test('a partial condition, a program, a number or a standalone stem is not a duplicate', () => {
  for (const [question, full] of [
    ['Let $x$', 'Let $x$ denote the sum.'],
    ['First.', 'First.'],
    ['Set $x$ to 3.', 'Set $x$ to 3.5.'],
    ['Read the example.', 'Read the examples.'],
    ['```python\nx = 2\n```\nRun.', '```python\nx = 2\n```\nRun. Explain.'],
  ]) {
    const part = { label: 'a', prompt: full };
    assert.equal(printedPart({ question, part }).prompt, full);
  }
});

test('a literal escaped paragraph before a hint becomes a bold heading only in prose', () => {
  const source = 'Find $n$.\\n\\n**Hint:** Use induction.';
  const [block] = printedPromptBlocks(source, written);
  assert.equal(block.value, 'Find $n$.\n\n**Hint:** Use induction.');
  assert.ok(
    [...styledPromptRuns(block.value)].some((run) => run.value === 'Hint:' && run.style === '**'),
  );
  for (const literal of [
    '`x.\\n\\n**Hint:**`',
    '$\\text{x.\\n\\n**Hint:**}$',
    '```python\nprint("x.\\n\\n**Hint:**")\n```',
    'Find $n$.\\n\\nNext.',
  ])
    assert.deepEqual(printedPromptBlocks(literal, written), wordPromptBlocks(literal));
});

test('multiple printed Python slots preserve indentation, comments and quoted literals', () => {
  const fixed = [
    '    """Starter',
    '    {{keep_me}}',
    '    """',
    '    print(f" {{user_name}} ")',
    '    # {{keep_this}}',
  ];
  const prompt = [
    'Fill in the blanks.',
    '```python',
    'def f():',
    ...fixed,
    '    if {{test_condition}}:',
    '        return call({{input_expression}})  # FILL THIS IN',
    '    else{{else_suffix}}:',
    '        {{body}}',
    '```',
  ].join('\n');
  assert.deepEqual(printedPromptBlocks(prompt, written)[1].lines, [
    'def f():',
    ...fixed,
    '    if ______:',
    '        return call(______)  # FILL THIS IN',
    '    else ______:',
    '        ______',
  ]);
  for (const context of [{}, { ...written, table: {} }, { ...written, reserveResponse: true }])
    assert.deepEqual(printedPromptBlocks(prompt, context), wordPromptBlocks(prompt));
  for (const literal of [
    prompt.replace('python', 'javascript'),
    prompt.replace('Fill in the blanks.', 'Explain the output.'),
    prompt.replace('Fill in the blanks.', 'Count the boxes.'),
    'Fill in the blanks.\n```python\nx = {{a}}\ny = {{b}}\n```',
    'Fill in the blanks.\n```python\nx = {{name}}\n```',
    'Fill in the blanks. $a^{{b}} + x^{{y}}$ and `{{x}}`.',
  ])
    assert.deepEqual(printedPromptBlocks(literal, written), wordPromptBlocks(literal));
});

test('only complete placeholder cells in written trace tables turn into printed lines', () => {
  const source = [
    'Give the values after iteration 1.',
    '| Step | `x` | `iterations` | Note |',
    '| --- | --- | --- | --- |',
    '| 1 | {{x_iteration_1}} | {{iterations_iteration_1}} | $x^{{a_1}}$ |',
    '| 2 | {{x_iteration_2}} | 2 | `{{y_iteration_2}}` |',
  ].join('\n');
  const { rows } = printedPromptBlocks(source, written)[1];
  assert.deepEqual(rows[1], ['1', '______', '______', '$x^{{a_1}}$']);
  assert.deepEqual(rows[2], ['2', '{{x_iteration_2}}', '2', '`{{y_iteration_2}}`']);
  assert.deepEqual(
    printedPromptBlocks(source, { reserveResponse: true }),
    wordPromptBlocks(source),
  );
});
