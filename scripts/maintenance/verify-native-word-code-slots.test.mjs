import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' }, fsCache: false });
const { codeSlotTemplateFor, assembleCodeFromSlots } = load('../../lib/problem-bank/code-slots.ts');
const { problemPreviewFixtures } = load('../../apps/native/src/qa/problem-preview-fixtures.ts');
const sample = problemPreviewFixtures.find((f) => f.id === 'code-slots').publicContent;
function loadSlots() {
  const { extensions } = createRequire(import.meta.url);
  const css = extensions['.css'];
  try {
    extensions['.css'] = () => {};
    return load('../../apps/native/src/components/problem-bank/native-code-slots.tsx');
  } finally {
    if (css) extensions['.css'] = css;
    else delete extensions['.css'];
  }
}
const { NativeCodeSlots } = loadSlots();
function render(content, answers = {}) {
  const template = codeSlotTemplateFor(content);
  const value = assembleCodeFromSlots(template.template, template.slots, answers);
  const html = renderToStaticMarkup(
    createElement(NativeCodeSlots, { template, value, locale: 'zh-CN', onChange() {} }),
  );
  const root = new DOMParser().parseFromString(html, 'text/html');
  const elements = (name) => [...root.getElementsByTagName(name)];
  const texts = (cls) =>
    elements('span')
      .filter((el) => el.getAttribute('class') === cls)
      .map((el) => el.textContent);
  return { value, texts, inputs: elements('input'), blocks: elements('textarea') };
}

test('Word slots keep hints beside the code without changing indentation or punctuation', () => {
  const { texts, inputs, value } = render(sample);
  assert.deepEqual(texts('native-code-note'), ['# 判断 number 为偶数', '# 更新 count']);
  assert.deepEqual(
    inputs.map((el) => el.getAttribute('aria-label')),
    ['第 1 空', '第 2 空'],
  );
  assert.ok(inputs.every((el) => !el.getAttribute('placeholder')));
  assert.match(inputs[0].getAttribute('aria-description'), /使用取余运算/);
  assert.equal(texts('native-code-line').join('\n').replaceAll('\u00a0', ''), value);
  assert.deepEqual(texts('native-slot-numbers'), ['1', '2', '3', '4', '5', '6']);
});

test('a completed block replaces only the displayed text, keeping the draft out of the preview', () => {
  const template = codeSlotTemplateFor({
    template: 'def f(x):\n    {{body}}',
    slots: [{ id: 'body', kind: 'block' }],
  });
  const value = 'def f(x):\n    return 42';
  const renderBlock = (previewCode) =>
    renderToStaticMarkup(
      createElement(NativeCodeSlots, {
        template,
        value,
        previewCode,
        locale: 'zh-CN',
        onChange() {},
      }),
    );
  const html = renderBlock('def f(x):\n    return x * 2');
  assert.equal(html.match(/<textarea/g)?.length, 1);
  assert.match(html, /<textarea[^>]+readonly/i);
  assert.match(html, /return x \* 2/);
  assert.doesNotMatch(html, /42|code-answer-empty-hint/);
  assert.match(renderBlock(), /return 42/);
  assert.doesNotMatch(renderBlock(), /readonly/i);
});

test('multiline docstrings stay highlighted across numbered rows', () => {
  const { texts } = render({
    template: 'def f():\n    """Example:\n    return 42\n    """\n    return {{expr}}',
    slots: [{ id: 'expr', kind: 'expr' }],
  });
  assert.ok(texts('text-emerald-700').includes('    return 42'));
  assert.deepEqual(texts('text-fuchsia-700'), ['def', 'return']);
});

test('restored answers display the actual runnable source without labels', () => {
  const { texts, inputs, value } = render(sample, {
    condition: 'number % 2 == 0',
    increment: 'count += 1',
  });
  assert.deepEqual(texts('native-code-note'), []);
  assert.equal(texts('native-code-line').join('\n'), value);
  assert.deepEqual(
    inputs.map((el) => el.getAttribute('value')),
    ['number % 2 == 0', 'count += 1'],
  );
});

test('several blanks per line retain their own hints and block answers advance line numbers', () => {
  const parts = {
    template: 'if {{a}} and {{b}}:\n    {{body}}\nprint(1)',
    slots: [
      { id: 'a', kind: 'expr', placeholder: 'first' },
      { id: 'b', kind: 'expr', placeholder: 'second' },
      { id: 'body', kind: 'block' },
    ],
  };
  const { texts, inputs, blocks } = render(parts, { a: 'True', body: 'x = 1\ny = 2' });
  assert.equal(inputs[1].getAttribute('placeholder'), '〔2〕');
  assert.deepEqual(texts('native-code-note'), ['# 〔2〕second']);
  assert.equal(blocks[0].getAttribute('rows'), '2');
  assert.deepEqual(texts('native-slot-numbers'), ['1', '2\n3', '4']);
});
