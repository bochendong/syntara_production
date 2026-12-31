import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { extensions } = createRequire(import.meta.url);
const ReaderRibbon = (() => {
  const css = extensions['.css'];
  const webp = extensions['.webp'];
  try {
    extensions['.css'] = extensions['.webp'] = () => {};
    return load('../../apps/native/src/components/ReaderRibbon.tsx').default;
  } finally {
    if (webp) extensions['.webp'] = webp;
    else delete extensions['.webp'];
    if (css) extensions['.css'] = css;
    else delete extensions['.css'];
  }
})();

function render(props = {}) {
  return renderToStaticMarkup(
    createElement(ReaderRibbon, {
      course: 'CSC148',
      header: { title: '列表与函数' },
      page: { index: 2, count: 3, scale: 0.75 },
      zoom: 0,
      problems: Array.from({ length: 3 }, () => ({ type: 'short_answer', publicContent: {} })),
      scroll: { current: null },
      notebook: { active: false },
      inkReady: true,
      ...props,
    }),
  );
}

function renderBank(zoom, page) {
  return render({
    notebook: undefined,
    navigation: { index: 0, total: 3, passed: 0, disabled: false, renderSheet: () => null },
    zoom,
    page: { index: 1, count: 4, scale: 0.4, ...page },
  });
}

test('the reader starts on answering with question, page and zoom controls in one ribbon', () => {
  const html = render();
  assert.equal(html.match(/class="wr-strip"/g)?.length, 1);
  for (const label of ['试题工具', '题目导航', '上一题', '下一题', '页面显示', '缩放和显示设置'])
    assert.ok(html.includes('aria-label="' + label + '"'), label);
  assert.match(html, /practice-ribbon reader-ribbon/);
  assert.doesNotMatch(html, /定位作答|题目操作|rr-actions|提交|答案|记录|重置/);
  assert.match(html, /75%/);
  assert.match(html, /答题卡/);
  assert.doesNotMatch(html, /打印|导出|下载|编辑|学生视角/);
});

test('plain reading, choice questions and a collapsed header keep applicable controls', () => {
  const plain = render({ problems: [] });
  assert.match(plain, /aria-label="视图工具"/);
  assert.match(plain, /跳转页码/);
  assert.match(plain, /单页/);
  assert.match(plain, /适应宽度.*专注阅读/);
  assert.doesNotMatch(plain, /定位作答|题目导航|答题卡/);
  const choice = render({ problems: [{ type: 'choice', publicContent: {} }] });
  assert.doesNotMatch(choice, /开始<\/button>/);
  assert.doesNotMatch(choice, /定位作答|题目操作|rr-actions/);
  assert.match(render({ focus: true }), /展开功能区/);
  assert.doesNotMatch(render({ focus: true }), /题目操作/);
});

test('handwriting replaces the strip and leaves a way back to the exercises', () => {
  const html = render({ writing: true, tools: createElement('button', null, '完成书写') });
  assert.match(html, /aria-label="绘图工具"/);
  assert.match(html, /完成书写/);
  assert.match(html, /试题<\/button>/);
  assert.doesNotMatch(html, /题目操作|试题工具/);
});

test('bank drawing shares the question header and leaves the strip free for the pen palette', () => {
  const html = render({
    notebook: undefined,
    navigation: { index: 0, total: 3, passed: 0, disabled: false },
    header: { actions: '问 Agent' },
    writing: true,
    tools: createElement('button', null, '完成书写'),
  });
  assert.match(html, /practice-ribbon reader-ribbon/);
  assert.match(
    html,
    /class="wr-header".*试题<.*aria-pressed="true"[^>]*>绘图<.*class="word-actions".*问 Agent.*aria-label="查找"/,
  );
  assert.doesNotMatch(html, /class="wr-strip"|完成书写|纸上书写/);
  assert.match(html, /aria-pressed="true" aria-expanded="true">绘图<\/button>/);
});

test('even a single editable memory question waits for canvas interaction', () => {
  const publicContent = {
    type: 'fill_blank',
    blanks: [{ id: 'r' }],
    memoryDiagram: {
      variables: [{ name: 'x', reference: { blankId: 'r' } }],
      objects: [{ id: 'id1', pythonType: 'int', value: '42' }],
    },
  };
  const html = render({ problems: [{ type: 'fill_blank', publicContent }] });
  assert.match(html, /aria-label="试题工具"/);
  assert.doesNotMatch(html, /rr-palette|内存图工具|data-contextual/);
  assert.doesNotMatch(html, /题目操作|rr-actions/);
  assert.match(html, /题目导航/);
  const printed = render({
    problems: [{ type: 'fill_blank', publicContent: { ...publicContent, blanks: [] } }],
  });
  assert.doesNotMatch(printed, /rr-palette/);
});

test('the handout reader keeps the counter between question buttons', () => {
  const html = render();
  const row = html.split('class="wr-strip"')[0];
  assert.match(row, /class="wr-header"><div class="wr-tabs"/);
  assert.match(row, /试题<.*绘图<.*视图<.*aria-label="查找"/);
  assert.doesNotMatch(row, /pr-bank|pr-title|pr-position|列表与函数|第 1 题/);
  assert.match(html, /上一题".*答题卡，第 1 题，共 3 题.*下一题"/);
});

test('bank navigation places previous and next after the inline answer sheet', () => {
  const { SheetCell } = load('../../apps/native/src/components/problem-bank/answer-sheet.tsx');
  const html = render({
    notebook: undefined,
    navigation: {
      index: 1,
      part: 'b',
      total: 21,
      passed: 2,
      disabled: false,
      renderSheet: () =>
        createElement(SheetCell, {
          size: 'inline',
          number: 2,
          current: true,
          status: 'passed',
          previouslyIncorrect: true,
        }),
    },
  });
  const row = html.split('class="wr-strip"')[0];
  assert.match(row, /试题<.*绘图<.*aria-label="查找"/);
  assert.doesNotMatch(row, /视图/);
  assert.match(html, /第 2 题（b），共 21 题，2 题通过/);
  assert.match(
    html,
    /页面显示.*缩放和显示设置.*rr-bank-sheet.*答题卡.*2 \/ 21 通过.*上一题".*下一题"/,
  );
  assert.doesNotMatch(html, /适应宽度|专注阅读|rr-focus/);
  assert.match(html, /第 2 题，曾经做错过，现已通过.*aria-current="true">2<\/button>/);
  assert.doesNotMatch(html, /rr-number|sheet-cell-orb/);
});

test('the bank offers one page toggle and keeps fit width in the zoom menu', () => {
  assert.doesNotMatch(render(), /多页|value="0\.(25|3|4)"/);
  const single = renderBank(0, { count: 1 });
  assert.match(
    single,
    /<button [^>]*title="单页显示完整页面" aria-pressed="false">.*单页<\/button>/,
  );
  assert.doesNotMatch(single, /多页<\/button>/);
  assert.match(single, /<option value="-2" disabled="">多页/);
  for (const [zoom, page, destination] of [
    [0, {}, '多页'],
    [-1, {}, '多页'],
    [-2, { count: 1 }, '单页'],
    [-2, { columns: 2 }, '单页'],
    [0.4, { columns: 2 }, '单页'],
    [0.75, { columns: 1 }, '多页'],
  ]) {
    const html = renderBank(zoom, page);
    assert.doesNotMatch(html, /适应宽度|专注阅读/);
    const modes = [...html.matchAll(/<button ([^>]*)>(?:(?!<\/button>).)*(单页|多页)<\/button>/g)];
    assert.equal(modes.length, 1);
    assert.equal(modes[0][2], destination);
    assert.doesNotMatch(modes[0][1], /aria-pressed="true"|disabled/);
    assert.match(
      html,
      /适合页宽<\/option>.*整页<\/option>.*多页<\/option>.*25%<\/option>.*30%<\/option>.*40%<\/option>/,
    );
    assert.ok(html.includes('<option value="' + zoom + '" selected="">'));
  }
});

test('page arrows follow rows while the picker keeps each physical page selectable', () => {
  const first = renderBank(0.4, { columns: 2, index: 2 });
  assert.match(first, /aria-label="上一页"[^>]*disabled="".*1–2 \/ 4 页/);
  assert.doesNotMatch(first, /aria-label="下一页"[^>]*disabled/);
  assert.match(first, /跳转页码.*第 1 页.*value="2" selected="">第 2 页.*第 3 页.*第 4 页/);
  const last = renderBank(-2, { columns: 2, index: 3 });
  assert.match(last, /3–4 \/ 4 页.*aria-label="下一页"[^>]*disabled/);
  assert.doesNotMatch(last, /aria-label="上一页"[^>]*disabled/);
  const continuation = renderBank(-2, { columns: 2, index: 3, rows: [0, 0, 1, 2] });
  assert.match(continuation, />3 \/ 4 页/);
  assert.doesNotMatch(continuation, /aria-label="[上下]一页"[^>]*disabled/);
});

test('loading a question or a subquestion never selects its answer field', () => {
  for (const [type, tab] of [
    ['code', '代码'],
    ['short_answer', '简答'],
    ['fill_blank', '填空'],
  ]) {
    const html = render({ problems: [{ type, publicContent: {} }] });
    assert.doesNotMatch(html, /data-contextual/);
    assert.ok(!html.includes('>' + tab + '</button>'));
  }
  assert.doesNotMatch(
    render({ problems: [{ type: 'choice', publicContent: {} }] }),
    /data-contextual/,
  );
  const mixed = render({
    problems: [
      { type: 'multipart', publicContent: { parts: [{ label: 'a', content: { type: 'code' } }] } },
    ],
  });
  assert.doesNotMatch(mixed, /data-contextual|代码<\/button>/);
});
