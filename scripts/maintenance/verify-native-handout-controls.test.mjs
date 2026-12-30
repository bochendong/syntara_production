import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { extensions } = createRequire(import.meta.url);
const { HandoutResponse } = (() => {
  const saved = { ...extensions };
  try {
    for (const ext of ['.css', '.webp']) extensions[ext] = () => {};
    return load('../../apps/native/src/components/handout/HandoutResponse.tsx');
  } finally {
    for (const ext of ['.css', '.webp']) {
      if (saved[ext]) extensions[ext] = saved[ext];
      else delete extensions[ext];
    }
  }
})();

function render({ draft, grading = {}, part, choice = false, attempts = [] } = {}) {
  const store = {
    readDraft: () => draft,
    hasUnsavedDraft: () => false,
    attempts: () => attempts,
  };
  const problem = {
    id: 'local',
    order: 1,
    type: choice ? 'choice' : 'short_answer',
    publicContent: choice
      ? {
          options: [
            { id: 'a', label: 'A', text: 'One' },
            { id: 'b', label: 'B', text: 'Two' },
          ],
        }
      : {},
    grading,
  };
  const html = renderToStaticMarkup(
    createElement(HandoutResponse, { problem, handout: { store }, part }),
  );
  assert.doesNotMatch(html, /展开|查看图文作答|<dialog/);
  return html;
}

function controls(options) {
  const html = render(options);
  const heading = html.split('class="hl-heading"')[1].split('</div>')[0];
  assert.equal(html.match(/class="hl-tools"/g)?.length, 1);
  assert.match(heading, /<strong>作答<\/strong>.*class="hl-tools"/s);
  return Array.from(heading.matchAll(/<button([^>]*)>(.*?)<\/button>/gs), (m) => ({
    label: m[2].replace(/<[^>]*>/g, '').trim(),
    disabled: m[1].includes('disabled'),
  }));
}

test('an unpublished or empty reference has no review button, even with a draft', () => {
  for (const item of [
    {},
    { draft: { kind: 'text', text: 'my proof' } },
    { grading: { referenceAnswer: '   ', analysis: 'hint' } },
    { choice: true, grading: { correctOptionIds: [] } },
    { choice: true, attempts: [{ result: { correctOptionIds: [] } }] },
    {
      grading: { referenceAnswer: 'parent' },
      part: { type: 'short_answer', label: 'a', content: {}, grading: {} },
    },
  ]) {
    assert.deepEqual(
      controls(item).map((b) => b.label),
      ['记录', '重置', '提交'],
    );
    assert.doesNotMatch(render(item), /查看参考答案|暂无参考答案/);
  }
});

test('a reference for this question, released choice or subpart enables review on its own row', () => {
  for (const item of [
    { grading: { referenceAnswer: 'answer' } },
    { choice: true, attempts: [{ result: { correctOptionIds: ['a'] } }] },
    {
      part: { type: 'short_answer', label: 'a', content: {}, grading: { referenceAnswer: 'key' } },
    },
  ]) {
    const buttons = controls(item);
    assert.deepEqual(
      buttons.map((b) => b.label),
      ['答案', '记录', '重置', '提交'],
    );
    assert.deepEqual(
      buttons.map((b) => b.disabled),
      [false, false, false, true],
    );
  }
  assert.equal(controls({ draft: { kind: 'text', text: 'my proof' } }).at(-1).disabled, false);
});

test('a previous illustrated handout draft remains visible inline', () => {
  const html = render({
    draft: {
      kind: 'text',
      text: 'Existing proof',
      images: [{ id: 'photo', name: 'proof.png', dataUrl: 'data:image/png;base64,AA==' }],
    },
  });
  assert.match(html, /<textarea[^>]*>Existing proof<\/textarea>/);
  assert.match(html, /alt="proof.png"/);
});
