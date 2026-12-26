import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
import JSZip from 'jszip';

const load = createJiti(import.meta.url);
const { examFile } = load('../../apps/native/src/components/problem-bank/ut/exam-file.ts');
const { activeResponse, paperEdition, editionKey } = load(
  '../../apps/native/src/components/problem-bank/ut/edition.ts',
);
const edition = { course: 'Example', source: 'Practice', marks: 3 };
async function read(content) {
  const bytes = await examFile(content, edition, false);
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  return zip.file('word/document.xml').async('string');
}
test('unreviewed and changed revisions cannot inherit an edition', () => {
  const p = { courseId: 'course', id: 'question', updatedAt: 1000, status: 'published' };
  assert.equal(paperEdition(p), null);
  assert.notEqual(editionKey(p), editionKey({ ...p, updatedAt: p.updatedAt + 1 }));
  assert.notEqual(editionKey(p), editionKey({ ...p, courseId: 'another' }));
});
test('writing and typing are submitted separately without deleting either draft', () => {
  const draft = { kind: 'text', text: 'My answer', images: [], handwriting: { pages: [{}] } };
  assert.equal(activeResponse(draft, true).text, '');
  assert.equal(activeResponse(draft, true).handwriting, draft.handwriting);
  assert.equal(activeResponse(draft, false).handwriting, undefined);
  assert.equal(activeResponse(draft, false).text, 'My answer');
  assert.equal(draft.text, 'My answer');
});
test('export uses native math, fields and checkboxes and excludes private or unrequested content', async () => {
  const xml = await read({
    type: 'choice',
    stem: 'For $x^2$, choose < or >.',
    options: [
      { id: 'A', label: '<' },
      { id: 'B', label: '>' },
    ],
    solutionCode: 'not-public',
    translations: { 'zh-CN': { stem: 'not-public' } },
  });
  assert.match(xml, /<m:sSup>/);
  assert.match(xml, /&#60;/);
  assert.equal(xml.match(/<w14:checkbox>/g).length, 2);
  assert.doesNotMatch(xml, /not-public|correctOptionIds|\$x/);
});
test('slot inside docstring is editable and code keeps its syntax runs', async () => {
  const xml = await read({
    type: 'code',
    language: 'python',
    stem: 'Complete this example.',
    template: 'def f():\n    """{{examples}}"""\n    {{body}}',
    publicTestCode: 'not-public',
    sampleIO: [],
    constraints: [],
  });
  assert.equal(xml.match(/<w:sdt>/g).length, 2);
  assert.match(xml, /6736A4/);
  assert.match(xml, /126544/);
  assert.doesNotMatch(xml, /\{\{|not-public/);
});
test('table and inline fields stay in one multipart document with continuation for a proof', async () => {
  const xml = await read({
    type: 'multipart',
    stem: 'Complete both tasks.',
    parts: [
      {
        label: 'a',
        content: {
          type: 'table',
          stem: 'Result?',
          columns: [
            { role: 'given', id: 'v', header: 'Value' },
            { role: 'answer', id: 'r', header: 'Result' },
          ],
          rows: [{ cells: { v: '1' } }],
        },
      },
      {
        label: 'b',
        content: { type: 'fill_blank', stemTemplate: 'Now {{input}}.', blanks: [{ id: 'input' }] },
      },
      { label: 'c', content: { type: 'proof', stem: 'Justify.' } },
    ],
  });
  assert.equal(xml.match(/<w:sdt>/g).length, 3);
  assert.match(xml, /<w:pageBreakBefore\/>/);
  assert.match(xml, /w:hRule="atLeast"/);
  assert.doesNotMatch(xml, /\{\{|SYNPROTECTED/);
});
