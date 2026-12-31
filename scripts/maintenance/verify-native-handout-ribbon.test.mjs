import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { extensions } = createRequire(import.meta.url);
const { ReaderRibbon, SheetCell } = (() => {
  const css = extensions['.css'];
  const webp = extensions['.webp'];
  try {
    extensions['.css'] = extensions['.webp'] = () => {};
    return {
      ReaderRibbon: load('../../apps/native/src/components/ReaderRibbon.tsx').default,
      SheetCell: load('../../apps/native/src/components/problem-bank/answer-sheet.tsx').SheetCell,
    };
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

test('handouts share Word Home and keep zoom, page and cloud state in the status bar', () => {
  const html = render({
    header: { active: true, syncLabel: '已同步', inkStatus: '批注实时同步中' },
  });
  const [header, bar] = html.split('<footer');
  assert.doesNotMatch(header, /缩放|适应宽度|跳转页码|已同步|批注实时同步中/);
  assert.match(
    bar,
    /预览模式.*跳转页码.*已同步 · 批注实时同步中.*缩小.*type="range".*缩放比例.*放大.*75%/,
  );
  assert.equal(html.match(/class="wr-strip"/g)?.length, 1);
  for (const label of [
    '开始工具',
    '撤销',
    '格式刷',
    '字体',
    '加粗',
    '行距',
    '段落标记',
    '缩放和显示设置',
  ])
    assert.ok(html.includes('aria-label="' + label + '"'), label);
  assert.match(html, /practice-ribbon reader-ribbon/);
  assert.doesNotMatch(html, /定位作答|题目操作|rr-actions|提交|答案|记录|重置/);
  assert.match(html, /75%/);
  assert.doesNotMatch(header, /题目导航|上一题|下一题|答题卡|页面显示|视图|专注阅读/);
  assert.match(header, /aria-label="加粗" disabled/);
  assert.doesNotMatch(html, /打印|导出|下载|编辑|学生视角/);
});

test('the status path follows the handout and keeps draft previews in the draft folder', () => {
  const location = { course: 'CSC108', name: '课堂练习.docx' };
  const published = render({ header: { active: true, location } });
  assert.match(published, /<footer.*预览模式.*>CSC108 › 讲义 › 课堂练习.docx<.*跳转页码/);
  const draft = render({ header: { active: true, location: { ...location, draft: true } } });
  assert.match(draft, /<footer.*预览模式.*>CSC108 › 讲义 › 草稿 › 课堂练习.docx</);
});

test('plain reading, choice questions and a collapsed header keep applicable controls', () => {
  const plain = render({ problems: [] });
  assert.match(plain, /aria-label="开始工具"/);
  assert.match(plain, /跳转页码/);
  assert.match(plain, /格式刷.*<footer.*适合页宽/);
  assert.equal(plain, render());
  assert.doesNotMatch(plain, /定位作答|题目导航|答题卡/);
  const choice = render({ problems: [{ type: 'choice', publicContent: {} }] });
  assert.match(choice, /开始<\/button>/);
  assert.doesNotMatch(choice, /定位作答|题目操作|rr-actions/);
  assert.match(render({ focus: true }), /展开功能区.*<footer.*缩放比例/);
  assert.doesNotMatch(render({ focus: true }), /题目操作/);
});

test('handwriting replaces the strip and leaves a way back to the exercises', () => {
  const html = render({
    writing: true,
    inkPalette: createElement('div', { className: 'sheet-ink-palette' }, '画笔'),
  });
  assert.match(html, /<\/header><div class="sheet-ink-palette">画笔/);
  assert.doesNotMatch(html, /wr-strip|完成书写/);
  assert.match(html, /<footer.*预览模式.*缩放比例/);
  assert.match(html, /开始<\/button>/);
  assert.doesNotMatch(html, /题目操作|开始工具/);
});

test('bank drawing shares the question header and leaves the strip free for the pen palette', () => {
  const html = render({
    notebook: undefined,
    navigation: { index: 0, total: 3, passed: 0, disabled: false },
    header: { actions: '问 Agent' },
    writing: true,
    inkPalette: createElement('div', { className: 'sheet-ink-palette' }, '画笔'),
  });
  assert.match(html, /<\/header><div class="sheet-ink-palette">画笔/);
  assert.match(html, /practice-ribbon reader-ribbon/);
  assert.match(
    html,
    /class="wr-header".*试题<.*aria-pressed="true"[^>]*>绘图<.*class="word-actions".*问 Agent.*aria-label="查找"/,
  );
  assert.doesNotMatch(html, /class="wr-strip"|完成书写|纸上书写|预览模式|编辑模式/);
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
  assert.match(html, /aria-label="开始工具"/);
  assert.doesNotMatch(html, /rr-palette|内存图工具|data-contextual/);
  assert.doesNotMatch(html, /题目操作|rr-actions/);
  assert.doesNotMatch(html, /题目导航|上一题|下一题|答题卡/);
  const printed = render({
    problems: [{ type: 'fill_blank', publicContent: { ...publicContent, blanks: [] } }],
  });
  assert.doesNotMatch(printed, /rr-palette/);
});

test('handout preview starts on Home with drawing and search, without bank navigation', () => {
  const html = render();
  const row = html.split('class="wr-strip"')[0];
  assert.match(row, /class="wr-header"><div class="wr-tabs"/);
  assert.doesNotMatch(row, /问 Agent|问 AI|试题|学生视角|新建修订稿/);
  assert.match(row, /开始<.*绘图<.*aria-label="查找"/);
  assert.doesNotMatch(row, /pr-bank|pr-title|pr-position|列表与函数|第 1 题/);
  assert.doesNotMatch(html, /上一题|下一题|答题卡|视图/);
});

test('bank navigation places previous and next after the inline answer sheet', () => {
  const html = render({
    notebook: undefined,
    navigation: {
      path: 'CSC108 › 题库 › 题目 › Lists › Q2 · Indexing',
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
  assert.match(html, /<footer.*做题模式.*>CSC108 › 题库 › 题目 › Lists › Q2 · Indexing<.*跳转页码/);
  assert.match(
    html,
    /页面显示.*rr-bank-sheet.*答题卡.*2 \/ 21 通过.*上一题".*下一题.*<footer.*缩放和显示设置"/,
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
  assert.match(single, /<footer.*aria-label="试题缩放"/);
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

test('inline Word answer tabs share the surrounding header without duplicating actions', () => {
  const { default: Header, WordRibbonFrame } = load(
    '../../apps/native/src/components/WordRibbonHeader.tsx',
  );
  const { WordModeButton, WordSaveButton } = load(
    '../../apps/native/src/components/WordRibbonActions.tsx',
  );
  const child = createElement(Header, {
    inline: true,
    contextual: '开始',
    tabs: ['开始', '公式'],
    active: '开始',
    select() {},
  });
  const html = renderToStaticMarkup(
    createElement(
      WordRibbonFrame,
      null,
      createElement(
        Header,
        { tabs: ['开始', '绘图'], active: '简答', extraTabs: child, select() {} },
        createElement(WordModeButton, { mode: '编辑', onClick() {} }),
        createElement(WordSaveButton, { compact: true, busy: true, onClick() {} }),
      ),
    ),
  );
  for (const name of ['wr-header', 'wr-tabs', 'word-actions']) {
    assert.equal(html.split('class="' + name + '"').length, 2);
  }
  assert.match(html, /开始<.*绘图<.*aria-pressed="true">简答<.*公式<.*aria-label="编辑"/);
  assert.match(html, /aria-label="保存到工作空间" disabled/);
});

test('blank and grid navigation share bounds in both Word and reader toolbars', () => {
  const { default: Blanks } = load('../../apps/native/src/components/WordBlankTools.tsx');
  for (const grid of [true, false]) {
    for (const index of [0, 1, 2]) {
      const html = renderToStaticMarkup(
        createElement(Blanks, { grid, standalone: !grid, index, count: 3, focus() {} }),
      );
      assert.equal(/aria-label="上一空"[^>]*disabled/.test(html), index === 0);
      assert.equal(/aria-label="下一空"[^>]*disabled/.test(html), index === 2);
      assert.equal(html.includes('class="wr-strip"'), !grid);
      assert.equal(html.includes(index + 1 + ' / 3'), grid);
    }
  }
});
