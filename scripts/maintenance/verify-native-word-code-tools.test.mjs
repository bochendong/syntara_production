import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

function loadControls() {
  const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' }, fsCache: false });
  const { extensions } = createRequire(import.meta.url);
  const previous = extensions['.css'];
  try {
    extensions['.css'] = () => {};
    return load('../../apps/native/src/components/problem-bank/WordCodeAnswer.tsx');
  } finally {
    if (previous) extensions['.css'] = previous;
    else delete extensions['.css'];
  }
}
const { WordCodeTools, WordCodeAnswer } = loadControls();

function controls(props) {
  const events = [];
  const buttons = WordCodeTools({
    language: 'python',
    panel: 'code',
    onPanelChange: (panel) => events.push(panel),
    runDebug: () => events.push('run'),
    ...props,
  }).props.children;
  return { events, buttons, html: buttons.map((button) => renderToStaticMarkup(button)) };
}

test('code ribbon and paper actions toggle panels independently of running code', () => {
  for (const inline of [undefined, { tests: 'test-panel', debug: 'output-panel' }]) {
    const { buttons, events, html } = controls({ inline });
    assert.match(html[0], /调试/);
    assert.match(html[1], /测试/);
    assert.match(html[2], /运行/);
    buttons[0].props.onClick();
    buttons[1].props.onClick();
    assert.deepEqual(events, ['debug', 'tests']);
    const testing = controls({ inline, panel: 'tests' });
    assert.equal(testing.buttons[1].props['aria-expanded'], true);
    assert.equal(testing.buttons[1].props['aria-controls'], inline?.tests);
    if (!inline) assert.match(testing.html[1], /返回代码<\/button>/);
    testing.buttons[1].props.onClick();
    testing.buttons[2].props.onClick();
    assert.deepEqual(testing.events, ['code', 'debug', 'run']);
  }
});

test('a dedicated Tests tab replaces both test toggles without removing Run or Debug', () => {
  for (const inline of [undefined, { tests: 'test-panel', debug: 'output-panel' }]) {
    const { html } = controls({ inline, testsTab: true });
    assert.match(html.join(''), /调试.*运行/);
    assert.doesNotMatch(html.join(''), /测试|返回代码/);
  }
});

test('only a running Python program exposes Stop, busy answers disable every action', () => {
  const python = controls({ running: true });
  assert.match(python.html[2], /停止/);
  assert.equal(python.buttons[2].props.disabled, false);
  for (const language of ['racket', 'scheme']) {
    const server = controls({ running: true, language });
    assert.match(server.html[2], /运行中/);
    assert.equal(server.buttons[2].props.disabled, true);
  }
  assert.ok(controls({ disabled: true }).buttons.every((button) => button.props.disabled));
});

test('the paper keeps both panels mounted when the user returns to code', () => {
  const html = renderToStaticMarkup(
    createElement(WordCodeAnswer, {
      language: 'python',
      panel: 'code',
      editor: 'PROGRAM',
      tests: 'CUSTOM_TESTS',
      debug: 'DEBUG_OUTPUT',
    }),
  );
  assert.match(html, /PROGRAM/);
  assert.match(html, /hidden="">CUSTOM_TESTS/);
  assert.match(html, /hidden="">DEBUG_OUTPUT/);
  assert.doesNotMatch(html, /wr-code-run/);
});
