import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { multipartParts } = load('../../apps/native/src/data/multipart-problem.ts');
const { buildAdditionalPreviewProblems } = load(
  '../../apps/native/src/qa/problem-preview-fixtures.ts',
);

function loadLayout() {
  // The shared code statement adapter imports presentation assets through Vite.
  const { extensions } = createRequire(import.meta.url);
  const previous = { '.css': extensions['.css'], '.webp': extensions['.webp'] };
  try {
    for (const key of Object.keys(previous)) extensions[key] = () => {};
    return load('../../apps/native/src/components/problem-bank/word-part-layout.ts');
  } finally {
    for (const [key, loader] of Object.entries(previous)) {
      if (loader) extensions[key] = loader;
      else delete extensions[key];
    }
  }
}

const { wordPartLayout, wordPartAnswer, partHeaderMarks } = loadLayout();

test('part weights are not printed as exam marks', () => {
  assert.deepEqual(partHeaderMarks(27, 100, 11), { totalMarks: 11 });
  assert.deepEqual(partHeaderMarks(19.35483871, 99.99999999, null), {});
  assert.deepEqual(partHeaderMarks(2, 7, 7), { points: 2 });
  assert.deepEqual(partHeaderMarks(3, 7, null), { points: 3 });
});
const { wordMemoryView } = load(
  '../../apps/native/src/components/problem-bank/word-memory-view.ts',
);
const { wordDisplayText } = load(
  '../../apps/native/src/components/problem-bank/word-exam-prompt.ts',
);
const mixed = buildAdditionalPreviewProblems({}, 'local').find((item) => item.type === 'multipart');
const parts = multipartParts(mixed);
const layouts = parts.map((part) => wordPartLayout(part, 'zh-CN'));

test('all seven preview parts retain their own Word prompts and answer types in reading order', () => {
  assert.deepEqual(
    layouts.map(({ prompt, fields, written, part }) => [
      prompt.label,
      fields?.kind ?? (written ? 'written' : part.type),
    ]),
    [
      ['a', 'choice'],
      ['b', 'blanks'],
      ['c', 'written'],
      ['d', 'written'],
      ['e', 'table'],
      ['f', 'code'],
      ['g', 'written'],
    ],
  );
  for (const [index, layout] of layouts.entries()) {
    assert.equal(layout.part, parts[index]);
    assert.equal(layout.supported, true);
    assert.ok(layout.prompt.prompt);
  }
  assert.match(layouts[1].prompt.prompt, /\[1\] ____.*\[2\] ____.*\[3\] ____/);
  assert.ok(layouts[4].prompt.prompt.includes(parts[4].content.setupCode));
  assert.ok(layouts[5].prompt.prompt.includes(parts[5].content.constraints[0]));
  assert.doesNotMatch(layouts[5].prompt.prompt, /\{\{condition\}\}|\{\{increment\}\}/);
  assert.equal(wordPartLayout(parts[1], 'en-US').fields.table.columns[1].header, 'Your answer');
});

test('grid and free-form drafts project to their own grading keys without leaking other answers', () => {
  const cells = {
    '1:answer': '9',
    '2:answer': '$2x$',
    '1:label': 'overwrite',
    'r1:output': '4',
    'r1:code': 'overwrite',
  };
  assert.deepEqual(wordPartAnswer(layouts[1].fields, 'grid signature', cells), {
    blanks: { value: '9', derivative: '$2x$' },
  });
  assert.deepEqual(wordPartAnswer(layouts[4].fields, 'grid signature', cells), {
    cells: { 'r1:output': '4' },
  });
  assert.deepEqual(wordPartAnswer(layouts[1].fields, ''), { blanks: {} });
  for (const layout of layouts.filter(({ written }) => written))
    assert.deepEqual(wordPartAnswer(layout.fields, 'Step 1\n$x=1$'), {
      text: 'Step 1\n$x=1$',
      images: [],
    });
});

test('editable memory diagrams keep controls and localized images while unsupported stems fall back', () => {
  const part = parts[1];
  const content = {
    type: 'fill_blank',
    stemTemplate: 'old',
    blanks: [{ id: 'v' }],
    assets: { images: [{ id: 'legacy' }, { id: 'keep' }] },
    memoryDiagram: {
      variables: [{ name: 'x', reference: 'id1' }],
      objects: [{ id: 'id1', pythonType: 'list', value: [] }],
      listCount: { blankId: 'v' },
    },
    memoryDiagramView: { stemTemplate: 'Count {{v}}', removeImages: ['legacy'] },
  };
  const layout = wordPartLayout({ ...part, content, prompt: 'old' }, 'en-US');
  assert.equal(layout.supported, true);
  assert.equal(layout.fields, undefined);
  assert.equal(layout.prompt.prompt, 'Count [1] ____');
  assert.deepEqual(layout.prompt.images, [{ id: 'keep' }]);
  assert.deepEqual(layout.content.memoryDiagram.listCount, { blankId: 'v' });
  assert.equal(
    wordPartLayout({ ...part, content: { ...content, memoryDiagram: {} } }, 'en-US').supported,
    false,
  );
  assert.equal(
    wordPartLayout({ ...part, prompt: 'See ![plot](plot.png)' }, 'en-US').supported,
    false,
  );
});

const graph = {
  id: 'graph',
  role: 'question',
  caption: 'Figure 1',
  src: 'data:image/webp;base64,AAAA',
};

test('numbered placeholders reuse an embedded Word image and retain its full caption', () => {
  for (const [marker, caption] of [
    ['![Figure 1](figure-1)', 'Figure 1'],
    ['![图1](figure:图1)', '图1'],
    ['![Figure 1: Experiment](Figure 1)', 'Figure 1: Experiment'],
  ]) {
    const stem = 'Read the plot.' + marker + '\n\nFind the slope.';
    const plot = { ...graph, caption: caption === '图1' ? caption : graph.caption };
    const other = { ...graph, id: 'other', caption: 'Figure 2' };
    const explanation = { ...graph, id: 'answer', role: 'explanation' };
    const images = [other, plot, explanation];
    const content = { type: 'short_answer', stem, assets: { images } };
    const original = structuredClone(content);
    const view = wordMemoryView(content, 'zh-CN');
    assert.equal(wordDisplayText(content, view, stem), 'Read the plot.\n\nFind the slope.');
    const layout = wordPartLayout(
      { type: content.type, label: 'a', content, prompt: stem },
      'zh-CN',
    );
    assert.ok(layout.supported);
    assert.equal(layout.prompt.prompt, view.stem);
    assert.deepEqual(layout.prompt.images, [other, { ...plot, caption }, explanation]);
    assert.deepEqual(content, original);
  }
});

test('unmatched figures preserve the original prompt and fallback for the entire part', () => {
  const marker = '![Figure 1](figure-1)';
  for (const [stem, images] of [
    [marker, []],
    [marker, [graph, { ...graph, id: 'duplicate' }]],
    [marker, [{ ...graph, role: 'explanation' }]],
    [marker, [{ ...graph, src: 'https://example.com/image.png' }]],
    ['![Figure 1](https://example.com/figure-1)', [graph]],
    ['![Figure 2](figure-1)', [graph]],
    [marker + '\n![Figure 2](figure-2)', [graph]],
    ['~~~\n' + marker + '\n~~~', [graph]],
  ]) {
    const content = { type: 'short_answer', stem, assets: { images } };
    const layout = wordPartLayout(
      { type: content.type, label: 'a', content, prompt: stem },
      'en-US',
    );
    assert.equal(layout.supported, false);
    assert.equal(layout.content, content);
    assert.equal(layout.prompt.prompt, stem);
  }
});

test('a matched figure does not move or erase the following inline blank or its ID', () => {
  const prompt = 'Use the diagram.![Figure 1](figure-1)\nArea = {{area}}.';
  const content = {
    type: 'fill_blank',
    stemTemplate: prompt,
    blanks: [{ id: 'area' }],
    assets: { images: [graph] },
  };
  const { fields, supported } = wordPartLayout(
    { type: content.type, label: 'a', content, prompt },
    'en-US',
  );
  assert.ok(supported);
  assert.equal(fields.inline.question, 'Use the diagram.');
  assert.equal(fields.inline.template, 'Area = {{area}}.');
  assert.deepEqual(fields.inline.promptImages, [graph]);
});

test('a given stack remains a diagram outside the separately graded Python blanks', () => {
  const content = {
    type: 'fill_blank',
    stemTemplate: 'See the old picture. {{index}}',
    assets: { images: [{ id: 'legacy' }] },
    blanks: [{ id: 'index', answerKind: 'code_token' }],
    memoryDiagram: {
      frames: ['__main__', 'walk', 'walk'],
      variables: [
        { name: 'a', frame: 1, reference: 'id20' },
        { name: 'a', frame: 2, reference: 'id20' },
      ],
      objects: [
        { id: 'id20', pythonType: 'list', value: ['id1'] },
        { id: 'id1', pythonType: 'int', value: '4' },
      ],
    },
    memoryDiagramView: {
      stemTemplate: 'Match this model.\n\n~~~python\nx = a[{{index}}]\n~~~',
      removeImages: ['legacy'],
    },
  };
  const original = structuredClone(content);
  const layout = wordPartLayout(
    { type: 'fill_blank', label: 'b', content, prompt: content.stemTemplate },
    'en-US',
  );
  assert.ok(layout.supported);
  assert.deepEqual(layout.content.memoryDiagram, content.memoryDiagram);
  assert.deepEqual(layout.prompt.images, []);
  assert.equal(layout.fields.inline.question, 'Match this model.');
  assert.equal(layout.fields.inline.template, '~~~python\nx = a[{{index}}]\n~~~');
  assert.deepEqual(layout.fields.fromCells({ '1:answer': '0' }), { index: '0' });
  assert.doesNotMatch(layout.prompt.prompt, /→|Object ID|legacy|id20|old picture/);
  assert.deepEqual(content, original);
});
