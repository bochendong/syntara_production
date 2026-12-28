import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

function loadAuthored() {
  const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' }, fsCache: false });
  const { extensions } = createRequire(import.meta.url);
  const css = extensions['.css'];
  try {
    extensions['.css'] = () => {};
    return load('../../apps/native/src/components/WordAuthored.tsx');
  } finally {
    if (css) extensions['.css'] = css;
    else delete extensions['.css'];
  }
}
const { AuthoredPreview, AuthoredTools, newAuthored } = loadAuthored();

function render(q, reference = false) {
  const props = { q, reference, change: assert.fail, edit: assert.fail };
  const html = renderToStaticMarkup(
    createElement(
      'div',
      null,
      createElement(AuthoredTools, props),
      createElement(AuthoredPreview, props),
    ),
  );
  assert.doesNotMatch(html, /<dialog\b|role="(?:alert)?dialog"|aria-modal="true"/);
  const root = new DOMParser().parseFromString(html, 'text/html');
  const inputs = [...root.getElementsByTagName('textarea')];
  assert.equal(inputs.length, 1);
  assert.ok(!inputs[0].hasAttribute('readonly') && !inputs[0].hasAttribute('disabled'));
  return { html, input: inputs[0], buttons: [...root.getElementsByTagName('button')] };
}

test('truth rows edit the statement in place and mark the selected answer', () => {
  const q = newAuthored('true_false');
  q.fields[0].statement = '2 is even';
  for (const answer of [undefined, 'True', 'False']) {
    q.fields[0].answer = answer;
    const { input, buttons } = render(q);
    assert.equal(input.textContent, '2 is even');
    for (const value of ['True', 'False']) {
      const button = buttons.find((el) => el.textContent === value);
      assert.equal(button.getAttribute('aria-pressed'), String(answer === value));
    }
  }
});

test('written references appear only in answer mode', () => {
  const q = newAuthored('short_answer');
  q.fields[0].answer = 'Proof by induction';
  assert.doesNotMatch(render(q).html, /Proof by induction/);
  assert.equal(render(q, true).input.textContent, q.fields[0].answer);
});

test('viewing an empty code reference borrows the starter without saving it', () => {
  const q = newAuthored('code');
  q.starterCode = 'def square(x):\n    ';
  assert.equal(render(q, true).input.textContent, q.starterCode);
  assert.equal(q.fields[0].answer, undefined);
  q.fields[0].answer = q.starterCode + 'return x*x';
  const starter = render(q);
  assert.equal(starter.input.textContent, q.starterCode);
  assert.doesNotMatch(starter.html, /return/);
  assert.equal(render(q, true).input.textContent, q.fields[0].answer);
});
