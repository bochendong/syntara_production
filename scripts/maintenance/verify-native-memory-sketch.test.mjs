import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { emptySketch, combineSketch, addSketch, removeSketch, resizeSketch } = load(
  '../../apps/native/src/components/memory-sketch.ts',
);
const { memoryDiagramBlankIds, problemMemoryDiagramSchema } = load(
  '../../lib/problem-bank/memory-diagram.ts',
);
const base = {
  variables: [{ name: 'a', reference: { blankId: '1' } }],
  objects: [
    { id: 'id1', pythonType: 'int', value: '7' },
    { id: { blankId: '2' }, pythonType: 'list', value: ['id1'] },
  ],
  listCount: { blankId: 'sketch-1' },
};
const answers = { 1: 'id3', 2: ' ID2 ' };
const at = { x: 480, y: 83 };
const drop = (s, type, frame = 0) => addSketch(s, base, answers, type, at, frame);

test('overlay reserves given IDs, entered IDs and answer fields without changing the question', () => {
  const initial = emptySketch();
  const before = structuredClone({ initial, base, answers });
  assert.equal(combineSketch(base, initial), base);
  let s = drop(initial, 'variable');
  for (const type of [
    'int',
    'float',
    'bool',
    'str',
    'NoneType',
    'class',
    'list',
    'tuple',
    'set',
    'dict',
  ])
    s = drop(s, type);
  const view = combineSketch(base, s);
  assert.deepEqual(problemMemoryDiagramSchema.parse(view), view);
  assert.deepEqual(view.frames, ['__main__']);
  assert.deepEqual(view.variables[1].position, at);
  assert.equal(view.variables[1].name, 'b');
  assert.equal(view.objects[2].id, 'id4');
  assert.equal(new Set(view.objects.map((o) => o.id)).size, view.objects.length);
  assert.deepEqual(
    s.objects.map((o) => (Array.isArray(o.value) ? o.value.length : 1)),
    [1, 1, 1, 1, 1, 2, 2, 2, 2, 2],
  );
  const ids = memoryDiagramBlankIds(view);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(Object.keys(s.values).sort(), memoryDiagramBlankIds(s).sort());
  assert.ok(Object.values(s.values).every((v) => v === ''));
  assert.deepEqual({ initial, base, answers }, before);
  for (const key of ['o0', 'o1', 'v0', 'f0', 'o-1', 'bad', 'o02', 'o500']) {
    assert.equal(removeSketch(s, base, key), s);
    assert.equal(resizeSketch(s, base, key, 1), s);
  }
  assert.equal(drop(s, 'unsupported'), s);
});

test('object deletion clears incoming edges and private slots but retains scalar text and previous snapshots', () => {
  const s = ['variable', 'list', 'str', 'int'].reduce(
    (state, type) => drop(state, type),
    emptySketch(),
  );
  const [list, literal, removed] = s.objects;
  const ref = s.variables[0].reference.blankId;
  s.values[ref] = removed.id;
  s.values[list.value[0].blankId] = removed.id.toUpperCase();
  s.values[list.value[1].blankId] = list.id;
  s.values[literal.value.blankId] = removed.id;
  s.values[removed.value.blankId] = '12';
  const next = removeSketch(s, base, 'o4');
  assert.equal(next.values[ref], '');
  assert.equal(next.values[list.value[0].blankId], '');
  assert.equal(next.values[list.value[1].blankId], list.id);
  assert.equal(next.values[literal.value.blankId], removed.id);
  assert.ok(!(removed.value.blankId in next.values));
  assert.equal(s.values[ref], removed.id);
  assert.equal(s.values[removed.value.blankId], '12');
  assert.ok(!(ref in removeSketch(next, base, 'v1').values));
});

test('removing a draft call drops just its locals and renumbers surviving frames', () => {
  let s = drop(drop(emptySketch(), 'function'), 'function');
  s = drop(drop(s, 'variable', 1), 'variable', 2);
  const next = removeSketch(s, base, 'f1');
  assert.deepEqual(next.frames, [s.frames[1]]);
  assert.deepEqual(next.variables, [{ ...s.variables[1], frame: 1 }]);
  assert.equal(s.variables[1].frame, 2);
  assert.deepEqual(Object.keys(next.values), [s.variables[1].reference.blankId]);
  const final = removeSketch(next, base, 'f1');
  assert.equal(combineSketch(base, final), base);
  assert.equal(drop(final, 'variable', 5), final);
});

test('combined frame, variable, object and collection limits preserve identity on rejection', () => {
  for (const [type, count] of [
    ['function', 19],
    ['variable', 23],
    ['int', 30],
  ]) {
    let s = emptySketch();
    for (let i = 0; i < count; i++) {
      const next = drop(s, type);
      assert.notEqual(next, s);
      s = next;
    }
    assert.equal(drop(s, type), s);
    assert.ok(problemMemoryDiagramSchema.safeParse(combineSketch(base, s)).success);
  }
  let s = drop(emptySketch(), 'list');
  for (let i = 2; i < 24; i++) s = resizeSketch(s, base, 'o2', 1);
  assert.equal(s.objects[0].value.length, 24);
  assert.equal(resizeSketch(s, base, 'o2', 1), s);
  for (let i = 24; i > 0; i--) s = resizeSketch(s, base, 'o2', -1);
  assert.deepEqual(s.objects[0].value, []);
  assert.deepEqual(s.values, {});
  assert.equal(resizeSketch(s, base, 'o2', -1), s);
});
