import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, {
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
  jsx: { runtime: 'automatic' },
});
const { extensions } = createRequire(import.meta.url);
const { MultipartAnswerPanel } = (() => {
  const css = extensions['.css'];
  try {
    extensions['.css'] = () => {};
    return load('../../components/problem-bank/multipart-answer-panel.tsx');
  } finally {
    if (css) extensions['.css'] = css;
    else delete extensions['.css'];
  }
})();
const { notebookProblemPublicContentSchema, submittedPartAnswers } = load(
  '../../lib/problem-bank/index.ts',
);
const { prepareAnswerImages } = load(
  '../../components/problem-bank/course-problem-bank-helpers.tsx',
);
const { isValidPhotoAnswerUpload, MAX_PHOTO_UPLOAD_BYTES } = load(
  '../../lib/problem-bank/photo-answer.ts',
);

const code = {
  type: 'code',
  language: 'python',
  stem: 'Original challenge',
  starterCode: 'class Counter:\n    pass',
  sampleIO: [{ input: 'Counter().read()', output: '3', explanation: 'Initial reading' }],
  constraints: ['Keep the original interface.'],
};
const written = [{ type: 'short_answer' }, { type: 'calculation' }, { type: 'proof' }];
const parts = [
  code,
  ...written,
  {
    type: 'choice',
    selectionMode: 'multiple',
    options: [
      { id: 'A', label: 'First curve' },
      { id: 'B', label: 'Second curve' },
    ],
  },
  {
    type: 'fill_blank',
    stemTemplate: 'Fill the gap {{gap}}',
    blanks: [{ id: 'gap', answerKind: 'text' }],
  },
  {
    type: 'table',
    columns: [
      { id: 'item', header: 'Item', role: 'given', cellKind: 'text' },
      { id: 'answer', header: 'Answer', role: 'answer', cellKind: 'text' },
    ],
    rows: [{ id: 'first', cells: { item: 'Item one' } }],
  },
];
function render(inputs, override = {}) {
  const content = notebookProblemPublicContentSchema.parse({
    type: 'multipart',
    stem: 'Shared instructions',
    assets: { images: [{ id: 'shared', src: '/shared.png' }] },
    parts: inputs.map((input, i) => ({
      label: String(i + 1),
      points: 1,
      content: {
        stem: 'Prompt ' + input.type,
        assets: { images: [{ id: 'figure', src: '/figure-' + i + '.png', alt: input.type }] },
        ...input,
      },
    })),
  });
  return renderToStaticMarkup(
    createElement(MultipartAnswerPanel, {
      content,
      drafts: {},
      latestAttempt: null,
      locale: 'en-US',
      disabled: false,
      submitting: false,
      onSubmit() {},
      onChangePart() {},
      ...override,
    }),
  );
}

test('each part displays its own figure once without repeating the shared prompt or image', () => {
  const html = render(parts);
  assert.ok(!html.includes('Shared instructions') && !html.includes('/shared.png'));
  for (const [i, part] of parts.entries()) {
    const card = html
      .split('id="multipart-part-' + (i + 1) + '"')[1]
      .split('id="multipart-part-')[0];
    assert.equal(card.split('src="/figure-' + i + '.png"').length - 1, 1, part.type);
    const prompt =
      part.type === 'fill_blank' ? 'Fill the gap' : (part.stem ?? 'Prompt ' + part.type);
    assert.equal(card.split(prompt).length - 1, 1, prompt);
  }
  assert.ok(html.indexOf('src="/figure-4.png"') < html.indexOf('First curve'));
  assert.equal(html.match(/type="checkbox"/g)?.length, 2);
});

test('explanation images are absent from question figures, including every part type', () => {
  const { ProblemImageAssets } = load('../../components/problem-bank/problem-rich-text.tsx');
  const solution = { id: 'answer', src: '/explanation.png', role: 'explanation' };
  const assets = { images: [solution, { id: 'given', src: '/question.png', role: 'question' }] };
  const html = render(parts.map((part) => ({ ...part, assets })));
  assert.ok(!html.includes('/explanation.png'));
  assert.equal(html.split('src="/question.png"').length - 1, parts.length);
  const stem = renderToStaticMarkup(createElement(ProblemImageAssets, { content: { assets } }));
  assert.ok(!stem.includes('/explanation.png'));
  const answerView = renderToStaticMarkup(
    createElement(ProblemImageAssets, { images: [solution] }),
  );
  assert.ok(answerView.includes('/explanation.png'));
});

test('a code part reuses the visible sections, samples and constraints before the editor', () => {
  const html = render([
    {
      ...code,
      statementSections: [
        { id: 'task', kind: 'overview', title: 'Task', body: 'Visible challenge' },
        {
          id: 'examples',
          kind: 'examples',
          title: 'Examples',
          body: 'Verified examples are shown below.',
        },
      ],
    },
  ]);
  for (const text of [
    'Visible challenge',
    'Counter().read()',
    'Initial reading',
    'Keep the original interface.',
  ]) {
    assert.equal(html.split(text).length - 1, 1, text);
    assert.ok(html.indexOf(text) < html.indexOf('<textarea'), text);
  }
  assert.ok(!html.includes('Original challenge'));
  assert.ok(!html.includes('Verified examples are shown below.'));
});

test('a code part keeps teacher instructions next to sample results even in the examples section', () => {
  const direction = 'Do not reset the counter between calls.';
  const html = render([
    {
      ...code,
      statementSections: [
        { id: 'task', kind: 'overview', title: 'Task', body: 'Visible challenge' },
        { id: 'examples', kind: 'examples', title: 'Examples', body: direction },
      ],
    },
  ]);
  const editor = html.indexOf('<textarea');
  for (const text of [direction, 'Counter().read()', 'Initial reading']) {
    assert.equal(html.split(text).length - 1, 1, text);
    assert.ok(html.indexOf(text) < editor, text);
  }
  assert.ok(!html.includes('Original challenge'));
});

const photo = {
  id: 'page-1',
  name: 'sketch.jpg',
  mimeType: 'image/jpeg',
  dataUrl: 'data:image/jpeg;base64,QUJD',
  size: 3,
};

test('a wide option plot gets the full column and inline code constraints retain markup', () => {
  const html = render([
    {
      ...parts[4],
      assets: {
        images: [{ id: 'graph', src: '/options.png', width: 1500, height: 315, role: 'option' }],
      },
    },
    { ...code, constraints: ['Use the supplied `Stack` class.'] },
  ]);
  assert.match(html, /problem-image-gallery is-figure/);
  assert.match(html, /problem-rich-inline-code[^>]*>Stack<\/code>/);
  assert.ok(html.includes('whitespace-pre-wrap'));
});

test('written parts keep text alongside image drafts and offer separate file controls', () => {
  const saved = { images: [photo], text: 'Earlier solution' };
  const drafts = { 2: { images: [photo], text: 'New sketch notes' }, 3: { images: [photo] } };
  const html = render(parts, { drafts, latestAttempt: { answer: { parts: { 4: saved } } } });
  const inputs = [...html.matchAll(/<input[^>]+type="file"[^>]*>/g)].map((match) => match[0]);
  assert.equal(inputs.length, written.length);
  assert.equal(
    new Set(inputs.map((input) => input.match(/\bid="([^"]+)"/)[1])).size,
    written.length,
  );
  assert.equal(html.match(/alt="sketch\.jpg"/g)?.length, 3);
  assert.ok(html.includes('New sketch notes') && html.includes('Earlier solution'));
  assert.deepEqual(
    submittedPartAnswers({ parts: [{ label: '2' }, { label: '3' }] }, { parts: drafts }),
    drafts,
  );
  const locked = render(written, { submitting: true });
  assert.equal(locked.match(/<input[^>]+type="file"[^>]*disabled/g)?.length, written.length);
});

test('large sets of images can still be submitted one part at a time', () => {
  const images = Array.from({ length: 3 }, (_, id) => ({
    ...photo,
    id: String(id),
    size: MAX_PHOTO_UPLOAD_BYTES,
  }));
  const html = render(written.slice(0, 2), { drafts: { 1: { images }, 2: { images } } });
  assert.match(html, /Submit each part separately/);
  const buttons = [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)].map(
    ([, attributes, body]) => ({
      disabled: attributes.includes(' disabled='),
      text: body.replace(/<[^>]*>/g, '').trim(),
    }),
  );
  assert.equal(buttons.filter((b) => !b.disabled && b.text === 'Submit part').length, 2);
  assert.ok(buttons.some((b) => b.disabled && b.text === 'Submit (1)(2)'));
});

test('preparing several photos never passes file indexes as compression byte limits', async (context) => {
  const Image = class {
    naturalWidth = 1;
    naturalHeight = 1;
    async decode() {}
  };
  const document = {
    createElement(name) {
      assert.equal(name, 'canvas');
      return {
        getContext: () => ({ fillRect() {}, drawImage() {} }),
        toDataURL: () => photo.dataUrl,
      };
    },
  };
  for (const [name, value] of Object.entries({ Image, document })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    context.after(() => {
      if (old) Object.defineProperty(globalThis, name, old);
      else delete globalThis[name];
    });
  }
  const files = ['sketch.jpg', 'second.jpg'].map(
    (name) => new File(['data'], name, { type: 'image/jpeg' }),
  );
  const prepared = await prepareAnswerImages(files, 0, 'en-US');
  assert.deepEqual(
    prepared.map((image) => image.name),
    files.map((file) => file.name),
  );
  assert.ok(prepared.every(isValidPhotoAnswerUpload));
  assert.equal((await prepareAnswerImages(files, 3, 'en-US')).length, 1);
  assert.equal((await prepareAnswerImages(files, 4, 'en-US')).length, 0);
});
