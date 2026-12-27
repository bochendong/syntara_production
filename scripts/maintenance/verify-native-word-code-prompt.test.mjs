import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { wordCodePrompt } = load(
  '../../apps/native/src/components/problem-bank/word-exam-prompt.ts',
);
const { wordPromptBlocks, wordPromptInline } = load(
  '../../apps/native/src/components/chat-rich/word-prompt-blocks.ts',
);

test('the sheet points to embedded examples and prints each shared restriction once', () => {
  const rule = 'Preserve each line.';
  const source = wordCodePrompt(
    {
      stem: 'Complete the program.',
      starterCode: 'def f():\n    """\n    >>> f()\n    3\n    """',
      statementSections: [
        { kind: 'examples', title: 'Examples', body: 'Use the calls shown under Examples.' },
        { kind: 'constraints', title: 'Constraints', items: [rule] },
      ],
      constraints: [rule, 'Return a number.'],
    },
    undefined,
    'en-US',
  );
  assert.match(source, /examples in the starter code/);
  assert.equal(source.split(rule).length, 2);
  assert.match(source, /Return a number/);
});

test('sample calls stay with Examples and a supplied body stays read-only in the instructions', () => {
  const request = 'Complete the requested docstring examples as well as the function body.';
  const render = (given) =>
    wordCodePrompt(
      {
        stem: 'Write a docstring.',
        statementSections: [
          {
            kind: 'requirements',
            items: [...(given ? ['The body below is given.'] : []), request],
          },
          { kind: 'examples', title: 'Examples', body: 'Verified function calls appear below.' },
          { kind: 'constraints', title: 'Constraints', items: ['Use ASCII.'] },
        ],
        sampleIO: [{ input: 'f()', output: '4', explanation: 'The expected result is 4.' }],
      },
      undefined,
      'en-US',
    );
  const prompt = render(true);
  assert.match(prompt, /Examples[\s\S]*>>> f\(\)[\s\S]*result is 4\.[\s\S]*Constraints/);
  assert.equal(prompt.split('>>> f()').length, 2);
  assert.ok(!prompt.includes(request));
  assert.ok(render(false).includes(request));
});

test('printed underscores collapse into the same editable template only for matching code', () => {
  const render = (printed) =>
    wordCodePrompt(
      {
        stem: 'Complete the expression.',
        statementSections: [{ kind: 'interface', title: 'Provided code', code: printed }],
      },
      'def f(x):\n    return {{expr}}\n',
      'en-US',
    );
  assert.equal(render('def f(x):\n    return __________'), 'Complete the expression.');
  assert.match(render('def f(x):\n    return __________ + 1'), /Provided code/);
});

test('the editor owns duplicated starter code without leaving an empty section on the sheet', () => {
  const starterCode = 'def read(filename: str) -> list[str]:';
  for (const heading of [
    '函数接口',
    'Function interface',
    '给定的数据定义（HtDD）',
    'Provided data definitions (HtDD)',
  ]) {
    const stem = [
      '### ' + heading,
      '',
      '```python',
      starterCode,
      '```',
      '',
      '### Your task',
      '',
      'Read the file.',
    ].join('\n');
    const source = wordCodePrompt({ stem, starterCode, language: 'python' }, null, 'en-US');
    assert.deepEqual(wordPromptBlocks(source), [
      { kind: 'prose', value: '**Your task**\n\nRead the file.' },
    ]);
    const [title, program] = wordPromptBlocks(stem);
    assert.equal(title.value, '**' + heading + '**');
    assert.deepEqual(program.lines, [starterCode]);
  }
});

test('Word headings preserve inline identifiers, math, hierarchy and program comments', () => {
  const lines = ['### TODO', '# 右侧编辑器包含示例', 'print("### Task")'];
  const [prose, program] = wordPromptBlocks(
    ['## Animals', '### Class: `Animal`', '### Evaluate $x^2$', '```python', ...lines, '```'].join(
      '\n',
    ),
  );
  assert.equal(prose.value, '**Animals**\nClass: `Animal`\nEvaluate $x^2$');
  assert.ok(
    [...wordPromptInline(prose.value)].some(
      (part) => part.type === 'code' && part.value === 'Animal',
    ),
  );
  assert.deepEqual(program.lines, lines);
});

test('sample sessions use the course language and preserve supplied prompts and output', () => {
  for (const [language, prompt, call] of [
    ['racket', '> ', '(add1 5)'],
    ['scheme', '> ', '(+ 5 1)'],
    ['rkt', '> ', '(+ 5 1)'],
    ['python', '>>> ', '5 + 1'],
  ]) {
    for (const input of [call, prompt + call]) {
      const sampleIO = [{ input, output: '6' }];
      const source = wordCodePrompt({ stem: '### Task', language, sampleIO }, null, 'en-US');
      const [title, session] = wordPromptBlocks(source);
      assert.equal(title.value, '**Task**');
      assert.deepEqual(session, { kind: 'code', language, lines: [prompt + call, '6'] });
    }
  }
});

test('only split-pane instructions change, not program text or the meaning of right', () => {
  const code = 'print("实现右侧给定接口")';
  const stem = 'Fill in the right-hand side. Keep `右侧编辑器` unchanged.';
  const source = wordCodePrompt(
    {
      stem,
      statementSections: [
        { title: '任务', body: '实现右侧给定接口。', code },
        { title: 'Task', body: 'Implement the interface as given on the right.' },
        { title: 'Note', body: stem },
      ],
      starterCodeDescription: '右侧编辑器包含起始代码。',
    },
    null,
    'zh-CN',
  );
  assert.ok(source.includes('实现给定接口。'));
  assert.ok(source.includes('Implement the given interface.'));
  assert.ok(source.includes('作答区的编辑器包含起始代码。'));
  assert.ok(source.includes(stem));
  assert.deepEqual(wordPromptBlocks(source).find((block) => block.kind === 'code').lines, [code]);
});
