import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' }, fsCache: false });
const { assembleCodeFromSlots, codeSlotTemplateFor } = load('../../lib/problem-bank/code-slots.ts');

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

function render(template, answers = {}) {
  const value = assembleCodeFromSlots(template.template, template.slots, answers);
  const html = renderToStaticMarkup(
    createElement(NativeCodeSlots, { template, value, locale: 'en-US', onChange() {} }),
  );
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const texts = (className) =>
    [...doc.getElementsByTagName('span')]
      .filter((el) => el.getAttribute('class') === className)
      .map((el) => el.textContent);
  return { value, texts, inputs: [...doc.getElementsByTagName('input')] };
}

for (const quote of ['"""', "'''"]) {
  test(`Python docstrings with ${quote} keep their color across blanks, then end before code`, () => {
    const template = codeSlotTemplateFor({
      template: [
        'def f(x):',
        `    ${quote}Examples:`,
        '    >>> f(1)',
        '    {{first}}',
        '    >>> f(2)',
        '    {{second}}',
        `    ${quote}`,
        '    return {{expr}}',
      ].join('\n'),
      slots: [
        { id: 'first', kind: 'line' },
        { id: 'second', kind: 'line' },
        { id: 'expr', kind: 'expr' },
      ],
    });
    const answers = { first: '1', second: '2', expr: 'x + ' + 'a'.repeat(160) };
    const { value, texts, inputs } = render(template, answers);
    assert.ok(texts('text-emerald-700').includes('    >>> f(2)'));
    assert.deepEqual(texts('text-fuchsia-700'), ['def', 'return']);
    assert.equal(texts('native-code-line').join('\n'), value);
    assert.equal(texts('native-slot-numbers').length, 8);
    assert.deepEqual(
      inputs.map((el) => el.getAttribute('value')),
      Object.values(answers),
    );
  });
}

test('numbered template comments replace only matching generic blank prompts', () => {
  const template = codeSlotTemplateFor({
    template: [
      'with open({{name}}) as file:   # 1',
      '    file.{{write}}             # 2',
      '    file.{{close}}             # 3',
      'result = {{value}}  # 5',
      'return {{result}}',
    ].join('\n'),
    slots: [
      { id: 'name', kind: 'expr', placeholder: 'Complete blank 1' },
      { id: 'write', kind: 'expr', placeholder: '第 2 空', hint: 'Use write()' },
      { id: 'close', kind: 'expr', placeholder: 'Close the file' },
      { id: 'value', kind: 'expr', placeholder: 'Complete blank 4' },
      { id: 'result', kind: 'expr', placeholder: 'Complete blank 5' },
    ],
  });
  const { value, texts, inputs } = render(template);
  assert.deepEqual(texts('native-code-note'), [
    '# Close the file',
    '# Complete blank 4',
    '# Complete blank 5',
  ]);
  assert.deepEqual(texts('text-slate-500 italic'), ['# 1', '# 2', '# 3', '# 5']);
  assert.equal(texts('native-code-line').join('\n').replaceAll('\u00a0', ''), value);
  assert.equal(inputs[0].getAttribute('aria-description'), 'Complete blank 1');
  assert.equal(inputs[1].getAttribute('title'), 'Use write()');
});
