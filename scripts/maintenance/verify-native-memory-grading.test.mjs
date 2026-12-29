import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
const load = createJiti(import.meta.url);
const { gradeFill } = load('../../lib/word-question.ts');
const { memorySubmission } = load('../../lib/problem-bank/memory-grading.ts');
const diagram = {
  frames: ['__main__', 'add_item'],
  variables: [
    { name: 'a', reference: 'id1' },
    { name: 'items', frame: 1, reference: { blankId: '1' } },
  ],
  objects: [
    { id: 'id1', pythonType: 'list', value: ['id2', 'id3', { blankId: '2' }] },
    ...[2, 5, 7].map((n, i) => ({ id: 'id' + (i + 2), pythonType: 'int', value: String(n) })),
  ],
  listCount: { blankId: '3' },
};
const q = {
  kind: 'memory',
  points: 3,
  fields: ['id1', 'id4', '1'].map((answer, i) => ({ id: String(i + 1), answer, points: 1 })),
  memoryDiagram: diagram,
};
const correct = () => ({
  frames: ['__main__', 'add_item'],
  variables: [
    { name: 'items', frame: 1, reference: 'id4' },
    { name: 'a', frame: 0, reference: 'id4' },
  ],
  objects: [
    { id: 'id1', pythonType: 'int', value: '7' },
    { id: 'id3', pythonType: 'int', value: '2' },
    { id: 'id4', pythonType: 'list', value: ['id3', 'id2', 'id1'] },
    { id: 'id2', pythonType: 'int', value: '5' },
  ],
  listCount: '1',
});
test('stack bindings anchor the comparison, independent of layout, row order, creation order and ID spelling', () => {
  const drawing = correct();
  const positions = {
    ...drawing,
    objects: drawing.objects.map((o) => ({ ...o, position: { x: 777, y: 200 } })),
  };
  assert.deepEqual(memorySubmission(positions, {}), drawing);
  assert.equal(gradeFill(q, [], drawing).score, 3);
  drawing.listCount = '2';
  assert.equal(gradeFill(q, [], drawing).score, 2);
  assert.deepEqual(gradeFill(q, [], drawing).answers, ['1', '2']);
});
test('incorrect references, aliases, values, types, scopes, ordering, or extra objects cannot earn full credit', () => {
  const bad = [
    [(a) => a.variables.pop(), /缺少/],
    [(a) => (a.variables[0].frame = 0), /作用域/],
    [(a) => (a.frames[1] = 'other'), /栈帧/],
    [(a) => (a.variables[0].reference = 'x'), /不存在/],
    [(a) => (a.objects[0].id = 'id3'), /重复/],
    [(a) => (a.objects[0].pythonType = 'str'), /类型/],
    [(a) => (a.objects[0].value = '9'), /\[2\].*值/],
    [(a) => a.objects[2].value.reverse(), /\[0\]/],
    [(a) => a.objects[2].value.pop(), /数量/],
    [(a) => a.objects.push({ id: 'extra', pythonType: 'int', value: '0' }), /多余/],
    [
      (a) => {
        a.objects.push({ ...a.objects[2], id: 'copy' });
        a.variables[0].reference = 'copy';
      },
      /同一对象/,
    ],
    [(a) => (a.objects[2].value[1] = 'id3'), /共用/],
  ];
  for (const [change, pattern] of bad) {
    const a = correct();
    change(a);
    const result = gradeFill(q, [], a);
    assert.equal(result.score, 1);
    assert.match(result.feedback, pattern);
  }
});
test('self-references terminate, and equal but separate lists cannot collapse into aliases', () => {
  const loop = {
    ...q,
    memoryDiagram: {
      ...diagram,
      objects: [{ id: 'id1', pythonType: 'list', value: [{ blankId: '2' }] }],
    },
    fields: q.fields.map((f) => (f.id === '2' ? { ...f, answer: 'id1' } : f)),
  };
  const a = correct();
  a.objects = [{ id: 'id4', pythonType: 'list', value: ['id4'] }];
  assert.equal(gradeFill(loop, [], a).score, 3);
  a.objects[0].value = ['id9'];
  a.objects.push({ id: 'id9', pythonType: 'list', value: ['id4'] });
  assert.match(gradeFill(loop, [], a).feedback, /同一对象/);
  const separate = structuredClone(q);
  separate.memoryDiagram.objects.push({
    id: 'copy',
    pythonType: 'list',
    value: ['id2', 'id3', 'id4'],
  });
  separate.fields[0].answer = 'copy';
  assert.match(gradeFill(separate, [], correct()).feedback, /共用/);
});
test('same-named recursive frames stay distinct and set membership is unordered', () => {
  const recursion = structuredClone(q);
  const a = correct();
  recursion.memoryDiagram.frames.push('add_item');
  a.frames.push('add_item');
  recursion.memoryDiagram.variables.push({ name: 'items', frame: 2, reference: 'id2' });
  a.variables.push({ name: 'items', frame: 2, reference: 'id3' });
  recursion.memoryDiagram.objects[0].pythonType = 'set';
  a.objects[2].pythonType = 'set';
  a.objects[2].value.reverse();
  assert.equal(gradeFill(recursion, [], a).score, 3);
  a.objects[2].value[0] = 'id3';
  assert.ok(gradeFill(recursion, [], a).score < 3);
});
test('renaming an editable template object ID with all references remains equivalent', () => {
  const template = {
    ...q,
    memoryDiagram: {
      variables: [{ name: 'n', reference: { blankId: '1' } }],
      objects: [{ id: { blankId: '2' }, pythonType: 'int', value: '5' }],
    },
    points: 2,
    fields: [
      { id: '1', answer: 'id1', points: 1 },
      { id: '2', answer: 'id1', points: 1 },
    ],
  };
  assert.equal(gradeFill(template, ['id42', 'id42']).score, 2);
  assert.ok(gradeFill(template, ['id42', 'id43']).score < 2);
});
