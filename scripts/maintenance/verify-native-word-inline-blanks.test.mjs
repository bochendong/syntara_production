import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { extensions } = createRequire(import.meta.url);
const { WordInlineBlanks, ReaderBlanks, FillTools } = (() => {
  const css = extensions['.css'];
  try {
    extensions['.css'] = () => {};
    return {
      ...load('../../apps/native/src/components/problem-bank/WordInlineBlanks.tsx'),
      ...load('../../apps/native/src/components/handout/ReaderBlanks.tsx'),
      ...load('../../apps/native/src/components/WordFill.tsx'),
    };
  } finally {
    if (css) extensions['.css'] = css;
    else delete extensions['.css'];
  }
})();
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');
const { BlankEquationContext } = load(
  '../../apps/native/src/components/word-editor/blank-equation.ts',
);
const { tableEquationValue } = load(
  '../../apps/native/src/components/problem-bank/table-equation.ts',
);
const { gradeLocalProblem } = load('../../apps/native/src/data/local-problem-grading.ts');
const { notebookProblemPublicFillBlankSchema } = load('../../lib/problem-bank/schema.ts');
const { wordSolutionTable, wordSolutionProblem } = load(
  '../../apps/native/src/components/problem-bank/word-solution-data.ts',
);
const { multipartParts } = load('../../apps/native/src/data/multipart-problem.ts');
const { buildAdditionalPreviewProblems } = load(
  '../../apps/native/src/qa/problem-preview-fixtures.ts',
);
const questions = buildAdditionalPreviewProblems({}, 'local');
const fixture = (id) => questions.find((item) => item.id === 'local-' + id);
const edit = () => {};
test('the reader reopens a saved math blank with the Word equation editor', () => {
  const html = renderToStaticMarkup(
    createElement(
      ReaderBlanks,
      null,
      createElement(WordInlineBlanks, {
        content: wordFieldsFor(fixture('fill-inline').publicContent).inline,
        values: { derivative: 'x^2' },
        locale: 'zh-CN',
        onChange: edit,
      }),
    ),
  );
  assert.match(
    html,
    /<button [^>]*class="word-blank is-equation"[^>]*data-blank-id="derivative"[^>]*>.*data-syntara-math="inline"/,
  );
});

function render(fields, values, onChange, commands = createRef()) {
  return renderToStaticMarkup(
    createElement(
      BlankEquationContext.Provider,
      { value: commands },
      createElement(WordInlineBlanks, {
        content: fields.inline,
        locale: 'zh-CN',
        values,
        onChange,
      }),
    ),
  );
}

test('restored formulas are editable only in their own inline, figure and multipart blanks', () => {
  const parent = fixture('mixed-parts');
  const part = multipartParts(parent).find(({ label }) => label === 'b');
  const inline = { value: '9', derivative: 'x^2', slope: '4' };
  for (const [problem, draft, id] of [
    [fixture('fill-inline'), inline, 'derivative'],
    [fixture('fill-figure'), { output: '\\frac{1}{2}' }, 'output'],
    [wordSolutionProblem(parent, part), inline, 'derivative'],
  ]) {
    const fields = wordFieldsFor(problem.publicContent);
    const restored = fields.fromCells(fields.toCells(draft));
    assert.deepEqual(restored, draft);
    const html = render(fields, restored, edit);
    const buttons = html.match(/<button\b[^]*?<\/button>/g);
    assert.equal(buttons?.length, 1);
    assert.match(buttons[0], /data-syntara-math="inline"/);
    assert.ok(buttons[0].includes(draft[id]));
    if (id === 'output') {
      assert.match(html, /class="word-blank-marker"[^>]*><button /);
      assert.doesNotMatch(html, /<input/);
    } else {
      assert.match(html, /<input [^>]*value="9".*<button .*<\/button>.*<input [^>]*value="4"/);
    }
    const solution = render(fields, restored);
    assert.doesNotMatch(solution, /<input|<button/);
    assert.match(solution, /class="word-blank is-answer"[^>]*><span><span [^>]*data-syntara-math/);
    assert.equal(render(fields, restored, edit), html);
    const fallback = render(fields, restored, edit, null);
    assert.doesNotMatch(fallback, /<button/);
    assert.ok(fallback.includes('value="' + draft[id] + '"'));
  }
});

test('legacy file preview and R call stay formatted and keep all four answer fields', () => {
  const fields = wordFieldsFor({
    type: 'fill_blank',
    taskKind: 'code_reading',
    blanks: ['a', 'b', 'c', 'd'].map((id) => ({ id, answerKind: 'code_token' })),
    stemTemplate:
      'Preview:\n\ntext\nSample\n1 2 3\n\nFill in the call.\n\nr\ndata <- read_{{a}} $"sample.tsv", {{b}}, {{c}} = {{d}}$',
  });
  const html = render(fields, {}, edit);
  assert.match(fields.inline.question, /~~~text\nSample\n1 2 3\n~~~/);
  assert.equal(html.match(/<pre data-code="block" data-mode="slots"[^>]*>/g)?.length, 1);
  assert.equal(html.match(/<input /g)?.length, 4);
  assert.equal(
    fields.inline.template.includes('read_{{a}}("sample.tsv", {{b}}, {{c}} = {{d}})'),
    true,
  );
});

test('multiline handout cells preserve line breaks while fixed figure markers stay in place', () => {
  function form(content) {
    return renderToStaticMarkup(
      createElement(WordInlineBlanks, {
        content,
        locale: 'zh-CN',
        values: { output: 'first\nsecond' },
        onChange: edit,
        multiline: true,
      }),
    );
  }
  const table = form({
    template: '| Code | Output |\n| --- | --- |\n| print(x) | {{output}} |',
    blanks: [{ id: 'output', answerKind: 'code_token' }],
    figures: [],
  });
  assert.match(table, /<td><textarea [^>]*>first\nsecond<\/textarea><\/td>/);
  const figure = form(wordFieldsFor(fixture('fill-figure').publicContent).inline);
  assert.match(figure, /class="word-blank-marker"[^>]*><input /);
  assert.doesNotMatch(figure, /<textarea/);
});

test('the first question in a list of blanks stays beside its answer', () => {
  const list = '- 国内生产者是否会受益？{{benefit}}\n- 变化量是多少？{{delta}}';
  const { inline } = wordFieldsFor({
    type: 'fill_blank',
    stemTemplate: '条件见下图。\n与自由贸易相比：\n' + list,
    blanks: [{ id: 'benefit' }, { id: 'delta' }],
  });
  assert.equal(inline.question, '条件见下图。\n与自由贸易相比：');
  assert.equal(inline.template, list);
});

test('the original blank graders receive plain numbers and 2x without math delimiters', () => {
  const parent = fixture('mixed-parts');
  const part = multipartParts(parent).find(({ label }) => label === 'b');
  const inline = { value: '9', derivative: '2x', slope: '4' };
  for (const [problem, answer] of [
    [fixture('fill-inline'), inline],
    [fixture('fill-figure'), { output: '6' }],
    [wordSolutionProblem(parent, part), inline],
  ]) {
    const fields = wordFieldsFor(problem.publicContent);
    const saved = Object.fromEntries(
      Object.entries(answer).map(([id, value]) => [id, tableEquationValue(value)]),
    );
    const blanks = fields.fromCells(fields.toCells(saved));
    assert.deepEqual(blanks, answer);
    assert.equal(gradeLocalProblem(problem, { kind: 'blanks', blanks }).score, 1);
  }
});

test('code tokens and blanks in a program retain literal Python operators and escapes', () => {
  const fields = wordFieldsFor({
    type: 'fill_blank',
    stemTemplate: ['Use {{op}}.', '~~~python', 'pattern = {{pattern}}', '~~~'].join('\n'),
    blanks: [{ id: 'op', answerKind: 'code_token' }, { id: 'pattern' }],
  });
  const values = { op: 'x^2', pattern: '\\alpha' };
  const draft = render(fields, values, edit);
  assert.match(draft, /<input [^>]*value="x\^2"/);
  assert.match(
    draft,
    /<pre data-code="block" data-mode="slots"[^>]*>[^]*?<input [^>]*value="\\alpha"/,
  );
  const solution = render(fields, values);
  assert.match(solution, />x\^2</);
  assert.match(solution, />\\alpha</);
  assert.doesNotMatch(draft + solution, /<button|data-syntara-math/);
});

test('single and multipart blanks render once inside the sentence and switch answers in place', () => {
  const parent = fixture('mixed-parts');
  const part = multipartParts(parent).find(({ label }) => label === 'b');
  for (const problem of [fixture('fill-inline'), wordSolutionProblem(parent, part)]) {
    const fields = wordFieldsFor(problem.publicContent);
    assert.equal(fields.inline.question, '设 $f(x)=x^2$。');
    const draft = { slope: '11', value: '3' };
    const original = render(fields, draft, edit);
    assert.equal(original.match(/<input /g).length, 3);
    assert.match(original, /则 .*value="3".*导函数.*value="".*且.*value="11"/);
    assert.match(original, /data-syntara-math="inline"/);
    assert.doesNotMatch(original, /\{\{|____|<table|<textarea|设 /);
    const values = fields.fromCells(wordSolutionTable(problem, fields).cells);
    const solution = render(fields, values);
    assert.match(solution, /则 .*?>9<.*导函数.*?>2x<.*且.*?>4</);
    assert.doesNotMatch(solution, /<input|<table|11<\/span>/);
    assert.equal(render(fields, draft, edit), original);
  }
});

test('figure blanks and answers occupy the same spot on a single embedded diagram', () => {
  const problem = fixture('fill-figure');
  const content = notebookProblemPublicFillBlankSchema.parse(problem.publicContent);
  const fields = wordFieldsFor(content);
  const draft = render(fields, { output: '3' }, edit);
  assert.equal(fields.inline.question, problem.publicContent.stemTemplate);
  assert.deepEqual(fields.inline.promptImages, []);
  assert.deepEqual(fields.inline.figures[0].positions, [
    { index: 0, centerX: 580 / 720, centerY: 0.5, width: 120 / 720 },
  ]);
  assert.equal(draft.match(/<img /g).length, 1);
  assert.match(draft, /<img src="data:image\/svg\+xml,/);
  assert.match(draft, /class="word-blank-marker"[^>]*><input [^>]*value="3"/);
  assert.equal(draft.match(/<input /g).length, 1);
  const solution = render(fields, fields.fromCells(wordSolutionTable(problem, fields).cells));
  const position = /class="word-blank-marker" style="([^"]+)"/;
  assert.equal(draft.match(position)[1], solution.match(position)[1]);
  assert.match(solution, /class="word-blank-marker"[^>]*><span [^>]*>6<\/span>/);
  assert.doesNotMatch(solution, /<input/);
  assert.doesNotMatch(draft + solution, /<table|<textarea|<label/);
  assert.equal(render(fields, { output: '3' }, edit), draft);
});

test('unplaced fields keep the source numbering and unrelated images remain in the prompt', () => {
  const content = fixture('fill-figure').publicContent;
  const image = content.assets.images[0];
  const context = { ...image, id: 'context', role: 'context' };
  const fields = wordFieldsFor({
    ...content,
    assets: { images: [image, context] },
    blanks: [...content.blanks, { id: 'extra' }],
  });
  assert.deepEqual(fields.inline.promptImages, [context]);
  const html = render(fields, { extra: '8' }, edit);
  assert.equal(html.match(/<img /g).length, 1);
  assert.doesNotMatch(html, /<label>\[1\]/);
  assert.match(html, /<label>\[2\]<input [^>]*value="8"/);
});

test('unmatched, out-of-bounds and unsafe diagrams fall back to a numbered field', () => {
  const content = fixture('fill-figure').publicContent;
  const image = content.assets.images[0];
  const [blank] = content.blanks;
  const invalid = { ...blank, figurePosition: { ...blank.figurePosition, width: 1.1 } };
  assert.equal(
    notebookProblemPublicFillBlankSchema.safeParse({ ...content, blanks: [invalid] }).success,
    false,
  );
  for (const [asset, field] of [
    [image, { id: blank.id }],
    [image, invalid],
    [image, { ...blank, figurePosition: { ...blank.figurePosition, centerX: 0.99 } }],
    [{ ...image, id: 'another' }, blank],
    [{ ...image, role: 'explanation' }, blank],
    [{ ...image, src: 'https://example.com/a.png' }, blank],
    [{ ...image, src: 'data:text/html,unsafe' }, blank],
  ]) {
    const fields = wordFieldsFor({ ...content, assets: { images: [asset] }, blanks: [field] });
    assert.deepEqual(fields.inline.promptImages, [asset]);
    const draft = render(fields, {}, edit);
    assert.match(draft, /<label>\[1\]<input/);
    assert.doesNotMatch(draft, /<img|<table|<textarea|____/);
    assert.match(render(fields, { output: '6' }), /\[1\]<span[^>]*>6<\/span>/);
  }
});

test('code blanks retain whitespace, shared values and declaration order for unplaced fields', () => {
  const fields = wordFieldsFor({
    type: 'fill_blank',
    stemTemplate: [
      'Leave {{literal}} unchanged.',
      '```python',
      'def total(x):',
      '    return {{ rate }} + {{price}} + {{rate}}',
      '```',
    ].join('\n'),
    blanks: [{ id: 'price' }, { id: 'rate' }, { id: 'constructor', placeholder: 'Extra' }],
  });
  const html = render(fields, { rate: 'x', price: '  2' }, edit);
  assert.match(fields.inline.question, /\{\{literal\}\}/);
  assert.doesNotMatch(html, /\{\{literal\}\}/);
  assert.match(
    html,
    /<pre data-code="block" data-mode="slots"[^>]*>[^]*?    [^]*?value="x".*?value="  2".*?value="x"[^]*?<\/pre>/,
  );
  assert.match(html, /<label>Extra<input[^>]+value=""/);
  assert.equal(html.match(/<input /g).length, 4);
  assert.equal(wordFieldsFor(fixture('table').publicContent).inline, undefined);
});

test('invalid source table layout still leaves every inline field usable', () => {
  const fields = wordFieldsFor({
    type: 'fill_blank',
    stemTemplate: 'A | B\n--- | ---\n1 | {{second}} | {{first}}',
    blanks: [{ id: 'first' }, { id: 'second' }],
  });
  const html = render(fields, { first: '1', second: '2' }, edit);
  assert.match(html, /value="2".*value="1"/);
  assert.doesNotMatch(html, /<table|\{\{/);
});

const { blankRanges } = load('../../apps/native/src/components/word-editor/blank-marks.ts');

function paintedMarkers(parts, ids, bank) {
  let start = 4;
  const runs = parts.map((data) => {
    const run = { node: { data, length: data.length }, start };
    start += data.length;
    return run;
  });
  return blankRanges(
    runs,
    ids.map((id) => ({ id })),
    bank,
  ).map(({ node, left, right, from, to }) => [node.data.slice(left, right), from, to]);
}

test('bank blank decoration keeps the caret span across runs and leaves punctuation and unrelated braces visible', () => {
  assert.deepEqual(
    paintedMarkers(['x = {{', '1}}，', '{{other}}', '{{ sum }}。'], ['1', 'sum'], true),
    [
      ['{{', 8, 13],
      ['1}}', 8, 13],
      ['{{ sum }}', 23, 32],
    ],
  );
});

test('handout blank decoration only covers declared fields and keeps adjacent blanks separate', () => {
  assert.deepEqual(paintedMarkers(['〔空1〕〔空2〕〔空3〕{{1}}'], ['1', '2'], false), [
    ['〔空1〕', 4, 8],
    ['〔空2〕', 8, 12],
  ]);
});

test('inline and ribbon answer changes preserve field identity, grading options and the original question', () => {
  const { updateField } = load('../../apps/native/src/components/word-editor/blank-marks.ts');
  const q = {
    kind: 'fill',
    stem: 'p1',
    after: 'p2',
    points: 3,
    fields: [
      { id: '1', points: 1, answer: '5' },
      { id: 'sum', points: 2, answer: '7', aliases: ['seven'], tolerance: 0.01 },
    ],
  };
  const changed = updateField(q, q.fields[1], { answer: '七' });
  assert.equal(q.fields[1].answer, '7');
  assert.deepEqual(changed, { ...q, fields: [q.fields[0], { ...q.fields[1], answer: '七' }] });
  assert.equal(updateField(changed, changed.fields[1], { answer: '' }).fields[1].answer, '');
});

test('the ribbon targets the clicked field without a picker or a fallback to the first answer', () => {
  for (const kind of ['fill', 'table']) {
    const fields = [
      { id: 'a', points: 1 },
      { id: 'b', points: 3 },
    ];
    const ribbon = (field) =>
      renderToStaticMarkup(
        createElement(FillTools, {
          instance: {},
          q: { kind, fields },
          inline: field && { field, blockId: 'p' },
        }),
      );
    assert.doesNotMatch(ribbon('a'), /<select|选择空位/);
    assert.match(ribbon('a'), /aria-label="每空分值"[^>]*value="1"/);
    assert.match(ribbon('b'), /aria-label="每空分值"[^>]*value="3"/);
    for (const empty of [undefined, 'given']) {
      assert.match(ribbon(empty), /aria-label="每空分值"[^>]*disabled=""[^>]*value=""/);
      assert.match(ribbon(empty), /<button[^>]*disabled=""[^>]*><i>.*?<\/i>设置答案<\/button>/);
    }
  }
});
