import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' }, fsCache: false });
const { fillSchema, incomplete, withFields } = load('../../lib/word-question.ts');
const { memoryDraft, applyMemoryDraft } = load(
  '../../apps/native/src/components/word-memory-draft.ts',
);
const { AuthoredPreview, AuthoredTools, authoredButtons, newAuthored } = (() => {
  const { extensions } = createRequire(import.meta.url);
  const css = extensions['.css'];
  try {
    extensions['.css'] = () => {};
    return load('../../apps/native/src/components/WordAuthored.tsx');
  } finally {
    if (css) extensions['.css'] = css;
    else delete extensions['.css'];
  }
})();

const inserted = () => ({ ...newAuthored('memory'), stem: 'prompt', after: 'tail' });
// Also cover existing questions that hide every type and reference in one frame.
function question() {
  const q = inserted();
  const draft = draftOf(q);
  delete draft.frames;
  delete draft.variables[1].frame;
  draft.variables[1].name = 'b';
  draft.variables[0].reference.blank = true;
  draft.objects[0].pythonType.blank = true;
  for (const item of draft.objects[0].value) item.blank = true;
  return applyMemoryDraft(q, draft);
}
const draftOf = (q) => memoryDraft(q, q.memoryDiagram);

test('inserting a memory question creates a complete example with two aliases of one list', () => {
  assert.ok(authoredButtons.some(({ kind }) => kind === 'memory'));
  const q = fillSchema.parse(inserted());
  assert.equal(q.kind, 'memory');
  assert.equal(incomplete(q), false);
  assert.equal(q.points, q.fields.length);
  assert.match(q.starterCode, /items\.append\(7\)/);
  assert.deepEqual(q.memoryDiagram.frames, ['__main__', 'add_item']);
  assert.equal(q.fields.length, 3);
  const { variables, objects, listCount } = draftOf(q);
  const [list, ...integers] = objects;
  assert.deepEqual(
    variables.map((v) => v.name),
    ['a', 'items'],
  );
  assert.ok(variables.every((v) => v.reference.text === list.id.text));
  assert.equal(variables[1].frame, 1);
  assert.equal(variables[0].reference.blank, false);
  assert.equal(variables[1].reference.blank, true);
  assert.deepEqual(
    list.value.map((v) => v.blank),
    [false, false, true],
  );
  assert.equal(list.pythonType.text, 'list');
  assert.deepEqual(
    list.value.map((v) => v.text),
    integers.map((obj) => obj.id.text),
  );
  assert.deepEqual(
    integers.map((obj) => obj.value.text),
    ['2', '5', '7'],
  );
  assert.equal(listCount.text, '1');
  assert.deepEqual(applyMemoryDraft(q, draftOf(q)), q);
});

test('the teacher preview hides keys, while reference mode edits each matching blank by ID', () => {
  const q = question();
  q.fields.reverse();
  for (const reference of [false, true]) {
    const props = { q, reference, change: assert.fail, edit: assert.fail };
    const html = renderToStaticMarkup(
      createElement(
        'div',
        null,
        createElement(AuthoredTools, props),
        createElement(AuthoredPreview, props),
      ),
    );
    const root = new DOMParser().parseFromString(html, 'text/html');
    const all = (tag) => [...root.getElementsByTagName(tag)];
    const button = (text) => all('button').find((b) => b.textContent.trim() === text);
    assert.ok(button('编辑内存图'));
    assert.equal(button('题目预览').getAttribute('aria-pressed'), String(!reference));
    assert.equal(button('参考答案').getAttribute('aria-pressed'), String(reference));
    assert.match(root.documentElement.textContent, /内存模型题.*每空分值/);
    const [code] = all('textarea');
    assert.equal(code.textContent, q.starterCode);
    assert.ok(!code.hasAttribute('disabled') && !code.hasAttribute('readonly'));
    const cells = [...all('input'), ...all('select'), ...all('button')].filter((el) =>
      el.hasAttribute('data-blank-id'),
    );
    assert.equal(cells.length, q.fields.length);
    for (const { id, answer } of q.fields) {
      const cell = cells.find((el) => el.getAttribute('data-blank-id') === id);
      assert.equal(cell.hasAttribute('disabled'), !reference);
      const current =
        cell.tagName === 'select'
          ? [...cell.getElementsByTagName('option')].find((el) => el.hasAttribute('selected'))
          : cell;
      assert.equal(current.getAttribute('value'), reference ? answer : '');
    }
  }
});

test('editing the structure preserves retained IDs, scores and unchanged grading rules', () => {
  const initial = question();
  const fields = initial.fields.map((f, i) => ({ ...f, points: i + 2 }));
  fields[1].aliases = ['ID1'];
  fields[3].aliases = ['ID2'];
  fields.at(-1).tolerance = 0;
  const q = withFields(initial, fields);
  const original = structuredClone(q);
  const draft = draftOf(q);
  draft.variables[0].reference.blank = false;
  draft.variables[1].name = '  alias  ';
  draft.objects[0].value[0].text = 'id3';
  draft.objects[1].value.blank = true;
  const edited = fillSchema.parse(applyMemoryDraft(q, draft));
  assert.deepEqual(q, original);
  const { variables, objects } = edited.memoryDiagram;
  assert.equal(variables[0].reference, 'id1');
  assert.equal(variables[1].name, 'alias');
  const field = (id) => edited.fields.find((f) => f.id === id);
  assert.equal(field(fields[0].id), undefined);
  assert.deepEqual(field(variables[1].reference.blankId), fields[1]);
  assert.deepEqual(field(edited.memoryDiagram.listCount.blankId), fields.at(-1));
  assert.deepEqual(field(objects[0].value[0].blankId), {
    id: fields[3].id,
    points: fields[3].points,
    answer: 'id3',
  });
  const added = objects[1].value.blankId;
  assert.ok(!fields.some((f) => f.id === added));
  assert.deepEqual(field(added), { id: added, points: fields[0].points, answer: '2' });
  assert.equal(edited.points, q.points);
});

test('a newly added blank can be saved as a draft until the teacher supplies its key', () => {
  const q = question();
  const draft = draftOf(q);
  draft.listCount = undefined;
  draft.objects[0].value.push({ text: '', blank: true });
  const edited = fillSchema.parse(applyMemoryDraft(q, draft));
  assert.equal(edited.memoryDiagram.listCount, undefined);
  assert.ok(incomplete(edited));
  assert.equal(edited.fields.at(-1).answer, undefined);
  assert.notEqual(edited.fields.at(-1).id, q.memoryDiagram.listCount.blankId);
});

test('invalid names, references, known cells and blank counts cannot be applied', () => {
  const q = question();
  function rejects(edit, message) {
    const draft = draftOf(q);
    edit(draft);
    assert.throws(() => applyMemoryDraft(q, draft), message);
  }
  rejects(({ variables }) => (variables[0].name = ' b '), /变量名/);
  rejects(({ variables }) => (variables[1].reference.text = 'id999'), /引用/);
  rejects(({ objects }) => (objects[0].id.text = ''), /对象的 ID/);
  rejects(({ objects }) => (objects[1].id.text = ' ID1 '), /不能重复/);
  rejects(({ objects }) => objects.pop(), /引用/);
  rejects(({ objects }) => (objects[1].value.text = ' '), /已知内容/);
  rejects(({ objects }) => (objects[1].value.text = 'x'.repeat(161)), /160/);
  rejects((draft) => {
    draft.variables = [];
    draft.objects.shift();
    draft.listCount = undefined;
  }, /作答空格/);
  rejects(({ objects }) => {
    for (let i = 0; i < 4; i++) {
      objects.push({
        id: { text: 'extra' + i, blank: false },
        pythonType: { text: 'list', blank: false },
        value: Array.from({ length: 24 }, () => ({ text: 'id1', blank: true })),
      });
    }
  }, /100/);
  assert.deepEqual(q, question());
});
