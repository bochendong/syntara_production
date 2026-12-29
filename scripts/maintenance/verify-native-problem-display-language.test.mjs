import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const { hasBilingualProblem, problemDisplayLanguage, localizeProblem } = await createJiti(
  import.meta.url,
).import('../../apps/native/src/lib/problem-language.ts');
const question = (publicContent, title = '题库标题') => ({
  title,
  type: publicContent.type,
  publicContent,
  grading: { analysis: '旧解析，仅用于批改。' },
});

test('translated feedback is display only, never unlocks an answer or changes scoring', () => {
  const source = question({ type: 'choice', stem: '选一项' });
  source.grading.correctOptionIds = ['A'];
  source.grading.presentation = {
    'en-US': {
      analysis: 'English feedback',
      referenceAnswer: 'hidden',
      correctOptionIds: ['B'],
    },
  };
  const view = localizeProblem(source, 'en-US');
  assert.equal(view.grading.analysis, 'English feedback');
  assert.equal(view.grading.referenceAnswer, undefined);
  assert.deepEqual(view.grading.correctOptionIds, ['A']);
  assert.equal(localizeProblem(source, 'zh-CN').grading.analysis, '旧解析，仅用于批改。');
  assert.equal(view.publicContent.explanation, undefined);
});

test('monolingual paper controls follow the statement, not the catalogue or previous question', () => {
  const en = question({
    type: 'choice',
    stem: 'Which market is in equilibrium?',
    translations: { 'zh-CN': { title: '市场均衡', chapterName: '供求' } },
  });
  const zh = question(
    { type: 'short_answer', stem: '请画出市场供给和需求曲线。' },
    'Supply and demand',
  );
  assert.equal(hasBilingualProblem(en), false);
  assert.equal(problemDisplayLanguage(en, 'zh-CN'), 'en-US');
  assert.equal(problemDisplayLanguage(zh, 'en-US'), 'zh-CN');
  assert.equal(problemDisplayLanguage(zh), 'zh-CN');
  assert.equal(
    problemDisplayLanguage(
      question({ type: 'calculation', stem: 'Compute $\\int x\\,dx$.' }),
      'zh-CN',
    ),
    'en-US',
  );
  assert.equal(
    problemDisplayLanguage(
      question({ type: 'calculation', stem: '求 $\\sum_{i=1}^n i$。' }),
      'en-US',
    ),
    'zh-CN',
  );
  assert.equal(localizeProblem(en, 'zh-CN').title, '市场均衡');
});

test('English is the bilingual default, while either requested language is respected', () => {
  const en = {
    type: 'calculation',
    stem: 'Calculate the equilibrium price.',
    translations: { 'zh-CN': { stem: '求市场均衡价格。' } },
  };
  const zh = {
    type: 'choice',
    stem: '选出正确的一项。',
    translations: { 'en-US': { stem: 'Select one answer.' } },
  };
  for (const content of [
    en,
    zh,
    { type: 'multipart', stem: '第一部分', parts: [{ label: 'a', content: en }] },
    {
      type: 'table',
      stem: 'Answer all rows.',
      translations: { 'zh-CN': { tableColumns: [{ id: 'x', header: '结果' }] } },
    },
  ]) {
    const item = question(content);
    const before = structuredClone(item);
    assert.equal(hasBilingualProblem(item), true);
    assert.equal(problemDisplayLanguage(item), 'en-US');
    for (const requested of ['zh-CN', 'en-US'])
      assert.equal(problemDisplayLanguage(item, requested), requested);
    assert.deepEqual(item, before);
  }
});

test('templates and parts count as prose, unlike code samples, markup and equations', () => {
  const fill = question({
    type: 'fill_blank',
    stemTemplate:
      '求导数。 $\\frac{\\sin x}{\\cos x}$ {{letter}}\n~~~python\n# Write down the output of this expression.\n~~~',
  });
  assert.equal(problemDisplayLanguage(fill, 'en-US'), 'zh-CN');
  const parts = question({
    type: 'multipart',
    stem: '![图一](asset://graph)',
    parts: [
      {
        label: 'a',
        content: { type: 'fill_blank', stemTemplate: 'Find the slope at $x=2$. {{value}}' },
      },
      { label: 'b', content: { type: 'code', stem: '完成下面的函数。' } },
    ],
  });
  assert.equal(problemDisplayLanguage(parts, 'zh-CN'), 'en-US');
  assert.equal(
    problemDisplayLanguage(
      question({
        type: 'short_answer',
        stem: 'Evaluate the expression.\n```python\n# 中文注释不属于英文题面。\n```',
      }),
      'zh-CN',
    ),
    'en-US',
  );
});

test('translated Word blanks keep their IDs and localize only known control labels', () => {
  const labels = [
    'Line number',
    'Corrected line of Python',
    'Step letters in order',
    'Stage 4',
    'Initial value',
    'Part 2 — Line number',
    'Part 2 — Corrected statement',
    'Part 2 — print("Line number")',
    'Stage 1 + Stage 2',
  ];
  const blanks = labels.map((placeholder, i) => ({ id: 'b' + i, placeholder, answerKind: 'text' }));
  const template = blanks.map(({ id }) => '{{' + id + '}}').join(' ');
  const content = {
    type: 'fill_blank',
    stemTemplate: 'Complete: ' + template,
    blanks,
    translations: { 'zh-CN': { stemTemplate: '填写：' + template } },
  };
  const source = question({ type: 'multipart', stem: 'Task', parts: [{ label: 'a', content }] });
  const before = structuredClone(source);
  const zh = localizeProblem(source, 'zh-CN').publicContent.parts[0].content;
  const expected = [
    '行号',
    '修改后的 Python 代码行',
    '按顺序填写步骤字母',
    '第 4 阶段',
    '初始值',
    '第 2 部分 — 行号',
    '第 2 部分 — 修改后的语句',
    labels[7],
    labels[8],
  ];
  assert.equal(zh.stemTemplate, '填写：' + template);
  assert.deepEqual(
    zh.blanks,
    blanks.map((b, i) => ({ ...b, placeholder: expected[i] })),
  );
  assert.deepEqual(localizeProblem(source, 'en-US').publicContent.parts[0].content, content);
  assert.deepEqual(source, before);
  const catalogOnly = question({ ...content, translations: { 'zh-CN': { chapterName: '编程' } } });
  assert.deepEqual(localizeProblem(catalogOnly, 'zh-CN').publicContent.blanks, blanks);
});

test('Chinese occupancy labels leave given tuples, code, percentages and answers intact', () => {
  const target = '(20, 5), (60, n) — target 62.5%';
  const content = {
    type: 'table',
    stem: 'Compare visits.',
    columns: [
      { id: 'visits', role: 'given', header: 'Visits', cellKind: 'text' },
      { id: 'code', role: 'given', header: 'Code', cellKind: 'code' },
      { id: 'answer', role: 'answer', header: 'Flag', cellKind: 'text' },
    ],
    rows: [
      { id: 'a', cells: { visits: target, code: target, answer: target } },
      { id: 'b', cells: { visits: '(10, 9), (10, n) — target 50%' } },
      { id: 'c', cells: { visits: 'print("target 50%")' } },
      { id: 'd', cells: { visits: target } },
    ],
    translations: {
      'zh-CN': {
        stem: '比较各班次。',
        tableColumns: [{ id: 'visits', header: '班次' }],
        tableCells: [
          { rowId: 'c', colId: 'visits', value: 'unsafe' },
          { rowId: 'd', colId: 'visits', value: '(0, 0), (0, n) — 目标 0%' },
          { rowId: 'a', colId: 'answer', value: 'unsafe' },
        ],
      },
    },
  };
  const source = question(content);
  const before = structuredClone(source);
  const zh = localizeProblem(source, 'zh-CN').publicContent;
  assert.equal(zh.columns[0].header, '班次');
  assert.deepEqual(zh.rows[0].cells, {
    visits: '(20, 5), (60, n) — 目标 62.5%',
    code: target,
    answer: target,
  });
  assert.equal(zh.rows[1].cells.visits, '(10, 9), (10, n) — 目标 50%');
  assert.deepEqual(zh.rows.slice(2), content.rows.slice(2));
  assert.deepEqual(localizeProblem(source, 'en-US').publicContent, content);
  assert.deepEqual(source, before);
});

test('a language choice survives ambiguous, numeric and programming tasks', () => {
  for (const content of [
    { type: 'code', stem: 'Write the body of this function.' },
    { type: 'calculation', stem: '$\\lim_{x\\to 0}\\frac{\\sin x}{x}$' },
    { type: 'fill_blank', stemTemplate: '{{x}} + {{y}}' },
    { type: 'short_answer', stem: '求价格 / Find the price' },
    { type: 'short_answer', stem: '`print("hello world")`' },
  ])
    for (const requested of ['zh-CN', 'en-US'])
      assert.equal(problemDisplayLanguage(question(content), requested), requested);
});

test('a translated part and English blank synonym leave the source answer key unchanged', () => {
  const source = question({ type: 'multipart', stem: 'Two questions.' });
  const blank = {
    type: 'fill_blank',
    blanks: [{ id: 'b', acceptedAnswers: ['是', 'yes', '是的'] }],
    referenceAnswer: '是',
    presentation: { 'en-US': { referenceAnswer: 'Yes' } },
  };
  source.grading = {
    type: 'multipart',
    parts: [
      { label: 'a', grading: blank },
      { label: 'b', grading: { type: 'code', analysis: '不改' } },
    ],
  };
  const view = localizeProblem(source, 'en-US').grading.parts;
  assert.equal(view[0].grading.referenceAnswer, 'Yes');
  assert.equal(view[0].grading.blanks[0].acceptedAnswers[0], 'yes');
  assert.equal(view[1].grading.analysis, '不改');
  assert.equal(blank.blanks[0].acceptedAnswers[0], '是');
  assert.equal(localizeProblem(source, 'zh-CN').grading.parts[0].grading.referenceAnswer, '是');
});

test('numbered translations must match both the source chapter and its teaching position', () => {
  const p = {
    ...question({
      type: 'choice',
      stem: 'Choose one.',
      translations: {
        'zh-CN': { chapterName: '08 - 列表循环' },
        'en-US': { chapterName: '08 - Iterating over Lists' },
      },
    }),
    chapterName: '08 - 列表循环',
    chapterId: 'chapter-8',
  };
  assert.equal(hasBilingualProblem(p), false);
  assert.equal(localizeProblem(p, 'en-US').chapterName, '08 - Iterating over Lists');
  assert.equal(localizeProblem(p, 'zh-CN').chapterName, p.chapterName);
  const moved = { ...p, chapterName: '08 - 新章节' };
  assert.equal(localizeProblem(moved, 'en-US').chapterName, moved.chapterName);
  p.publicContent.translations['en-US'].chapterName = '07 - Previous chapter';
  assert.equal(localizeProblem(p, 'en-US').chapterName, p.chapterName);
});
