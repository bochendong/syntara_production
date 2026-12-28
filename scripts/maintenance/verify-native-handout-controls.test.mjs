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

function render({ draft, grading = {}, part, choice = false } = {}) {
  const store = {
    readDraft: () => draft,
    hasUnsavedDraft: () => false,
    attempts: () => [{ result: { correctOptionIds: ['a'] } }],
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
  assert.doesNotMatch(html, /记录|展开|查看图文作答/);
  return html;
}

function controls(options) {
  const toolbar = render(options).split('class="hl-tools"')[1].split('</div>')[0];
  return Array.from(toolbar.matchAll(/<button[^>]*>(.*?)<\/button>/gs), (m) =>
    m[1].replace(/<[^>]*>/g, '').trim(),
  );
}

test('handout actions keep the key and submission only, including after grading and in subparts', () => {
  assert.deepEqual(controls(), ['提交']);
  assert.deepEqual(controls({ grading: { referenceAnswer: 'answer' } }), ['答案', '提交']);
  assert.deepEqual(controls({ choice: true }), ['答案', '提交']);
  assert.deepEqual(
    controls({
      part: { type: 'short_answer', label: 'a', content: {}, grading: { referenceAnswer: 'key' } },
    }),
    ['答案', '提交'],
  );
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
