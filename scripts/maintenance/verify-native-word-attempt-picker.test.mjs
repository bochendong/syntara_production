import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createElement, useContext } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' }, fsCache: false });
const { RibbonExtension } = load(
  '../../apps/native/src/components/word-editor/ribbon-extension.ts',
);
function readComponents() {
  const { extensions } = createRequire(import.meta.url);
  const css = extensions['.css'];
  try {
    extensions['.css'] = () => {};
    return {
      ...load('../../apps/native/src/components/problem-bank/WordAttemptPicker.tsx'),
      ...load('../../apps/native/src/components/problem-bank/WordSolutionTools.tsx'),
      ...load('../../apps/native/src/components/problem-bank/PracticeRibbon.tsx'),
    };
  } finally {
    if (css) extensions['.css'] = css;
    else delete extensions['.css'];
  }
}
const { WordAttemptPicker, PracticeRibbon, WordSolutionTools, jumpToWordSolution } =
  readComponents();
const example = { id: 'example', createdAt: 0, score: 1, status: 'passed' };
const records = [
  { ...example, id: 'reset', result: { event: 'answer_reset' } },
  { ...example, id: 'mine', score: 0.5, status: 'partial' },
  example,
];
function render(overrides = {}, reference = false) {
  function Editor() {
    const ribbon = useContext(RibbonExtension);
    assert.deepEqual(ribbon.tabs, ['试题']);
    assert.ok(!ribbon.file && !ribbon.layout);
    return ribbon.tools('试题', () => {}, '缩放');
  }
  const reviewTools = createElement(WordAttemptPicker, {
    records,
    visibleCount: 20,
    selected: 'mine',
    exampleCount: 1,
    ...overrides,
  });
  return renderToStaticMarkup(
    createElement(
      PracticeRibbon,
      {
        position: 3,
        total: 14,
        paper: true,
        history: !reference,
        reviewTools: reference
          ? createElement(WordSolutionTools, { sheet: { current: null } })
          : reviewTools,
        answerTools: '重置、答案',
        submit: '提交本题',
        questionTools: '清除选择',
        download: '试题下载',
      },
      createElement(Editor),
    ),
  );
}
test('solution review replaces editing commands and keeps a single exit and page controls', () => {
  const html = render({}, true);
  assert.equal(html.match(/>退出答案<\/button>/g)?.length, 1);
  assert.match(html, /参考答案<\/button>/);
  assert.match(html, /解析<\/button>/);
  assert.match(html, /缩放/);
  assert.doesNotMatch(html, /提交本题|重置、答案|清除选择|下一题|试题下载|退出记录|示例 #/);
});
test('code review keeps the reference and exit commands but has no explanation command', () => {
  const html = renderToStaticMarkup(
    createElement(WordSolutionTools, { sheet: { current: null }, code: true }),
  );
  assert.match(html, /退出答案/);
  assert.match(html, /参考答案/);
  assert.doesNotMatch(html, /解析/);
});
test('jumping between the answer and explanation targets the visible part and never focuses an editor', (t) => {
  const previous = globalThis.CSS;
  globalThis.CSS = { escape: (s) => s };
  t.after(() => {
    if (previous) globalThis.CSS = previous;
    else delete globalThis.CSS;
  });
  const visited = [];
  const part = (label, top, bottom) => ({
    dataset: { part: label },
    offsetHeight: bottom - top,
    scrollIntoView: () => visited.push([label, 'page']),
    getBoundingClientRect: () => ({ top, bottom }),
    querySelector: (selector) => ({
      scrollTo: () => {},
      querySelector: () => null,
      scrollIntoView: () => visited.push([label, selector]),
    }),
  });
  const a = part('a', -600, 120),
    b = part('b', 140, 860);
  const flow = {
    clientHeight: 680,
    getBoundingClientRect: () => ({ top: 100, bottom: 780 }),
    querySelectorAll: () => [a, b],
  };
  const sheet = {
    querySelector: (selector) =>
      selector === '.exam-word-flow' ? flow : selector === '[data-part="b"]' ? b : a,
  };
  jumpToWordSolution(sheet, 'answer');
  jumpToWordSolution(sheet, 'explanation');
  assert.deepEqual(visited, [
    ['b', '.word-solution-cell'],
    ['b', '.exam-explanation'],
  ]);
  flow.clientHeight = 850;
  jumpToWordSolution(sheet, 'explanation');
  assert.deepEqual(visited.at(-1), ['b', 'page']);
});
test('read-only replay replaces question actions and keeps snapshots separate from graded attempts and examples', () => {
  const html = render();
  assert.equal(html.match(/aria-pressed="true"/g)?.length, 1);
  assert.match(html, /aria-pressed="true" data-grade="partial" title="#1 · 部分正确 50%/);
  assert.match(html, /重置后 · 未评分/);
  assert.match(html, /示例 #1 · 正确 100%/);
  assert.match(html, /退出记录/);
  assert.doesNotMatch(html, /提交本题|重置、答案|清除选择|下一题|试题下载/);
});
test('empty, failed and paged history retain a way back to the working sheet', () => {
  for (const [overrides, message] of [
    [{ records: [], exampleCount: 0 }, '还没有作答记录'],
    [{ records: [], exampleCount: 0, syncing: true }, '正在同步记录'],
    [{ error: '同步失败' }, '重试'],
    [{ hasMore: true, visibleCount: 2 }, '加载更早记录'],
  ]) {
    const html = render(overrides);
    assert.ok(html.includes(message));
    assert.ok(html.includes('退出记录'));
  }
  const html = render({ visibleCount: 1, selected: 'example' });
  assert.match(html, /aria-pressed="true" data-grade="passed" title="示例 #1/);
});
