import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { setImmediate as flush } from 'node:timers/promises';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const file = 'apps/native/src/components/DeferredPanels.tsx';
const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
  fileName: file,
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
  },
});

function harness({ failOnce = false } = {}) {
  const requests = [];
  const panels = {};
  const runtime = require('react/jsx-runtime');
  let active;

  // Keep state and run the panel's effect between server snapshots for each tab.
  const hooks = {
    ...React,
    useState(initial) {
      const tab = active;
      const [value] = React.useState(initial);
      if (!('value' in tab)) tab.value = value;
      return [
        tab.value,
        (next) => {
          tab.writes++;
          tab.value = typeof next === 'function' ? next(tab.value) : next;
        },
      ];
    },
    useEffect(setup, deps) {
      if (!active.deps || deps.some((dep, i) => !Object.is(dep, active.deps[i]))) {
        active.deps = deps;
        active.setup = setup;
      }
    },
  };
  function load(id) {
    if (id === 'react') return hooks;
    if (id === 'react/jsx-runtime') {
      return {
        ...runtime,
        jsx(type, props, key) {
          if (type === 'button') active.retry = props.onClick;
          return runtime.jsx(type, props, key);
        },
      };
    }
    if (!id.startsWith('.')) return require(id);
    requests.push(id);
    if (failOnce && requests.length === 1) throw new Error('offline');
    return {
      ChatActivity: ({ body }) => createElement('span', null, body),
      CourseWorkspace: ({ body }) => createElement('main', null, body),
    };
  }
  new Function('require', 'exports', 'console', outputText)(load, panels, { error() {} });

  function tab(Panel = panels.ChatActivity) {
    const state = { writes: 0 };
    return {
      render(body) {
        active = state;
        const html = renderToStaticMarkup(createElement(Panel, { body }));
        if (state.setup) {
          state.cleanup?.();
          state.cleanup = state.setup();
          state.setup = null;
        }
        return html;
      },
      retry: () => state.retry(),
      unmount: () => state.cleanup?.(),
      writes: () => state.writes,
    };
  }
  return { requests, panels, tab };
}

test('concurrent activity panels share one on-demand import and keep independent props', async () => {
  const { requests, tab } = harness();
  await flush();
  assert.deepEqual(requests, []);
  const first = tab(),
    second = tab();
  assert.match(first.render('first'), /role="status"/);
  assert.match(second.render('second'), /role="status"/);
  await flush();
  assert.equal(first.render('first'), '<span>first</span>');
  assert.equal(second.render('second'), '<span>second</span>');
  assert.deepEqual(requests, ['./chat-rich/ChatActivity']);
});

test('closing a tab during import skips its update and preserves the other tab', async () => {
  const { tab } = harness();
  const closed = tab(),
    open = tab();
  closed.render('closed');
  open.render('open');
  closed.unmount();
  await flush();
  assert.equal(closed.writes(), 0);
  assert.equal(open.render('open'), '<span>open</span>');
});

test('a failed activity import exposes a local retry and caches the successful request', async () => {
  const { requests, tab } = harness({ failOnce: true });
  const panel = tab();
  panel.render('first');
  await flush();
  assert.match(panel.render('first'), /role="alert".*重试/s);
  panel.retry();
  assert.match(panel.render('second'), /role="status"/);
  await flush();
  assert.equal(panel.render('second'), '<span>second</span>');
  assert.equal(tab().render('cached'), '<span>cached</span>');
  assert.equal(requests.length, 2);
});

test('preloading shares a pending course import and opens a warm workspace immediately', async () => {
  const { requests, panels, tab } = harness();
  const course = panels.CourseWorkspace;
  const pending = course.preload();
  const first = tab(course);
  assert.match(first.render('first'), /role="status"/);
  await pending;
  await flush();
  assert.equal(first.render('first'), '<main>first</main>');
  assert.equal(tab(course).render('warm'), '<main>warm</main>');
  await course.preload();
  assert.deepEqual(requests, ['./CourseWorkspace']);
});

test('a failed preload does not block a later visit to the course', async () => {
  const { requests, panels, tab } = harness({ failOnce: true });
  const course = panels.CourseWorkspace;
  await course.preload();
  assert.deepEqual(requests, ['./CourseWorkspace']);
  const panel = tab(course);
  assert.match(panel.render('recovered'), /role="status"/);
  await flush();
  assert.equal(panel.render('recovered'), '<main>recovered</main>');
  assert.equal(requests.length, 2);
});
