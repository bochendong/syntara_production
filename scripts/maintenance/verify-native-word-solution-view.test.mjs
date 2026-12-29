import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { extensions } = createRequire(import.meta.url);
const { wordSolutionPanels } = (() => {
  const save = { ...extensions };
  try {
    for (const ext of ['.css', '.webp']) extensions[ext] = () => {};
    return load('../../apps/native/src/components/problem-bank/WordSolution.tsx');
  } finally {
    for (const ext of ['.css', '.webp']) {
      if (save[ext]) extensions[ext] = save[ext];
      else delete extensions[ext];
    }
  }
})();
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');
const { wordSolutionMath } = load(
  '../../apps/native/src/components/problem-bank/word-solution-math.ts',
);
const { wordSolutionTable } = load(
  '../../apps/native/src/components/problem-bank/word-solution-data.ts',
);
const { buildAdditionalPreviewProblems } = load(
  '../../apps/native/src/qa/problem-preview-fixtures.ts',
);
const questions = buildAdditionalPreviewProblems({}, 'local');
const fixture = (id) => questions.find((q) => q.id === 'local-' + id);
const view = (problem, props) => {
  const { solution, explanation } = wordSolutionPanels({
    problem,
    locale: 'zh-CN',
    table: wordSolutionTable(problem, wordFieldsFor(problem.publicContent)),
    ...props,
  });
  return { answer: renderToStaticMarkup(solution), explanation: renderToStaticMarkup(explanation) };
};

test('all choices stay in order, distinguishing selection from correct answers before the explanation', () => {
  const { answer: html, explanation } = view(fixture('multiple-choice'), {
    selectedIds: ['B', 'C'],
  });
  assert.doesNotMatch(html, /<(button|input|textarea)/);
  assert.equal(html.match(/role="listitem"/g).length, 4);
  assert.match(html, /data-correct="true"><strong>A<\/strong>/);
  assert.match(html, /data-selected="true"><strong>B<\/strong>/);
  assert.match(html, /data-correct="true" data-selected="true"><strong>C<\/strong>/);
  assert.equal(html.match(/正确答案/g).length, 2);
  assert.equal(html.match(/你的选择/g).length, 2);
  assert.match(html, /<strong>D<\/strong>/);
  assert.doesNotMatch(html, /<h4>解析/);
  assert.match(explanation, /<h4>解析<\/h4>.*一次函数/);
});

test('a handout can show its printed choice without declaring it correct', () => {
  const { answer, explanation } = view(
    {
      ...fixture('single-choice'),
      id: 'word-handout:example',
      grading: { handoutChoice: 'A', analysis: 'See the definition.' },
    },
    { selectedIds: ['B'] },
  );
  assert.match(answer, /原稿答案/);
  assert.match(answer, /你的选择/);
  assert.doesNotMatch(answer, /data-correct|正确答案|暂无参考答案/);
  assert.match(explanation, /See the definition/);
});

test('a picture-only handout answer occupies the response box exactly once', () => {
  const image = {
    id: 'figure-1',
    role: 'explanation',
    src: 'data:image/png;base64,iVBORw0KGgo=',
    alt: 'handout key',
  };
  const { answer, explanation } = view({
    ...fixture('short-answer'),
    id: 'word-handout:picture',
    grading: {},
    publicContent: { type: 'short_answer', stem: 'Draw a picture.', assets: { images: [image] } },
  });
  assert.match(answer, /handout key/);
  assert.doesNotMatch(answer, /暂无参考答案/);
  assert.equal(explanation, '');
});

test('grid solutions leave only the explanation below the original Word cells', () => {
  for (const id of ['fill-inline', 'table']) {
    const { answer: html, explanation } = view(fixture(id));
    assert.match(html, /<dl class="sr-only">.*<\/dl>/);
    assert.doesNotMatch(html, /<h4>解析/);
    assert.match(explanation, /<h4>解析<\/h4>/);
    assert.doesNotMatch(html, /<(table|h3|button|textarea|input)/);
    assert.match(
      html,
      id === 'table'
        ? /<dd>4<\/dd>.*<dd>9<\/dd>.*<dd>NOTHING<\/dd>.*<dd>ERROR<\/dd>/
        : /<dd>2x<\/dd>/,
    );
  }
});

test('code fills the read-only editor without analysis, shared notes or a placeholder', () => {
  for (const id of ['local-code-slots', 'word-handout:slots']) {
    const sample = { ...fixture('code-slots'), id };
    const { answer, explanation } = view(sample, { overview: '整题说明' });
    assert.match(answer, /count_even/);
    assert.equal(answer.match(/<input[^>]+readonly/gi)?.length, 2);
    assert.match(answer, /value="number % 2 == 0"/);
    assert.match(answer, /value="count \+= 1"/);
    assert.doesNotMatch(answer, /word-answer-code|取余结果|整题说明/);
    assert.equal(explanation, '');
    assert.equal(view({ ...sample, grading: {} }).explanation, '');
  }
  const full = view(fixture('code'));
  assert.match(full.answer, /<textarea[^>]+readonly/i);
  assert.match(full.answer, /Return the sum of positive numbers/);
  assert.match(full.answer, /return sum\(number/);
  assert.equal(full.explanation, '');
});

test('unavailable keys and analysis keep both panels read-only and separate', () => {
  const short = fixture('short-answer');
  const empty = {
    ...short,
    publicContent: { ...short.publicContent, explanation: undefined },
    grading: {},
  };
  const onlyAnswer = { ...empty, grading: { referenceAnswer: 'unique answer' } };
  assert.equal(view({ ...onlyAnswer, id: 'word-handout:written' }).explanation, '');
  assert.match(view(onlyAnswer).explanation, /暂无解析/);
  assert.match(view(empty, { locale: 'en-US' }).explanation, /No explanation available/);
  assert.match(view(empty, { locale: 'en-US' }).answer, /No reference answer available/);
  for (const sample of [empty, fixture('single-choice'), fixture('table')]) {
    const result = view({ ...sample, grading: { analysis: 'only explanation' } });
    assert.match(result.explanation, /only explanation/);
    assert.doesNotMatch(result.answer, /only explanation|data-correct|<(button|textarea|input)/);
    assert.match(result.answer, /暂无参考答案/);
  }
  const table = view({ ...fixture('table'), grading: { cells: [] } }).answer;
  assert.equal(table.match(/<dd>—<\/dd>/g)?.length, 4);
});

test('Word text cells render notation, while Python output remains literal', () => {
  const sample = fixture('table');
  const grading = { cells: [{ rowId: 'r1', colId: 'output', acceptedAnswers: ['x^2'] }] };
  const columns = sample.publicContent.columns.map((c) => ({ ...c, cellKind: 'text' }));
  assert.match(
    view({ ...sample, grading, publicContent: { ...sample.publicContent, columns } }).answer,
    /katex/,
  );
  assert.match(view({ ...sample, grading }).answer, /<dd>x\^2<\/dd>/);
});

test('Word references recover inverted dollar pairs and interrupted math without editing the stored grading', () => {
  const grading = {
    referenceAnswer: "$(a)$ g'(2)=\\frac{7}{5} $. (b)$ t=2\\pi $.$",
    analysis: '$Let$ t=y^2 $, so$ y=\\frac{1}{$ t $} $.$',
  };
  const original = structuredClone(grading);
  const { answer, explanation } = view({ ...fixture('short-answer'), grading });
  assert.doesNotMatch(answer + explanation, /\\(?:frac|pi)|katex-error/);
  assert.match(answer, /\(a\).*mfrac.*\(b\).*π/);
  assert.match(explanation, /Let.*katex.*so.*mfrac/);
  assert.deepEqual(grading, original);
});

test('Word solution math preserves valid formulas, currency, Markdown tables and literal code', () => {
  const command = '\\frac{1}{x}';
  const valid = 'Use $' + command + '$ as the scale.';
  assert.equal(wordSolutionMath(valid, '<p>1/x</p>'), valid);
  const source = '$For$ y=' + command + ' $.$';
  const table = '| Value | $2$ |\n|---|---|';
  const cash = 'Price $15 today.';
  const repaired = wordSolutionMath([source, table, cash].join('\n'), command);
  assert.equal(repaired, ['For \\(y=' + command + '\\).', table, cash].join('\n'));
  for (const literal of [
    '~~~text\n' + source + '\n~~~',
    '\x60' + source + '\x60',
    '$$' + command + '$$',
    '\\begin{aligned}' + source + '\\end{aligned}',
    '$Let$ x=\\frac{1}{ $.$',
  ])
    assert.equal(wordSolutionMath(literal, command), literal);
});

test('structured Racket answers preserve statements and code across all local question variants', () => {
  const { problems } = JSON.parse(
    readFileSync(
      new URL('../../apps/native/src/qa/cpsc110-staging-data.json', import.meta.url),
      'utf8',
    ),
  );
  const structured = problems.filter((q) => q.publicContent.racketAnswer);
  const seen = new Set();
  for (const problem of structured) {
    const { answer, explanation } = view(problem, { locale: 'en-US' });
    assert.doesNotMatch(answer, /<(button|input|textarea)|No reference answer|\?\?\?/);
    assert.match(explanation, /<h4>Explanation<\/h4>/);
    if (answer.includes('word-racket-choices')) {
      assert.match(
        answer,
        /<code data-code="inline">(?:<span[^>]*>)+(true|false)(?:<\/span>)+<\/code>/,
      );
      seen.add('boolean');
    } else {
      assert.match(answer, /word-answer-code/);
      seen.add(problem.publicContent.racketAnswer.mode);
    }
  }
  assert.deepEqual(
    seen,
    new Set(['template', 'constants', 'boolean', 'signatures', 'expressions']),
  );
});

test('an editable memory diagram becomes a read-only diagram with a single complete reference variant', () => {
  const { answer, explanation } = view({
    type: 'fill_blank',
    publicContent: {
      type: 'fill_blank',
      blanks: [{ id: 'ref' }],
      memoryDiagram: {
        variables: [{ name: 'a', reference: { blankId: 'ref' } }],
        objects: [{ id: 'id1', pythonType: 'int', value: '5' }],
      },
    },
    grading: {
      blanks: [{ id: 'ref', acceptedAnswers: ['alternate'] }],
      answerVariants: [{ ref: 'id1' }, { ref: 'alternate' }],
      analysis: 'See the object above.',
    },
  });
  assert.match(answer, /memory-model-value[^>]*>id1</);
  assert.doesNotMatch(answer, /alternate|<(button|textarea|input)/);
  assert.match(explanation, /See the object above/);
});

test('explanation images stay below the answers without repeating the question image', () => {
  const sample = fixture('fill-figure');
  const [figure] = sample.publicContent.assets.images;
  const images = [
    { ...figure, alt: 'Question image' },
    { ...figure, id: 'worked', role: 'explanation', alt: 'Worked example' },
  ];
  const { answer, explanation } = view(
    {
      ...sample,
      publicContent: { ...sample.publicContent, assets: { images } },
    },
    { locale: 'en-US' },
  );
  assert.doesNotMatch(answer, /Worked example/);
  assert.match(explanation, /<h4>Explanation<\/h4>.*alt="Worked example"/);
  assert.doesNotMatch(explanation, /Question image/);
});
