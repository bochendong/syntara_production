import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { createHandoutStore } = load('../../apps/native/src/data/handout-practice-store.ts');
const diagram = {
  variables: [{ name: 'a', reference: { blankId: '1' }, position: { x: 25, y: 80 } }],
  objects: [
    { id: 'id1', pythonType: 'list', value: ['id2'] },
    { id: 'id2', pythonType: 'int', value: '3' },
  ],
};
const problems = ['first', 'second'].map((id) => ({
  id,
  type: 'fill_blank',
  publicContent: { memoryDiagram: diagram },
}));
const questions = new Map(
  problems.map(({ id }) => [
    id,
    {
      kind: 'memory',
      fields: [{ id: '1', points: 1, answer: 'teacher-secret' }],
      memoryDiagram: diagram,
    },
  ]),
);
const open = (scope = 'alice:lesson:v1') => createHandoutStore(scope, problems, questions);
const layout = { v0: { x: 0, y: 81.25 }, o1: { x: 10_000, y: 0 } };

function mockStorage(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  const items = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => items.set(key, value),
      removeItem: (key) => items.delete(key),
    },
  });
  return items;
}

test('moving nodes survives reopening within one question and does not alter answers or history', (t) => {
  const items = mockStorage(t);
  const answer = { kind: 'blanks', blanks: { 1: 'student-secret' } };
  const store = open();
  store.writeDraft('first', answer);
  const previous = new Map(items);
  store.writeMemoryLayout('first', layout);
  const reopened = open();
  assert.deepEqual(reopened.readMemoryLayout('first'), layout);
  assert.equal(reopened.readMemoryLayout('second'), undefined);
  assert.equal(open('bob:lesson:v1').readMemoryLayout('first'), undefined);
  assert.equal(open('alice:lesson:v2').readMemoryLayout('first'), undefined);
  assert.deepEqual(diagram.variables[0].position, { x: 25, y: 80 });
  assert.deepEqual(reopened.readDraft('first'), answer);
  assert.deepEqual(reopened.attempts('first'), []);
  assert.equal(reopened.hasUnsavedDraft('first'), false);
  reopened.writeMemoryLayout('first', {});
  assert.equal(store.readMemoryLayout('first'), undefined);
  assert.deepEqual(items, previous);
});

test('only in-bounds positions for actual variable and object keys reach storage', (t) => {
  const items = mockStorage(t);
  const store = open();
  store.writeMemoryLayout('first', {
    ...layout,
    v0: { ...layout.v0, answer: 'student-secret', aliases: ['teacher-secret'] },
    o0: { x: Infinity, y: 0 },
    o2: { x: 1, y: 1 },
    v1: { x: 2, y: 1 },
    v00: { x: 3, y: 1 },
    unexpected: { x: 4, y: 1 },
  });
  assert.equal(items.size, 1);
  const [[key, raw]] = items;
  assert.deepEqual(JSON.parse(raw), layout);
  assert.deepEqual(open().readMemoryLayout('first'), layout);
  for (const bad of ['{', 'null', '[]', ' '.repeat(8192) + raw]) {
    items.set(key, bad);
    assert.equal(store.readMemoryLayout('first'), undefined);
  }
  for (const x of [-1, 10_001, null, '1']) {
    items.set(key, JSON.stringify({ o0: { x, y: 2 }, v99: { x: 2, y: 2 } }));
    assert.equal(store.readMemoryLayout('first'), undefined);
  }
});

test('memory layout access is optional when browser storage is absent or blocked', (t) => {
  mockStorage(t);
  const store = open();
  function check() {
    assert.equal(store.readMemoryLayout('first'), undefined);
    store.writeMemoryLayout('first', layout);
    store.writeMemoryLayout('first', {});
    assert.equal(store.hasUnsavedDraft('first'), false);
  }
  delete globalThis.localStorage;
  check();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('Storage blocked');
    },
  });
  check();
});
