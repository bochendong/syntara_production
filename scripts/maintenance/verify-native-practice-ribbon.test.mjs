import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createElement, useContext } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' }, fsCache: false });
const { ExamSection, RibbonExtension } = load(
  '../../apps/native/src/components/word-editor/ribbon-extension.ts',
);
const { default: ExamPageTools } = load(
  '../../apps/native/src/components/word-editor/ExamPageTools.tsx',
);
function loadRibbon() {
  // Only stub CSS while importing the component in Node.
  const { extensions } = createRequire(import.meta.url);
  const css = extensions['.css'];
  try {
    extensions['.css'] = () => {};
    return load('../../apps/native/src/components/problem-bank/PracticeRibbon.tsx');
  } finally {
    if (css) extensions['.css'] = css;
    else delete extensions['.css'];
  }
}
const { PracticeRibbon } = loadRibbon();
const props = {
  position: 3,
  total: 14,
  passed: 2,
  paper: true,
  answerTools: '重置、答案',
  classroom: '课堂操作',
  download: '试题下载',
  submit: '提交本题',
  renderSheet: () => '选择题号',
};

test('the question tab owns the page commands without duplicating the Word ribbon', () => {
  function Editor({ tab }) {
    const ribbon = useContext(RibbonExtension);
    assert.deepEqual(ribbon.tabs, ['试题', '答题卡', '课堂']);
    if (tab === '文件') return ribbon.file;
    return ribbon.tools(
      tab,
      () => {},
      createElement(ExamPageTools, { canvas: { current: null }, percent: 100 }, ribbon.layout),
    );
  }
  for (const [tab, command] of Object.entries({
    试题: '重置、答案',
    答题卡: '选择题号',
    课堂: '课堂操作',
    文件: '试题下载',
  })) {
    const html = renderToStaticMarkup(
      createElement(PracticeRibbon, props, createElement(Editor, { tab })),
    );
    // This stub only renders commands. A second ribbon from the outer
    // practice shell would appear here even before Word mounts its tabs.
    assert.doesNotMatch(html, /class="wr-(?:tabs|strip)"/);
    assert.ok(html.includes(command));
    const [header, strip] = html.split('</header>');
    assert.match(header, /第 3 题，共 14 题/);
    for (const text of [
      '重置、答案',
      '记录',
      '上一题',
      '下一题',
      '提交本题',
      '单页',
      '多页',
      '缩放',
    ]) {
      assert.ok(!header.includes(text));
      assert.equal(strip.includes(text), tab === '试题');
    }
  }
});

test('page buttons follow navigation and reflect the shared exam mode', () => {
  function Editor() {
    return useContext(RibbonExtension).tools(
      '试题',
      () => {},
      createElement(ExamPageTools, { canvas: { current: null }, percent: 55 }),
    );
  }
  for (const view of [null, 'width', 'page', 'multiple']) {
    const html = renderToStaticMarkup(
      createElement(
        PracticeRibbon,
        { ...props, questionTools: '清除选择' },
        createElement(ExamSection.Provider, { value: view && { view } }, createElement(Editor)),
      ),
    );
    assert.match(html, /下一题.*单页.*多页.*清除选择/);
    const buttons = [
      ...html.matchAll(/<button ([^>]*)>(?:(?!<\/button>).)*(单页|多页)<\/button>/g),
    ];
    assert.equal(buttons.length, 2);
    for (const [, attrs, label] of buttons) {
      const selected = view === (label === '单页' ? 'page' : 'multiple');
      assert.equal(attrs.includes('aria-pressed="true"'), selected);
      assert.equal(attrs.includes('disabled=""'), !view);
    }
  }
});

test('only question tools own selection and submission, input tools follow the response', () => {
  function Editor() {
    const ribbon = useContext(RibbonExtension);
    return createElement(
      'main',
      null,
      ribbon.tools('试题', () => {}),
      createElement('aside', null, ribbon.responseHome),
    );
  }
  for (const [questionTools, responseTools] of [
    ['清除选择', null],
    [null, '调试 测试 运行'],
  ]) {
    const html = renderToStaticMarkup(
      createElement(
        PracticeRibbon,
        { ...props, questionTools, responseTools },
        createElement(Editor),
      ),
    );
    const [question, input] = html.split('<aside>');
    assert.equal(question.includes('清除选择'), !!questionTools);
    assert.equal(input.includes('调试 测试 运行'), !!responseTools);
    assert.doesNotMatch(question, /调试 测试 运行/);
    assert.doesNotMatch(input, /上一题|下一题|提交|清除选择/);
    assert.match(question, /提交本题/);
  }
});

test('history keeps its label and toggles in place on the question ribbon', () => {
  function Editor() {
    return useContext(RibbonExtension).tools('试题', () => {});
  }
  for (const history of [true, false]) {
    const html = renderToStaticMarkup(
      createElement(PracticeRibbon, { ...props, history }, createElement(Editor)),
    );
    assert.match(
      html,
      new RegExp(
        'class="pp-history-button" aria-pressed="' +
          history +
          '" title="' +
          (history ? '收起' : '查看') +
          '作答记录".*记录</button>',
      ),
    );
    assert.doesNotMatch(html, /返回作答/);
  }
});

test('handwriting uses one ribbon with a persistent page host and a keyboard exit', () => {
  const html = renderToStaticMarkup(
    createElement(PracticeRibbon, {
      ...props,
      handwriting: { headerId: 'ink-pages', exit: () => {} },
    }),
  );
  assert.match(html, /data-tab="手写"/);
  assert.match(html, /退出手写/);
  assert.equal(html.split('id="ink-pages"').length, 2);
  assert.equal(html.split('class="wr-strip"').length, 2);
  assert.doesNotMatch(html, /提交本题/);
});

test('non-Word questions retain one complete practice ribbon', () => {
  const html = renderToStaticMarkup(createElement(PracticeRibbon, props));
  for (const name of ['wr-tabs', 'wr-strip'])
    assert.equal(html.split('class="' + name + '"').length, 2);
  assert.match(html, /aria-pressed="true" aria-expanded="true">试题<\/button>/);
  assert.match(html, /data-tab="试题"/);
  assert.match(html, /重置、答案/);
  assert.match(html, /记录/);
  assert.match(html, /rr-bank-sheet.*选择题号.*上一题.*下一题/);
  assert.doesNotMatch(html, />答题卡<\/button>/);
  assert.doesNotMatch(html, /视图/);
  assert.match(html, /试卷.*分栏/);
});

test('input opens Home, read-only paper returns to Question, and off-paper clicks do nothing', (t) => {
  const { practiceClickTab, paperTabAt } = load(
    '../../apps/native/src/components/word-editor/answer-hit.ts',
  );
  const { AnswerTableBlocks } = load(
    '../../apps/native/src/components/word-editor/answer-selection.ts',
  );
  const oldElement = globalThis.Element;
  globalThis.Element = class {
    closest(selector) {
      if (selector === '.word-scratch-layer' && this.scratch) return this;
      return selector === '.ts-root' && !this.outside ? this : null;
    }
  };
  t.after(() => {
    if (oldElement === undefined) delete globalThis.Element;
    else globalThis.Element = oldElement;
  });
  const target = new globalThis.Element();
  const paragraph = (blockId, top) => ({
    dataset: { blockId },
    getBoundingClientRect: () => ({ top, bottom: top + 20 }),
  });
  const cell = (id, left) => ({
    getBoundingClientRect: () => ({ left, right: left + 200, top: 320, bottom: 370 }),
    querySelector: () => paragraph(id, 325),
  });
  const page = {
    querySelector: () => null,
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: 794,
      height: 1123,
      right: 794,
      bottom: 1123,
    }),
    querySelectorAll(selector) {
      if (selector === '.ts-tchrome-cell') return [cell('given', 100), cell('answer', 300)];
      const prompt = [paragraph('stem', 80), paragraph('label', 280)];
      return selector.includes('superdoc-structured-content-block')
        ? prompt
        : [...prompt, paragraph('answer', 320)];
    },
  };
  const root = { querySelectorAll: () => [page] };
  const written = new Set(['stem', 'label']);
  const click = (clientX, clientY, locked = written, response = false, button = 0) =>
    practiceClickTab(root, { target, clientX, clientY, button }, {}, locked, response);
  assert.equal(click(150, 90), '试题');
  assert.equal(click(150, 280), '试题');
  assert.equal(click(150, 320), '开始');
  assert.equal(click(150, 600), '开始');
  target.scratch = true;
  assert.equal(click(150, 600), '试题');
  assert.equal(click(150, 600, written, true), '试题');
  target.scratch = false;
  assert.equal(click(20, 600), '试题');
  assert.equal(click(150, 1100), '试题');
  assert.equal(click(150, 600, written, false, 2), undefined);
  assert.equal(click(150, 600, new Set()), undefined);
  assert.equal(click(810, 70), undefined);
  page.querySelector = (selector) =>
    selector === '.word-answer-box'
      ? { getBoundingClientRect: () => ({ top: 266, bottom: 626, left: 96, right: 698 }) }
      : null;
  assert.equal(click(150, 290), '试题');
  assert.equal(click(150, 308), '开始');
  assert.equal(click(150, 625), '开始');
  assert.equal(click(150, 650), '试题');
  assert.equal(click(90, 450), '试题');
  assert.equal(click(150, 450, written, true), '试题');
  target.outside = true;
  assert.equal(click(150, 90), undefined);
  target.outside = false;
  const grid = new AnswerTableBlocks();
  grid.update(
    [
      { nodeId: 'stem', text: 'Question' },
      ...['given', 'answer'].map((nodeId, i) => ({
        nodeId,
        text: '',
        tableContext: { tableOrdinal: 0, rowIndex: 1, columnIndex: i + 1, rowspan: 1, colspan: 1 },
      })),
    ],
    { rows: [{}], columns: [{ role: 'given' }, { role: 'answer' }] },
  );
  assert.equal(click(450, 330, grid), '开始');
  assert.equal(click(150, 330, grid), '试题');
  assert.equal(click(450, 450, grid), '试题');
  assert.equal(click(150, 330, new Set(), true), '试题');
  // A click passed on by the equation overlay has coordinates but no DOM target.
  assert.equal(paperTabAt(root, { x: 150, y: 90 }, {}, grid), '试题');
  assert.equal(paperTabAt(root, { x: 450, y: 330 }, {}, grid), '开始');
});

test('choices keep submission visible while editable keyboard fields open Home', (t) => {
  const { practiceClickTab } = load('../../apps/native/src/components/word-editor/answer-hit.ts');
  const { codeAnswerRanges } = load('../../lib/code/edit-ranges.ts');
  const oldElement = globalThis.Element;
  const oldTextarea = globalThis.HTMLTextAreaElement;
  globalThis.Element = class {
    constructor(...matches) {
      this.matches = matches;
    }
    closest(selector) {
      return selector === '.word-response-body' ||
        this.matches.some((match) => selector.split(', ').includes(match))
        ? this
        : (this.parent?.closest(selector) ?? null);
    }
  };
  globalThis.HTMLTextAreaElement = class extends globalThis.Element {};
  t.after(() => {
    if (oldElement === undefined) delete globalThis.Element;
    else globalThis.Element = oldElement;
    if (oldTextarea === undefined) delete globalThis.HTMLTextAreaElement;
    else globalThis.HTMLTextAreaElement = oldTextarea;
  });
  const click = (target) => practiceClickTab({}, { target, button: 0 }, {}, new Set(), true);
  const choice = new globalThis.Element(
    'button',
    '.native-problem-choice',
    '.native-problem-choice:enabled',
  );
  const label = new globalThis.Element('span');
  label.parent = choice;
  assert.equal(click(choice), '试题');
  assert.equal(click(label), '试题');
  assert.equal(click(new globalThis.Element('.word-response')), '试题');
  assert.equal(click(new globalThis.Element('button')), undefined);
  for (const control of [
    'select',
    '.practice-answer-select',
    'input[type="radio"]',
    'input[type="checkbox"]',
  ])
    assert.equal(click(new globalThis.Element(control, 'input:read-write')), '试题');
  assert.equal(click(new globalThis.Element('button', '.word-blank.is-equation')), '开始');
  assert.equal(click(new globalThis.Element('textarea:read-only')), '试题');
  assert.equal(click(new globalThis.Element('input:read-write')), '开始');
  const editor = new globalThis.HTMLTextAreaElement('textarea:read-write');
  assert.equal(click(editor), '开始');
  codeAnswerRanges.set(editor, [
    { start: 15, end: 22 },
    { start: 40, end: 40 },
  ]);
  for (const [start, end, tab] of [
    [15, 15, '开始'],
    [22, 22, '开始'],
    [40, 40, '开始'],
    [10, 10, '试题'],
    [15, 23, '试题'],
  ]) {
    editor.selectionStart = start;
    editor.selectionEnd = end;
    assert.equal(click(editor), tab);
  }
});

test('question navigation respects the first and last question and pending submissions', () => {
  for (const [position, locked, previous, next] of [
    [1, false, true, false],
    [7, false, false, false],
    [14, false, false, true],
    [7, true, true, true],
  ]) {
    const html = renderToStaticMarkup(
      createElement(PracticeRibbon, { ...props, position, locked }),
    );
    for (const [label, disabled] of [
      ['上一题', previous],
      ['下一题', next],
    ]) {
      const buttons = [
        ...html.matchAll(new RegExp('<button[^>]+aria-label="' + label + '"[^>]*>', 'g')),
      ];
      assert.equal(buttons.length, 1);
      assert.equal(buttons[0][0].includes('disabled'), disabled);
    }
  }
});
