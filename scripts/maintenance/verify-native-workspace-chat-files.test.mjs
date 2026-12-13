import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
const { notebookAttachments, markdownFile, temporaryFiles } = await jiti.import(
  '../../apps/native/src/data/workspace-chat-files.ts',
);
const { problemStatement } = await jiti.import('../../apps/native/src/ai/problem-focus.ts');

const notebook = { id: 'lecture', courseId: 'course', name: '01 - Python.md', kind: 'markdown' };
const section = {
  notebookId: notebook.id,
  courseId: notebook.courseId,
  order: 1,
  title: 'A',
  markdown: 'first',
};
const document = { notebook, markdownSections: [], pages: [], pageAssets: [], assets: [] };

test('a handout is one complete ordered attachment, isolated to this notebook and course', async () => {
  const code = 'print(42)\n'.repeat(1000);
  const [file] = await notebookAttachments({
    ...document,
    markdownSections: [
      { ...section, title: 'B', order: 2, markdown: code + '![图](data:image/png;base64,YQ==)' },
      { ...section, courseId: 'other', markdown: 'other course' },
      { ...section, notebookId: 'other', markdown: 'other notebook' },
      section,
    ],
  });
  assert.equal(file.name, notebook.name);
  assert.equal(file.type, 'text/markdown');
  assert.equal(await file.text(), '## A\n\nfirst\n\n## B\n\n' + code + '[图：图]');
});

test('image notebook uses the displayed page asset and speech, ignoring unrelated assets', async () => {
  const page = { ...section, id: 'p', content: {}, actions: [{ type: 'speech', text: 'example' }] };
  const doc = {
    ...document,
    notebook: { ...notebook, kind: 'image', name: 'Example' },
    pages: [page],
    pageAssets: [{ pageId: 'p', assetId: 'visible' }],
    assets: ['other', 'visible'].map((id) => ({ id, mimeType: 'image/png', dataBase64: btoa(id) })),
  };
  const [text, image] = await notebookAttachments(doc);
  assert.equal(await text.text(), '## A\n\nexample');
  assert.equal(image.type, 'image/png');
  assert.equal(await image.text(), 'visible');
  const onlyImage = await notebookAttachments({ ...doc, pages: [{ ...page, actions: [] }] });
  assert.equal(onlyImage.length, 1);
  assert.equal(onlyImage[0].type, 'image/png');
});

test('a question attachment includes the public prompt without grading or answers', () => {
  const text = problemStatement({
    id: 'p',
    title: 'Q1',
    publicContent: { stem: 'prompt', starterCode: 'def f():' },
    grading: { answer: 'secret' },
  });
  assert.match(text, /prompt/);
  assert.match(text, /def f/);
  assert.doesNotMatch(text, /secret|参考答案/);
});

test('empty content and out-of-scope temporary files fail before attachment', async () => {
  assert.throws(() => markdownFile('Empty', ' '), /暂无/);
  await assert.rejects(temporaryFiles('current', { scope: 'another', kind: 'lecture' }), /不可用/);
});
