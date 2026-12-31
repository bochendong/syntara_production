import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { extensions } = createRequire(import.meta.url);
const {
  BankReader,
  HandoutResponse,
  BlankEquationTools,
  WordRibbonFrame,
  HandwritingPanel,
  usePaperInk,
  AnswerHeading,
  hasWordReference,
  WordAttemptPicker,
  AnswerReview,
  wordReviewPanels,
  ReviewViews,
} = (() => {
  const saved = { ...extensions };
  try {
    for (const key of ['.css', '.webp']) extensions[key] = () => {};
    return {
      HandwritingPanel: load(
        '../../apps/native/src/components/problem-bank/handwriting-answer-input.tsx',
      ).HandwritingPanel,
      usePaperInk: load('../../apps/native/src/components/PaperInk.tsx').usePaperInk,
      BankReader: load('../../apps/native/src/components/problem-bank/BankReader.tsx').default,
      ...load('../../apps/native/src/components/handout/AnswerHeading.tsx'),
      ...load('../../apps/native/src/components/handout/HandoutResponse.tsx'),
      WordRibbonFrame: load('../../apps/native/src/components/WordRibbonHeader.tsx')
        .WordRibbonFrame,
      BlankEquationTools: load('../../apps/native/src/components/WordEquation.tsx')
        .BlankEquationTools,
      ...load('../../apps/native/src/components/handout/ReviewViews.tsx'),
      ...load('../../apps/native/src/components/problem-bank/WordAttemptPicker.tsx'),
      ...load('../../apps/native/src/components/problem-bank/WordReviewPanels.tsx'),
    };
  } finally {
    for (const key of ['.css', '.webp'])
      if (saved[key]) extensions[key] = saved[key];
      else delete extensions[key];
  }
})();
const { gradeLocalProblem, restoreProblemAnswer, answerHasContent } = load(
  '../../apps/native/src/data/local-problem-grading.ts',
);
const { gradeLocalPart } = load('../../apps/native/src/data/multipart-problem.ts');
const { practicePages } = load('../../apps/native/src/data/handout-layout.ts');
const { readingGrid, readingView } = load(
  '../../apps/native/src/components/handout/reading-layout.ts',
);
const { wordAttemptData } = load(
  '../../apps/native/src/components/problem-bank/word-attempt-data.ts',
);
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');

test('Word notes, handwriting notebooks and bank sheets share one persistent drawing toolbar', () => {
  function Drawing({ document, mode }) {
    const { tools, options } = usePaperInk('Example', undefined, {
      mode,
      pen: () => {},
      ribbon: document,
      ...(document ? { word: { initial: [], note: false } } : { wordTools: true, syncInk: false }),
    });
    return createElement('div', null, document && tools, options);
  }
  const handwriting = (notebook) =>
    renderToStaticMarkup(
      createElement(HandwritingPanel, {
        notebook,
        page: { imageId: 'test', strokes: [] },
        disabled: false,
      }),
    );
  const note = handwriting(true);
  assert.match(note, /aria-label="画布视图"/);
  assert.doesNotMatch(note, /收起工具选项|展开工具选项|ink-marble-button/);
  assert.match(handwriting(false), /ink-marble-button/);
  for (const [mode, active, options] of [
    ['pen', '铅笔', '铅笔颜色预设'],
    ['marker', '荧光笔', '荧光笔颜色预设'],
    ['erase', '橡皮', '橡皮模式'],
    ['lasso', '套索', '圈住笔迹'],
  ]) {
    const sheet = renderToStaticMarkup(createElement(Drawing, { document: false, mode }));
    const doc = renderToStaticMarkup(createElement(Drawing, { document: true, mode }));
    assert.match(doc, /aria-label="保存正文和笔迹"/);
    assert.match(doc, /aria-label="完成书写"/);
    assert.doesNotMatch(sheet, /纸上书写|本机笔记|完成书写|保存正文和笔迹|ink-color-bead|钢笔/);
    for (const html of mode === 'pen' ? [doc, sheet, note] : [doc, sheet]) {
      const picker = html.match(/aria-label="绘图工具"(.*?)<\/div>/)?.[1];
      for (const label of ['铅笔', '圆珠笔', '荧光笔', '橡皮', '套索']) {
        assert.match(
          picker,
          new RegExp('aria-label="' + label + '"[^>]*aria-pressed="' + (label === active) + '"'),
        );
      }
      for (const label of ['撤销笔画', '重做笔画', '当前工具选项']) {
        assert.equal(html.split('aria-label="' + label + '"').length, 2);
      }
      assert.ok(html.includes(options), options);
    }
  }
});

function renderBankQuestion(overrides, zoom = 0, page = {}, reader = {}) {
  return renderToStaticMarkup(
    createElement(BankReader, {
      temporaryInk: true,
      zoom,
      setZoom: () => {},
      session: {},
      problem: { title: 'Example' },
      navigation: { index: 0, total: 1, renderSheet: () => null },
      ...reader,
      pages: [
        {
          draftKey: 'test-' + (overrides.number ?? 1),
          kind: 'choice',
          ...page,
          prompt: {
            course: 'CSC108',
            title: 'Practice 01',
            number: 1,
            points: 1,
            question: 'What is the type of 3.14?',
            language: 'en-US',
            ...overrides,
          },
        },
      ],
    }),
  );
}

test('handout and bank use the same Word draft, toolbar and review layout', () => {
  const draft = { kind: 'text', text: 'Show your work' };
  const store = { readDraft: () => draft, hasUnsavedDraft: () => false, attempts: () => [] };
  const handout = renderToStaticMarkup(
    createElement(HandoutResponse, {
      problem: { id: 'local', order: 1, type: 'short_answer', publicContent: {}, grading: {} },
      handout: { store },
    }),
  );
  const bank = renderBankQuestion({}, 0, { kind: 'text', written: draft, canSubmit: true });
  for (const html of [handout, bank]) {
    assert.match(html, /class="hl-response" aria-label="第 1 题作答"/);
    assert.match(html, /class="hl-unit"[^>]*data-panel="written"/);
    assert.match(html, /class="hl-box"[^>]*><div class="hl-heading">/);
    assert.match(html, /class="hl-tools".*?记录.*?重置.*?提交/s);
    assert.match(html, /class="hl-entry" data-answer-tab="简答"><div class="hl-draft">/);
    assert.equal(html.match(/class="hl-heading"/g)?.length, 1);
  }
  assert.doesNotMatch(handout, /data-fill-page-end/);
  assert.match(bank, /data-fill-page-end/);
});

test('inline Word blanks share their input and equation-tool target in both readers', () => {
  const publicContent = {
    type: 'fill_blank',
    stemTemplate: '请填空。\n- 第一项 {{first}}\n- 第二项 {{second}}',
    blanks: [{ id: 'first' }, { id: 'second' }],
  };
  const values = { first: '42', second: '' };
  const store = {
    readDraft: () => ({ kind: 'blanks', blanks: values }),
    hasUnsavedDraft: () => false,
    attempts: () => [],
  };
  const handout = renderToStaticMarkup(
    createElement(HandoutResponse, {
      problem: { id: 'blanks', order: 1, type: 'fill_blank', publicContent, grading: {} },
      handout: { store },
    }),
  );
  const bank = renderBankQuestion({ language: 'zh-CN' }, 0, {
    kind: 'blanks',
    inlineBlanks: { content: wordFieldsFor(publicContent).inline, values, onChange: () => {} },
  });
  for (const html of [handout, bank]) {
    assert.match(html, /class="hl-entry" data-answer-tab="填空"/);
    assert.match(html, /class="rr-blanks"/);
    assert.match(html, /<textarea[^>]+data-blank-id="first"[^>]*>42<\/textarea>/);
    assert.match(html, /data-blank-id="second"/);
  }
});

test('focusing an empty blank offers equations without starting an edit that blocks other parts', () => {
  const tools = renderToStaticMarkup(
    createElement(
      WordRibbonFrame,
      { as: 'div' },
      createElement(BlankEquationTools, { open: () => {} }),
    ),
  );
  assert.match(tools, /公式工具/);
  assert.doesNotMatch(tools, /\bwe-mode\b|\bwe-surface\b/);
});

const bankPaper = { width: 816, height: 1056, multiPage: true };

test('AI grading stays in the heading of the submitted Word answer only', () => {
  const render = (label, progress) =>
    renderBankQuestion(
      label ? { part: { label, prompt: 'Prove this statement.' } } : {},
      0,
      { kind: 'proof', written: { kind: 'text', text: 'My proof' }, hasKey: true },
      { busy: !!progress, submissionProgress: progress },
    );
  const parts = new Map([
    ['b', 'grading'],
    ['c', 'submitting'],
  ]);
  for (const html of [render('b', parts), render(undefined, new Map([[undefined, 'grading']]))]) {
    assert.match(html, /class="hl-box"[^>]*data-grading="true"/);
    assert.match(html, /class="hl-heading".*role="status">AI 批改中/s);
    assert.match(html, /class="hl-send" disabled/);
    assert.doesNotMatch(html, /提交中/);
  }
  assert.doesNotMatch(render('a', parts), /AI 批改中|提交中|data-grading/);
  assert.match(render('c', parts), /提交中/);
  assert.doesNotMatch(render('c', parts), /AI 批改中|data-grading/);
  assert.doesNotMatch(render('b', null), /AI 批改中|提交中|data-grading/);
});

test('the Word handwriting shortcut belongs only to the active writable bank response', () => {
  const written = { kind: 'text', text: '' };
  const render = (page = {}, reader = {}, prompt = {}) =>
    renderBankQuestion(
      prompt,
      0,
      { kind: 'text', written, ...page },
      { allowAnswerInk: true, ...reader },
    );
  const shortcut = /title="在试卷上手写作答"/;
  const proof = render();
  assert.match(proof, shortcut);
  assert.doesNotMatch(proof, /退出手写|新页面|ink-answer-editor/);
  const prompt = { part: { label: 'b', prompt: 'Prove this statement.' } };
  assert.match(render({ kind: 'proof' }, { active: 'b' }, prompt), shortcut);
  assert.doesNotMatch(render({ kind: 'proof' }, { active: 'a' }, prompt), shortcut);
  assert.doesNotMatch(render({}, { allowAnswerInk: false }), shortcut);
  for (const page of [
    { show: true },
    { kind: 'code' },
    { attachment: 'drawing' },
    { written: undefined },
  ])
    assert.doesNotMatch(render(page), shortcut);
});

test('manual zoom fits as many complete sheets as the reader can hold including their gutters', () => {
  const at = (width, zoom) => readingView(bankPaper, zoom, { width, height: 750 });
  // 12px on each side, two half-size pages and one half-size gutter.
  assert.deepEqual(at(849, 0.5), { scale: 0.5, capacity: 1 });
  assert.deepEqual(at(850, 0.5), { scale: 0.5, capacity: 2 });
  assert.deepEqual(at(850, 0.501), { scale: 0.501, capacity: 1 });
  assert.deepEqual(at(850, 0.25), { scale: 0.25, capacity: 3 });
  assert.deepEqual(at(437, 0.25), { scale: 0.25, capacity: 2 });
  assert.equal(at(1800, 0).capacity, 1);
  assert.equal(at(1800, -1).capacity, 1);
  assert.equal(
    readingView({ ...bankPaper, multiPage: false }, 0.4, { width: 1200, height: 800 }).capacity,
    1,
  );
});

test('multiple pages fit both dimensions and keep a single page at the same scale between questions', () => {
  for (const viewport of [
    { width: 524, height: 750 },
    { width: 1600, height: 500 },
  ]) {
    const { scale, capacity } = readingView(bankPaper, -2, viewport);
    const sheets = Array.from({ length: 5 }, () => ({ part: 0 }));
    const grid = readingGrid(bankPaper, sheets, capacity);
    assert.equal(grid.columns, 2);
    assert.deepEqual(grid.rows, [0, 0, 1, 1, 2]);
    assert.ok(grid.width * scale <= viewport.width - 24 + 0.001);
    assert.ok(bankPaper.height * scale <= viewport.height - 44 + 0.001);
    assert.equal(grid.cells[1].left - grid.cells[0].left, 836);
    assert.equal(grid.cells[2].top - grid.cells[0].top, 1076);
    assert.equal(grid.height, 3 * 1076 - 20);
    const single = readingGrid(bankPaper, sheets.slice(0, 1), capacity);
    assert.equal(single.width, bankPaper.width);
    assert.equal(single.height, bankPaper.height);
    assert.equal(single.columns, 1);
  }
});

test('a growing editor stays in its column without covering the next question part', () => {
  const sheets = [0, 0, 1, 2, 0, 0].map((part) => ({ part }));
  const grid = readingGrid(bankPaper, sheets, 3);
  assert.deepEqual(grid.rows, [0, 0, 1, 2, 3, 3]);
  assert.deepEqual(
    grid.cells.map(({ column }) => column),
    [0, 1, 1, 1, 0, 1],
  );
  assert.equal(grid.cells[3].top - grid.cells[1].top, 2 * 1076);
  assert.equal(grid.width, 1652);
  const narrow = readingGrid(bankPaper, sheets, 1);
  assert.deepEqual(narrow.rows, [0, 1, 2, 3, 4, 5]);
  assert.equal(narrow.height, 6 * 1076 - 20);
});

test('a new question opens at the practice zoom and retains automatic fit modes', () => {
  for (const number of [1, 2]) {
    const manual = renderBankQuestion({ number }, 1.25);
    assert.match(manual, /class="wl-pages"[^>]*zoom:1\.25;/);
    assert.match(manual, /<option value="1.25" selected="">125%<\/option>/);
  }
  assert.match(
    renderBankQuestion({ number: 2 }, -1),
    /<option value="-1" selected="">整页<\/option>/,
  );
  assert.match(
    renderBankQuestion({ number: 2 }, 0),
    /<option value="0" selected="">适合页宽<\/option>/,
  );
});

test('the bank gallery previews real Word paper and applies the saved template to the sheet', () => {
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    let saved = 'invalid';
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: (key) => (key.includes('bank-paper') ? saved : null) },
    });
    const blank = renderBankQuestion({});
    assert.match(blank, /class="bank-paper-gallery".*完全空白.*横线纸.*方格纸.*点阵纸.*更多纸面/s);
    assert.doesNotMatch(blank, /data-stationery/);
    for (saved of ['lined', 'grid', 'dots', 'columns', 'ruled', 'graph', 'cornell']) {
      const html = renderBankQuestion({});
      assert.match(html, /class="wl-pages" data-stationery=""/);
      assert.match(html, /class="wl-page-background"[^>]*><svg[^>]*viewBox="0 0 816 1056"/);
      assert.equal(html.match(/class="bank-paper-tile" aria-pressed="true"/g)?.length, 1);
      assert.match(html, /<strong>CSC108<\/strong><em>Practice 01<\/em>/);
    }
  } finally {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  }
});

test('bank prompts start at the margin below the header and show nonprinting marks by default', () => {
  const single = renderBankQuestion({});
  assert.match(single, /data-paragraph-marks="true"/);
  assert.doesNotMatch(single, /aria-label="试题段落标记"/);
  assert.match(single, /class="wl-pages"[^>]*padding:64px /);
  assert.match(single, /<strong>CSC108<\/strong><em>Practice 01<\/em>/);
  assert.match(single, /1 pt<\/small><div class="bank-stem"><div class="prose /);
  assert.match(single, /<p>What is the type of 3\.14\?<\/p>/);
  const parts = renderBankQuestion({
    title: '',
    sourceQuestion: '12',
    part: { label: 'a', prompt: 'Explain.' },
  });
  assert.doesNotMatch(parts, /<em>第 12 题|>12\.</);
  assert.match(parts, /class="bank-stem"><span>\(a\)<\/span>/);
});

test('shared control row never advertises an absent reference or analysis alone', () => {
  const problem = {
    type: 'short_answer',
    publicContent: { type: 'short_answer' },
    grading: { analysis: 'Consider both cases.' },
  };
  const markup = () =>
    renderToStaticMarkup(
      createElement(AnswerHeading, {
        show: false,
        busy: false,
        canSubmit: false,
        hasKey: hasWordReference(problem, undefined),
      }),
    );
  assert.doesNotMatch(markup(), /查看参考答案|>答案</);
  assert.match(markup(), /记录.*重置.*提交<\/button>/);
  problem.grading.referenceAnswer = '42';
  assert.match(markup(), /查看参考答案/);
  const choice = {
    type: 'choice',
    publicContent: {
      type: 'choice',
      options: [
        { id: 'a', label: 'first' },
        { id: 'b', label: 'second' },
      ],
    },
    grading: { correctOptionIds: ['unknown'] },
  };
  assert.equal(hasWordReference(choice), false);
  assert.equal(hasWordReference(choice, undefined, undefined, ['b']), true);
  const fill = {
    type: 'fill_blank',
    publicContent: {
      type: 'fill_blank',
      stemTemplate: '1+1={{n}}',
      blanks: [{ id: 'n', answerKind: 'number' }],
    },
    grading: { blanks: [{ id: 'n', acceptedAnswers: ['2'] }] },
  };
  assert.ok(hasWordReference(fill, wordFieldsFor(fill.publicContent)));
});

test('local Word answers restore an editable document and isolate multipart history', () => {
  const problem = { type: 'proof', publicContent: { type: 'proof' }, grading: {} };
  const draft = { kind: 'text', text: '$x=y$', wordDocx: 'DOCX_PACKAGE', images: [] };
  assert.deepEqual(restoreProblemAnswer(problem, draft), draft);
  const attempt = {
    answer: { kind: 'parts', parts: { a: draft, b: { text: 'next' } } },
    status: 'pending',
    score: null,
    result: { submittedLabels: ['a', 'b'] },
  };
  assert.equal(wordAttemptData(attempt, problem, 'a').answer.wordDocx, draft.wordDocx);
  assert.equal(wordAttemptData(attempt, problem, 'b').answer.wordDocx, undefined);
});

test('the last bank answer fills each sheet without changing the preset used for packing', () => {
  assert.match(renderBankQuestion({}, 0, { answerSize: 'small' }), /data-fill-page-end=""/);
  const stem = { height: 80, keep: true, page: false, lift: 0, choice: '1' };
  const box = { ...stem, keep: false, panel: 'control', height: 160, answerSize: 'small' };
  const bank = { ...box, fillPageEnd: true };
  const plan = (units) => practicePages(units, 906, 1076);
  assert.deepEqual(plan([stem, box]).heights, [80, 160]);
  for (const panel of ['control', 'written', 'program', 'memory']) {
    for (const answerSize of ['small', 'medium', 'large', 'auto']) {
      const single = plan([stem, { ...bank, panel, answerSize }]);
      assert.deepEqual(single.heights, [80, 825]);
      assert.deepEqual(single.continuations, [0]);
    }
  }
  const rows = [stem, bank, stem, bank, stem, { ...bank, height: 400 }];
  const packed = plan(rows);
  assert.deepEqual([...packed.starts], [0, 4]);
  assert.deepEqual(packed.heights, [80, 160, 80, 585, 80, 825]);
  assert.deepEqual(packed.continuations, [0, 0]);
  assert.deepEqual(plan(rows), packed);
  assert.equal(bank.height, 160);
});

test('a bank answer uses the remainder of its final continuation and never shrinks the draft', () => {
  const stem = { height: 80, keep: true, page: false, lift: 0, choice: '1' };
  const box = {
    ...stem,
    panel: 'written',
    keep: false,
    answerSize: 'small',
    fillPageEnd: true,
    reserve: 120,
  };
  const plan = (height) => practicePages([stem, { ...box, height }], 906, 1076);
  assert.deepEqual(plan(1200).continuations, [1]);
  assert.deepEqual(plan(1200).heights, [80, 1901]);
  assert.deepEqual(plan(1901.75).heights, [80, 1901.75]);
  assert.deepEqual(plan(1901.75).continuations, [1]);
});

test('short parts share paper and a growing Word answer retains its own continuations', () => {
  const stem = { height: 50, keep: true, page: false, lift: 0, choice: '1' };
  const box = { ...stem, keep: false, panel: 'control', height: 160 };
  const units = [
    stem,
    box,
    { ...stem, subquestion: true },
    box,
    { ...stem, subquestion: true },
    { ...box, panel: 'written', reserve: 140, height: 1800 },
  ];
  const layout = practicePages(units, 850, 1050);
  assert.deepEqual([...layout.starts], [0]);
  assert.deepEqual(layout.continuations, [2]);
  const next = practicePages([stem, box, stem, box], 850, 1050);
  assert.deepEqual([...next.starts], [0, 2]);
});

test('a bank sketch uses bindings and aliasing for grading in both single and multipart problems', () => {
  const memoryDiagram = {
    variables: [
      { name: 'a', reference: { blankId: 'a' } },
      { name: 'b', reference: { blankId: 'b' } },
    ],
    objects: [
      { id: 'id1', pythonType: 'list', value: ['id2'] },
      { id: 'id2', pythonType: 'int', value: '7' },
    ],
  };
  const publicContent = { type: 'fill_blank', blanks: [{ id: 'a' }, { id: 'b' }], memoryDiagram };
  const grading = {
    blanks: publicContent.blanks.map(({ id }) => ({ id, acceptedAnswers: ['id1'] })),
  };
  const problem = { type: 'fill_blank', publicContent, grading };
  const sketch = {
    frames: [],
    values: {},
    variables: [
      { name: 'b', reference: 'id90' },
      { name: 'a', reference: 'id90' },
    ],
    objects: [
      { id: 'id40', pythonType: 'int', value: '7' },
      { id: 'id90', pythonType: 'list', value: ['id40'] },
    ],
  };
  const answer = {
    kind: 'blanks',
    blanks: {},
    drawing: { free: true, sketch, layout: { o1: { x: 33, y: 12 } } },
  };
  assert.ok(answerHasContent(answer));
  assert.deepEqual(restoreProblemAnswer(problem, answer), answer);
  assert.equal(gradeLocalProblem(problem, answer).score, 1);
  assert.equal(
    gradeLocalPart(problem, { type: 'fill_blank', content: publicContent, grading }, answer).score,
    1,
  );
  sketch.variables[0].reference = 'id91';
  sketch.objects.push({ id: 'id91', pythonType: 'list', value: ['id40'] });
  assert.equal(gradeLocalProblem(problem, answer).score, 0);
  assert.equal(gradeLocalProblem(problem, { kind: 'blanks', blanks: { a: 'id1' } }).score, 0.5);
});

test('the answer and its analysis share a single inline body, with no empty second panel', () => {
  const display = (analysis) => {
    const problem = {
      type: 'short_answer',
      publicContent: { type: 'short_answer' },
      grading: { referenceAnswer: 'reference', analysis },
    };
    const panels = wordReviewPanels({ problem, locale: 'zh-CN' });
    return renderToStaticMarkup(createElement(AnswerReview, panels));
  };
  const html = display('why');
  assert.equal(html.match(/class="word-response-body"/g)?.length, 1);
  assert.match(html, /reference.*hl-review-detail.*解析.*why/s);
  assert.doesNotMatch(html, /data-unit|hl-secondary|<dialog/);
  assert.doesNotMatch(display(''), /hl-review-detail|暂无解析/);
});

test('handouts and bank questions keep the reference, analysis and every attempt in place', () => {
  const problem = {
    type: 'short_answer',
    publicContent: { type: 'short_answer' },
    grading: { referenceAnswer: 'solution-text', analysis: 'analysis-text' },
  };
  const records = ['recent', 'older'].map((id) => ({
    id,
    answer: { kind: 'text', text: id + '-text' },
    kind: 'submit',
    status: 'passed',
    score: 1,
    result: { feedback: id + '-feedback' },
  }));
  const render = (mode, selected, reference = true) =>
    renderToStaticMarkup(
      createElement(ReviewViews, {
        options: { problem, locale: 'zh-CN' },
        records,
        reference,
        mode,
        selected,
      }),
    )
      .split('<div class="hl-review"')
      .slice(1);
  const initial = render('answer');
  assert.equal(initial.length, 3);
  assert.match(initial[0], /solution-text.*analysis-text/s);
  assert.match(initial[1], /recent-text.*recent-feedback/s);
  assert.match(initial[2], /older-text.*older-feedback/s);
  for (const [mode, selected, active] of [
    ['answer', undefined, -1],
    ['solution', undefined, 0],
    ['history', 'recent', 1],
    ['history', 'older', 2],
  ]) {
    const views = render(mode, selected);
    assert.equal(views.length, initial.length);
    views.forEach((view, index) => {
      assert.equal(view.startsWith(' inert=""'), index !== active);
      assert.equal(view.replace(/^ inert=""/, ''), initial[index].replace(/^ inert=""/, ''));
    });
  }
  assert.deepEqual(render('answer', undefined, false), initial.slice(1));
});

test('the bank keeps the draft, explanation and all attempts in one grid cell while switching views', () => {
  const problem = {
    type: 'choice',
    publicContent: {
      type: 'choice',
      options: [
        { id: 'A', label: 'int' },
        { id: 'B', label: 'float' },
      ],
    },
    grading: { correctOptionIds: ['B'], analysis: 'full-explanation' },
  };
  const records = ['newest', 'earlier'].map((id, i) => ({
    id,
    answer: { kind: 'choice', selectedOptionIds: [i ? 'A' : 'B'] },
    kind: 'submit',
    status: 'passed',
    score: 1,
    result: { feedback: id + '-feedback' },
  }));
  const render = (mode, selected) => {
    const html = renderBankQuestion({}, 0, {
      show: mode !== 'answer',
      response: 'draft-choices',
      hasKey: true,
      reviews: createElement(ReviewViews, {
        options: { problem, locale: 'zh-CN' },
        records,
        reference: true,
        mode,
        selected,
      }),
    });
    return html.split('<div class="hl-entry"')[1];
  };
  const draft = render('answer');
  assert.match(
    draft,
    /hl-draft.*draft-choices.*full-explanation.*newest-feedback.*earlier-feedback/s,
  );
  assert.equal(draft.match(/class="hl-review" inert=""/g)?.length, 3);
  const content = (html) => html.replaceAll(' inert=""', '');
  for (const html of [
    render('solution'),
    render('history', 'newest'),
    render('history', 'earlier'),
    render('history', 'unavailable'),
    render('answer', 'earlier'),
  ]) {
    assert.equal(content(html), content(draft));
  }
});

test('first solution view replaces the invisible sizing copy with the same saved snapshot only in answered parts', () => {
  const { problemLearningAttempt, problemLearningArchive } = load(
    '../../apps/native/src/data/problem-learning-snapshot.ts',
  );
  const problem = {
    id: 'question',
    type: 'short_answer',
    title: 'test',
    tags: [],
    publicContent: { type: 'short_answer' },
    grading: {},
  };
  const input = {
    problem,
    event: 'solution_viewed',
    progress: null,
    id: 'sizing',
    at: 0,
    answer: { kind: 'parts', parts: { a: { text: 'current work' } } },
  };
  const pendingSnapshot = problemLearningAttempt(input);
  const render = (partLabel, props) =>
    renderToStaticMarkup(
      createElement(ReviewViews, {
        options: { problem, locale: 'zh-CN', partLabel },
        reference: false,
        records: [],
        mode: 'answer',
        ...props,
      }),
    );
  const before = render('a', { pendingSnapshot });
  assert.match(before, /hl-review" inert="".*current work.*快照.*未评分/s);
  assert.equal(render('b', { pendingSnapshot }), '');
  assert.equal(render('a', { pendingSnapshot, mode: 'history', selected: 'sizing' }), before);
  const { attempt } = problemLearningArchive({ ...input, id: 'saved', at: 123 });
  assert.equal(render('a', { records: [attempt], mode: 'solution' }), before);
  assert.doesNotMatch(
    render('a', { records: [attempt], mode: 'history', selected: attempt.id }),
    / inert=""/,
  );
});

test('code tests toggle in the answer heading before the review controls, not in the ribbon', () => {
  for (const active of [false, true]) {
    const html = renderBankQuestion({ part: { label: 'f', prompt: 'Complete the function.' } }, 0, {
      kind: 'code',
      hasKey: true,
      tests: { active, toggle() {} },
    });
    const [ribbon, answer] = html.split('class="hl-heading"');
    assert.doesNotMatch(ribbon, />测试<\/button>/);
    assert.match(
      answer,
      /小问操作.*测试<\/button>.*答案<\/button>.*记录<\/button>.*重置<\/button>.*提交<\/button>/s,
    );
    assert.ok(answer.includes('aria-pressed="' + active + '"'));
  }
});

test('the same answer and history controls stay in place and indicate the active view', () => {
  for (const mode of ['draft', 'solution', 'history']) {
    const html = renderToStaticMarkup(
      createElement(AnswerHeading, {
        show: mode !== 'draft',
        hasKey: true,
        canSubmit: true,
        history: mode === 'history' && createElement('span', null, '暂无作答记录'),
      }),
    );
    const controls = Array.from(
      html.matchAll(/<button([^>]*)>(.*?)<\/button>/gs),
      ([, attrs, body]) => [
        body.replace(/<[^>]*>/g, '').trim(),
        attrs.includes('disabled'),
        attrs.match(/aria-pressed="(true|false)"/)?.[1],
      ],
    );
    assert.deepEqual(controls, [
      ['答案', false, String(mode === 'solution')],
      ['记录', false, String(mode === 'history')],
      ['重置', mode !== 'draft', undefined],
      ['提交', mode !== 'draft', undefined],
    ]);
    assert.doesNotMatch(html, /返回作答|hl-return/);
  }
});

test('history uses an in-frame selector and stays toggleable without records or a reference', () => {
  const records = ['newer', 'older'].map((id, i) => ({
    id,
    createdAt: 2000 - i,
    status: 'passed',
    score: 1,
  }));
  const display = (rows, hasKey) =>
    renderToStaticMarkup(
      createElement(AnswerHeading, {
        show: true,
        hasKey,
        history: createElement(WordAttemptPicker, {
          inline: true,
          records: rows,
          selected: rows.at(-1)?.id,
          select: () => {},
        }),
      }),
    );
  const html = display(records, true);
  assert.match(
    html,
    /作答记录.*较新记录.*<select.*value="older" selected.*较早记录.*查看参考答案.*收起记录/s,
  );
  assert.doesNotMatch(html, /wa-entries|<dialog|退出记录|返回作答/);
  const empty = display([], false);
  assert.match(empty, /暂无作答记录.*收起记录.*aria-pressed="true".*记录<\/button>/s);
  assert.doesNotMatch(empty, /<select|查看参考答案|>答案</);
});

test('reviewing a written answer keeps the same frame edge and leaves the next sheet in place', () => {
  const stem = { height: 83.25, keep: true, page: false, lift: 0, choice: '1' };
  const layout = (height) =>
    practicePages(
      [
        stem,
        { ...stem, keep: false, panel: 'written', reserve: 156, height },
        { ...stem, subquestion: true },
        { ...stem, keep: false, panel: 'control', height: 205 },
      ],
      880,
      1076,
    );
  const base = layout(156);
  for (const h of [269.17, 332.9]) {
    const review = layout(h);
    assert.equal(review.heights[1], base.heights[1]);
    assert.deepEqual([...review.starts], [0, 2]);
    assert.deepEqual(review.continuations, [0, 0]);
  }
  assert.deepEqual(layout(1250).continuations, [1, 0]);
});

test('the reference and previous memory answers use the same read-only stack and objects on paper', () => {
  const problem = {
    type: 'fill_blank',
    publicContent: {
      type: 'fill_blank',
      blanks: [{ id: 'ref' }],
      memoryDiagram: {
        variables: [{ name: 'a', reference: { blankId: 'ref' } }],
        objects: [{ id: 'id1', pythonType: 'int', value: '7' }],
      },
    },
    grading: { blanks: [{ id: 'ref', acceptedAnswers: ['id1'] }], analysis: 'one integer' },
  };
  const display = (replay) =>
    renderToStaticMarkup(
      createElement(AnswerReview, wordReviewPanels({ problem, locale: 'zh-CN', replay })),
    );
  const reference = display();
  const attempt = display({
    id: 'attempt',
    status: 'failed',
    score: 0,
    answer: { kind: 'blanks', blanks: { ref: 'id7' } },
    result: { cells: [{ key: 'ref', correct: false }], feedback: 'try again' },
  });
  for (const html of [reference, attempt]) {
    assert.match(html, /data-static="true".*mc-stack.*mc-heap/s);
    assert.doesNotMatch(html, /mc-palette|memory-model-value|<input|<button|<select/);
  }
  assert.match(reference, /one integer/);
  assert.match(attempt, /data-mark="false"[^>]*>id7</);
  assert.match(attempt, /try again/);
  assert.doesNotMatch(attempt, /one integer/);
});

test('a student submission keeps the editable draft and marks the selected option on the paper', () => {
  const problem = {
    type: 'choice',
    publicContent: {
      type: 'choice',
      options: [
        { id: 'B', label: 'Even' },
        { id: 'C', label: 'All' },
      ],
    },
    grading: { correctOptionIds: ['C'] },
  };
  const attempt = {
    id: 'current',
    kind: 'submit',
    status: 'failed',
    score: 0,
    answer: { kind: 'choice', selectedOptionIds: ['B'] },
    result: { feedback: '选项不正确。' },
  };
  const html = renderBankQuestion({}, 0, {
    show: true,
    result: { score: 0, status: 'failed', justSubmitted: true },
    response: 'original draft',
    reviews: createElement(ReviewViews, {
      options: { problem, locale: 'zh-CN', showPercentage: false },
      reference: false,
      records: [attempt],
      mode: 'history',
      selected: attempt.id,
    }),
  });
  assert.match(html, /class="bank-marks" data-verdict="failed">0 \/ 1 pt</);
  assert.match(html, /class="hl-box" data-verdict="failed"/);
  assert.match(html, /你的作答.*修改作答.*hl-draft" inert="".*original draft.*hl-review">/s);
  assert.match(html, /data-mark="false" data-selected="true".*Even.*选项不正确。/s);
  assert.doesNotMatch(html, /data-mark="true"| · 0%/);
});

test('opening a graded Word table keeps feedback inside the inactive frame until layout is ready', () => {
  const html = renderBankQuestion({ question: 'Find the value.' }, 0.75, {
    kind: 'table',
    written: { kind: 'table', cells: {} },
    grid: { content: { columns: [], rows: [{ id: 'a' }, { id: 'b' }] }, cells: {} },
    submitted: { score: 1, status: 'correct', reference: false },
    show: true,
    reviews: createElement('div', { className: 'hl-review-detail' }, 'Correct result'),
  });
  assert.match(html, /Find the value\./);
  assert.match(html, /class="hl-unit" aria-busy="true"/);
  assert.match(html, /role="status">Opening table…/);
  assert.match(html, /class="bank-grid-skeleton" aria-hidden="true"><span><\/span><span><\/span>/);
  assert.match(html, /class="hl-box" inert=""[^>]*>[\s\S]*?Correct result/);
  assert.doesNotMatch(renderBankQuestion({}), /bank-grid-opening/);
});

test('Word tables keep the draft grid for reviews while dedicated table controls retain their renderer', () => {
  const content = {
    type: 'table',
    stem: 'Fill in the last column.',
    columns: [
      { id: 'op', header: 'Code', role: 'given', cellKind: 'code' },
      { id: 'arg', header: '$x^2$', role: 'given', cellKind: 'text' },
      { id: 'value', header: 'Result', role: 'answer', cellKind: 'text' },
      { id: 'output', header: 'Output', role: 'answer', cellKind: 'output' },
    ],
    rows: [
      { id: 'a', cells: { op: 'if True:\n    print(2)', arg: '$\\frac{1}{2}$' } },
      { id: 'b', cells: { op: 'print(3)', arg: '![plot](figure)' } },
    ],
    assets: { images: [{ id: 'figure', role: 'question', src: 'data:image/png;base64,AA==' }] },
  };
  const problem = {
    type: 'table',
    publicContent: content,
    grading: { cells: [{ rowId: 'a', colId: 'value', acceptedAnswers: ['\\sqrt{8}'] }] },
  };
  const display = (replay, table = content) =>
    renderToStaticMarkup(
      createElement(
        AnswerReview,
        wordReviewPanels({
          problem: { ...problem, publicContent: table },
          fields: wordFieldsFor(table),
          locale: 'en-US',
          replay,
        }),
      ),
    );
  const attempt = {
    id: 'attempt',
    status: 'partial',
    score: 0.5,
    answer: {
      kind: 'table',
      cells: {
        'a:value': '\\sqrt{3}',
        'a:output': '$x^2$',
        'z:value': 'obsolete-cell',
        'b:value': '![ignore](https://invalid.test/stored.png)',
      },
    },
    result: {
      cells: [
        { key: 'a:value', correct: false },
        { key: 'a:output', correct: true },
        { key: 'a:op', correct: false },
        { key: 'z:value', correct: true },
      ],
    },
  };
  const fields = wordFieldsFor(content);
  const options = { problem, fields, locale: 'en-US' };
  const key = wordReviewPanels(options).solution.props.table;
  assert.equal(key.content, fields.table);
  assert.deepEqual(key.cells, { 'a:value': '\\sqrt{8}' });
  for (const replay of [
    undefined,
    attempt,
    { ...attempt, answer: { ...attempt.answer, wordDocx: 'saved' } },
  ]) {
    const html = display(replay);
    assert.match(html, /word-review-table/);
    assert.doesNotMatch(html, /native-table-answer|obsolete-cell|<input|<textarea/);
    if (!replay) continue;
    const { data, fields: original } = wordReviewPanels({ ...options, replay }).solution.props;
    assert.equal(original.table, key.content);
    assert.equal(data.answer.wordDocx, replay.answer.wordDocx);
    assert.deepEqual(original.toCells(data.answer.cells), {
      'a:value': '\\sqrt{3}',
      'a:output': '$x^2$',
      'b:value': '![ignore](https://invalid.test/stored.png)',
    });
    assert.equal(data.marks['a:value'], false);
    assert.equal(data.marks['a:output'], true);
  }
  const controls = { ...content, answerOptions: { 'a:value': ['A', 'B'] } };
  const reference = display(undefined, controls);
  assert.match(reference, /sqrt.*>8</s);
  assert.doesNotMatch(reference, /data-mark=/);
  {
    const html = display(attempt, controls);
    assert.match(html, /native-table-answer/);
    assert.match(html, /color:#0000DC[^>]*>if/);
    assert.match(html, /\n[\s\S]*color:#0369A1[^>]*>print/);
    assert.match(html, /katex.*mfrac.*sqrt.*>3</s);
    assert.match(html, /data:image\/png;base64,AA==.*alt="plot"/);
    assert.match(html, /<pre data-code="console"[^>]*>\$x\^2\$<\/pre>/);
    assert.equal(html.match(/data-mark="true"/g)?.length, 1);
    assert.equal(html.match(/data-mark="false"/g)?.length, 1);
    assert.doesNotMatch(
      html,
      />8<|a:value|obsolete-cell|<img[^>]*invalid\.test|<(textarea|button|select|input)/,
    );
  }
});

test('a matching short-answer matrix reuses Word for both reviews without dropping unrelated prose', () => {
  const { writtenGrid, writtenGridText } = load(
    '../../apps/native/src/components/problem-bank/written-grid.ts',
  );
  const publicContent = {
    type: 'short_answer',
    stem: 'Payoffs.\n| A / B | C | D |\n| --- | --- | --- |\n| E | 待填写 | 待填写 |\n| F | 待填写 | 待填写 |',
  };
  const matrix = writtenGrid(publicContent);
  const text = writtenGridText(matrix.table, { '1:c1': '(3,4)', '2:c2': '(1,2)' });
  const problem = { type: 'short_answer', publicContent, grading: { referenceAnswer: text } };
  const display = (value) =>
    renderToStaticMarkup(
      createElement(
        AnswerReview,
        wordReviewPanels({
          problem,
          matrix,
          locale: 'en-US',
          replay: value && {
            id: 'saved',
            status: 'pending',
            answer: { kind: 'text', text: value },
          },
        }),
      ),
    );
  assert.match(display(), /word-review-table/);
  assert.match(display(text), /word-review-table/);
  assert.match(display('Saved in prose'), /Saved in prose/);
});

test('shell examples stay in the prompt and use ordinary Word cells, including runtime', () => {
  for (const rows of [
    ['true', 'false'],
    ['list', 'call'],
    ['first', 'second'],
    ['expression', 'result'],
  ]) {
    const ids = [...rows, 'runtime'];
    const keys = ids.map((id) => id + ':ans');
    const values = Object.fromEntries(keys.map((key, i) => [key, ['3', '1', 'quadratic'][i]]));
    const stem =
      '```python\ndef f(xs):\n    return xs[-1]\n```\n\n```python\n>>> f([1, ____])\n____\n```\n\nconstant, linear, quadratic, other';
    const table = {
      type: 'table',
      stem,
      quickAnswers: ['constant', 'linear', 'quadratic', 'other'],
      columns: [
        { id: 'task', role: 'given', header: 'Prompt', cellKind: 'text' },
        { id: 'ans', role: 'answer', header: 'Answer', cellKind: 'text' },
      ],
      rows: ids.map((id) => ({ id, cells: { task: id } })),
    };
    for (const locale of ['zh-CN', 'en-US']) {
      const fields = wordFieldsFor(table, locale);
      assert.equal(fields.kind, 'table');
      assert.equal(fields.prompt, stem);
      assert.deepEqual(fields.toCells(values), values);
      assert.deepEqual(fields.fromCells(values), values);
    }
  }
});

test('test-design records replay both assertions and saved tuples without raw storage keys', () => {
  const problem = {
    id: 'cmx6sxmnf00lqph01oqn557e3',
    type: 'table',
    publicContent: { type: 'table', tablePracticeMode: 'python_test_design' },
    grading: {
      type: 'table',
      cells: ['given', 'pass', 'fail'].map((rowId) => ({
        rowId,
        colId: 'ans',
        matcher: 'run_check',
      })),
    },
  };
  const cells = {
    'given:ans': '[2]',
    'pass:ans': '([3],1,4,[3],[3])',
    'fail:ans': 'assert get_in_betweens([1],1,4)==[1]',
    'unknown:ans': 'obsolete',
  };
  const replay = {
    id: 'history',
    status: 'partial',
    score: 2 / 3,
    answer: { kind: 'table', cells },
    result: { cells: Object.keys(cells).map((key) => ({ key, correct: key !== 'fail:ans' })) },
  };
  for (const locale of ['en-US', 'zh-CN']) {
    const html = renderToStaticMarkup(
      createElement(AnswerReview, wordReviewPanels({ problem, locale, replay })),
    );
    assert.match(
      html,
      locale === 'en-US' ? /Actual result of the given call/ : /给定用例的实际返回值/,
    );
    assert.equal(html.match(/class="word-answer-code"/g)?.length, 3);
    assert.match(html, /color:#0000DC[^>]*>assert/);
    assert.match(html.replace(/<[^>]*>/g, ''), /\(\[3\],1,4,\[3\],\[3\]\)/);
    assert.equal(html.match(/data-mark="true"/g)?.length, 2);
    assert.equal(html.match(/data-mark="false"/g)?.length, 1);
    assert.doesNotMatch(html, /:ans|obsolete|<textarea/);
  }
});
