import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test, { after, mock } from 'node:test';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);
const runtime = require('react/jsx-runtime');
// Capture the controls from the actual rendered FileItem and CourseFileHeader.
// Jiti can bind the JSX runtime when it first loads these components.
let collect;
for (const key of ['jsx', 'jsxs']) {
  const original = runtime[key];
  mock.method(runtime, key, (type, props, id) => {
    collect?.(type, props);
    return original(type, props, id);
  });
}
after(() => mock.restoreAll());

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { ProblemBankPage } = (() => {
  const extensions = require.extensions;
  const original = { ...extensions };
  const assets = ['.css', '.webp', '.png', '.svg', '.jpg'];
  try {
    for (const key of assets) extensions[key] = () => {};
    return load('../../apps/native/src/components/ProblemBankPage.tsx');
  } finally {
    for (const key of assets)
      if (original[key]) extensions[key] = original[key];
      else delete extensions[key];
  }
})();

const workspace = {
  course: { id: 'course', name: 'Example' },
  notebooks: [],
  // Storage, chapter and printed order all differ.
  problems: [3, 1, 2].map((order) => ({
    id: 'p' + order,
    courseId: 'course',
    title: 'Question ' + order,
    status: 'published',
    chapterId: 'first',
    chapterName: '01 · First',
    order,
    type: 'choice',
    tags: ['UTM 2023 Final · Q' + (4 - order)],
    difficulty: 'easy',
    publicContent: { type: 'choice', stem: 'Question ' + order },
  })),
};

function render(t, { mode = 'chapters', embedded = false, mistakes = false, drafts = false } = {}) {
  const buttons = [];
  const launches = [];
  let analytics;
  const back = t.mock.fn();
  const saved = {
    'syntara.problem-bank-mode.v1': { course: mode },
    'syntara.problem-bank-mistake-mode.v1': { course: mistakes },
    'syntara.problem-bank-open-chapter': { course: 'course-chapter:first' },
    'syntara.problem-bank-view.v1': 'list',
  };
  const storage = {
    getItem: (key) => JSON.stringify(saved[key]) ?? null,
    setItem: (key, value) => (saved[key] = JSON.parse(value)),
  };
  collect = (type, props) => {
    if (type === 'button') buttons.push(props);
    if (props?.onOpenGroup) analytics = props.onOpenGroup;
  };
  const oldWindow = globalThis.window;
  globalThis.window = { sessionStorage: storage, localStorage: storage };
  t.after(() => {
    if (oldWindow) globalThis.window = oldWindow;
    else delete globalThis.window;
  });
  try {
    const html = renderToStaticMarkup(
      createElement(ProblemBankPage, {
        workspace,
        canManageDrafts: drafts,
        onBack: back,
        onPractice: (launch) => launches.push(launch),
        onUpload: () => {},
        workspaceNavigation: embedded
          ? {
              bankPage: '题目',
              folder: '题目',
              fileView: 'grid',
              back,
              navigate() {},
              setFileView() {},
            }
          : undefined,
      }),
    );
    return { html, buttons, launches, analytics, back, saved };
  } finally {
    collect = undefined;
  }
}

for (const embedded of [false, true]) {
  for (const mode of ['chapters', 'sets']) {
    test(`${embedded ? 'workspace' : 'standalone'} ${mode} share one toolbar and open the first question in order`, (t) => {
      const { html, buttons, launches, analytics, back } = render(t, {
        mode,
        embedded,
        drafts: true,
      });
      assert.equal(html.match(/class="cf-bar"/g)?.length, 1);
      assert.equal(html.match(/type="search"/g)?.length, 1);
      assert.match(html, /cf-bank-actions/);
      assert.match(html, /aria-label="上传题目"/);
      assert.doesNotMatch(
        html,
        /pb-wall-card|pb-wall-go|pb-chapter-head|pb-hero|pb-header|pb-sheet|pb-start/,
      );
      if (embedded) assert.match(html, /工作空间路径/);
      else {
        assert.match(html, /data-view="list"/);
        assert.match(html, /草稿/);
        assert.match(html, /错题本/);
      }
      buttons.find((b) => b['aria-label'] === '后退').onClick();
      assert.equal(back.mock.callCount(), 1);
      const folder = buttons.find((b) => b.className === 'cf-item');
      const focus = t.mock.fn();
      const click = (detail) =>
        folder.onClick({ detail, preventDefault() {}, currentTarget: { focus } });
      folder.onPointerDown({ pointerType: 'mouse' });
      click(1);
      assert.equal(focus.mock.callCount(), 1);
      assert.equal(launches.length, 0);
      folder.onDoubleClick();
      click(0);
      folder.onPointerDown({ pointerType: 'touch' });
      click(1);
      if (!embedded) analytics(folder['data-folder-id'].slice('bank:'.length));
      const ids = mode === 'sets' ? ['p3', 'p2', 'p1'] : ['p1', 'p2', 'p3'];
      assert.equal(launches.length, embedded ? 3 : 4);
      for (const launch of launches) {
        assert.deepEqual(launch.problemIds, ids);
        assert.equal(launch.initialProblemId, ids[0]);
        assert.equal(launch.numbers[ids[0]], 1);
      }
    });
  }
}

test('standalone mistake book keeps its own back step even for one chapter', (t) => {
  const { html, back, buttons, saved } = render(t, { mistakes: true });
  assert.match(html, /aria-label="错题本"/);
  assert.doesNotMatch(html, /class="cf-bank-group"|type="search"/);
  buttons.find((b) => b['aria-label'] === '后退').onClick();
  assert.equal(back.mock.callCount(), 0);
  assert.equal(saved['syntara.problem-bank-mistake-mode.v1'].course, false);
});

test('the grouping control supports keyboard selection and saves the course mode', (t) => {
  const { buttons, saved } = render(t, { embedded: true });
  const tabs = buttons.filter((b) => b.role === 'tab');
  assert.deepEqual(
    tabs.map((tab) => tab.tabIndex),
    [0, -1],
  );
  const nodes = tabs.map((tab) => ({ focus: t.mock.fn(), click: tab.onClick }));
  tabs[0].onKeyDown({
    key: 'ArrowLeft',
    currentTarget: { parentElement: { querySelectorAll: () => nodes } },
    preventDefault() {},
  });
  assert.equal(nodes[1].focus.mock.callCount(), 1);
  assert.equal(saved['syntara.problem-bank-mode.v1'].course, 'sets');
});
