import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
const jiti = createJiti(import.meta.url);
const { activitySchema, publicBook } = await jiti.import('../../lib/teaching-activity.ts');
const { trainGraph, paperRequest, proposeActivity } = await jiti.import('../../lib/paper-plan.ts');
const { slopes } = await jiti.import('../../apps/native/src/data/teaching.ts');
const { erasePaper, markStroke } = await jiti.import('../../apps/native/src/lib/paper-strokes.ts');
const { inkPoint, inkFrames, readingKey, courseInkPrefix, insertNotePage, paperSheets } =
  await jiti.import('../../apps/native/src/data/paper-ink.ts');

const base = {
  operation: 'train',
  summary: '新增例题',
  pace: 'keep',
  hold: 0,
  steps: [],
  text: '',
  lines: 0,
};
test('the published motion template only accepts the validated physical model', () => {
  const graph = trainGraph();
  assert.deepEqual(proposeActivity(base, null), graph);
  for (const patch of [
    { a: 3 },
    { h: 0.5 },
    { max: 10 },
    { motion: { ...graph.motion, script: 'invalid' } },
    { motion: { ...graph.motion, hold: 11 } },
    { proof: 'a'.repeat(16) },
  ]) {
    assert.equal(activitySchema.safeParse({ ...graph, ...patch }).success, false);
  }
  assert.equal(activitySchema.safeParse(graph).success, true);
});
test('301 frames share the chat slope computation with no division by zero', () => {
  for (let n = 0; n <= 300; n++) {
    const h = (n - 200) / 100;
    const { tangent, secant } = slopes(trainGraph(), 2, h);
    assert.equal(tangent, 8);
    if (n === 200) assert.equal(secant, null);
    else assert.ok(Math.abs(secant - (8 + 2 * h)) < 1e-10);
  }
});
test('timing proposal leaves current graph and source lesson unchanged', () => {
  const original = trainGraph();
  const next = proposeActivity({ ...base, operation: 'timing', pace: 'slow', hold: 5 }, original);
  assert.deepEqual(next, trainGraph('slow', 5));
  assert.deepEqual(original, trainGraph());
  assert.throws(() => proposeActivity({ ...base, operation: 'timing' }, null));
  assert.throws(() => proposeActivity({ ...base, operation: 'steps', steps: ['x'] }, original));
});
test('agent cannot expose restricted answers, bypass review, or issue a publish action', () => {
  const answer = { kind: 'answer', prompt: 'q', answer: 'private', lines: 2, access: 'teacher' };
  const changed = proposeActivity({ ...base, operation: 'space', lines: 6 }, answer);
  assert.deepEqual(changed, { ...answer, lines: 6 });
  for (const plan of [
    base,
    { ...base, operation: 'publish' },
    { ...base, operation: 'space', access: 'self' },
    { ...base, operation: 'steps', steps: ['private'] },
  ]) {
    assert.throws(() => proposeActivity(plan, answer));
  }
  assert.equal(
    publicBook({
      version: 1,
      items: [{ activity: changed }, { activity: trainGraph(), review: 'check' }],
    }).items.length,
    0,
  );
  assert.equal(
    paperRequest.safeParse({ instruction: 'a', selection: '', current: answer, publish: true })
      .success,
    false,
  );
});
test('writing uses region coordinates across page zoom and viewport offsets', () => {
  const sample = { clientX: 280, clientY: 380, pressure: 0.4 };
  const p = inkPoint({ left: 40, top: 80, width: 480, height: 600 }, sample);
  assert.deepEqual(p, { x: 0.5, y: 0.5, pressure: 0.4 });
  assert.deepEqual(
    inkPoint(
      { left: 40, top: 80, width: 320, height: 400 },
      { ...sample, clientX: 200, clientY: 280 },
    ),
    p,
  );
});
test('whole-stroke eraser tests segments and frame history stays with its own diagram', () => {
  const mark = {
    anchor: 'a',
    frame: 200,
    tool: 'pen',
    width: 400,
    height: 200,
    points: [
      { x: 0, y: 0, pressure: 0.5 },
      { x: 1, y: 1, pressure: 0.5 },
    ],
  };
  const strokes = [markStroke(mark)];
  const eraser = { radius: 10, whole: true, highlighterOnly: false };
  const middle = { x: 200, y: 100 };
  const outside = { x: 200, y: 160 };
  assert.deepEqual(erasePaper(strokes, middle, middle, eraser), []);
  assert.deepEqual(erasePaper(strokes, outside, outside, eraser), strokes);
  assert.deepEqual(
    inkFrames(
      [
        mark,
        mark,
        { ...mark, anchor: 'b', frame: 22 },
        { ...mark, frame: 0 },
        { ...mark, frame: undefined },
      ],
      'a',
    ),
    [0, 200],
  );
});

test('reader keeps student progress and isolates teacher ink from preview and other revisions', () => {
  const scope = JSON.stringify(['user', 'mat135']);
  const keys = ['student', 'teacher', 'preview'].map((role) =>
    readingKey(scope, 'handout:6', 1, role),
  );
  assert.equal(keys[0], 'syntara.lesson.v1:' + JSON.stringify([scope, 'handout:6', 1]));
  assert.equal(new Set(keys).size, 3);
  for (const key of keys) {
    const prefix = courseInkPrefix(key);
    assert.ok(prefix);
    assert.deepEqual(
      keys.filter((other) => other.startsWith(prefix)),
      [key],
    );
  }
  assert.ok(!keys.includes(readingKey(scope, 'handout:6', 2, 'teacher')));
  assert.ok(
    !keys.includes(readingKey(JSON.stringify(['other', 'mat135']), 'handout:6', 1, 'teacher')),
  );
});

test('local note history includes older revisions of the signed-in course only', () => {
  const storage = (user, course, id, version) =>
    'syntara.lesson.v1:' + JSON.stringify([JSON.stringify([user, course]), id, version]);
  const prefix = courseInkPrefix(storage('a', 'course', 'id', 2));
  assert.ok(storage('a', 'course', 'id', 1).startsWith(prefix));
  assert.ok(storage('a', 'course', 'copy', 2).startsWith(prefix));
  assert.ok(!storage('b', 'course', 'id', 1).startsWith(prefix));
  assert.ok(!storage('a', 'course2', 'id', 1).startsWith(prefix));
  assert.equal(courseInkPrefix('syntara.lesson.v1:invalid'), undefined);
});

const { designRequest, checkDesign, illustrationOptions, squareCoefficient } = await jiti.import(
  '../../lib/paper-design.ts',
);
const { questionFigure, questionFrame } = await jiti.import('../../lib/handout-plan.ts');
const { readerBreaks } = await jiti.import('../../apps/native/src/data/handout-layout.ts');
test('illustrations are optional and cannot approximate a different function', () => {
  assert.deepEqual(illustrationOptions('Find the derivative of $f(x)=2x^{2}$.'), ['secant']);
  assert.equal(squareCoefficient('$f(x)=-x^2$'), -1);
  for (const text of [
    '$f(x)=2x^2+1/x$',
    '$f(x)=2x^2-1$',
    '$f(x)=x^3$',
    '$f(x)=0x^2$',
    '$f(x)=x^2$ and $f(x)=3x^2$',
  ])
    assert.deepEqual(illustrationOptions(text), []);
  assert.deepEqual(illustrationOptions('Explain the position and velocity of a moving car.'), [
    'motion',
  ]);
  assert.deepEqual(illustrationOptions('Velocity'), []);
});
test('the planner can select only declared anchors, not rewrite answers or publish', () => {
  const rows = ['motion', 'motion', 'steps'].map((kind, id) => ({
    id,
    role: 'body',
    text: 'data',
    options: [kind],
  }));
  const input = designRequest.parse({ task: 'design', rows });
  assert.ok(paperRequest.safeParse(input).success);
  assert.ok(!paperRequest.safeParse({ ...input, publish: true }).success);
  assert.ok(!paperRequest.safeParse({ ...input, rows: rows.slice(1) }).success);
  const step = { at: 2, kind: 'steps', why: '观察每一步', pace: 'normal', hold: 0, lines: 0 };
  const plan = { outline: [{ at: 0, text: '观察' }], checks: [], decisions: [step] };
  assert.deepEqual(checkDesign(input, plan), plan);
  assert.deepEqual(checkDesign(input, { ...plan, decisions: [] }).decisions, []);
  for (const patch of [
    { at: 0 },
    { kind: 'secant' },
    { at: -1 },
    { lines: 11 },
    { access: 'self' },
    { answer: 'new' },
    { script: 'code' },
  ]) {
    assert.throws(() => checkDesign(input, { ...plan, decisions: [{ ...step, ...patch }] }));
  }
  for (const list of [[step, step], [0, 1].map((at) => ({ ...step, at, kind: 'motion' }))])
    assert.throws(() => checkDesign(input, { ...plan, decisions: list }));
  assert.throws(() => checkDesign(input, { ...plan, checks: [{ at: 4, text: 'wrong row' }] }));
  assert.throws(() =>
    checkDesign(input, {
      ...plan,
      outline: [
        { at: 1, text: 'a' },
        { at: 0, text: 'b' },
      ],
    }),
  );
});
test('production notes, pending graphics and teacher-only answers stay out of student metadata', () => {
  const book = {
    version: 1,
    report: { outline: ['private'], checks: ['private'] },
    items: [{ id: 'a'.repeat(16), activity: trainGraph(), count: 5, review: 'check' }],
  };
  assert.deepEqual(publicBook(book), { version: 1, items: [] });
});
test('reveal slides use an isolated prompt diagram instead of an answer pair', () => {
  const frame = { kind: 'figure', page: 10, box: [10, 80, 800, 900] };
  const answer = { kind: 'answer', page: 10 };
  const prompt = { kind: 'body', page: 9 };
  assert.equal(questionFrame({ items: [prompt, frame, answer] }).page, 9);
  assert.equal(questionFrame({ items: [prompt, frame] }), undefined);
  const clean = { ...frame, page: 9 };
  assert.equal(questionFigure([{ items: [prompt, clean] }]), clean);
  assert.throws(() => questionFigure([{ items: [prompt, frame, answer] }]));
  assert.throws(() => questionFigure([{ items: [frame, clean] }]));
});
test('reading moves whole groups to a short tail and respects explicit breaks', () => {
  const row = (height, keep = false, page = false) => ({ height, keep, page, lift: 0 });
  const units = [row(410), row(60, true), row(300), row(135), row(390, false, true)];
  assert.deepEqual([...readerBreaks(units, 850)], [0, 1, 4]);
  units[3].page = true;
  assert.deepEqual([...readerBreaks(units, 850)], [0, 3, 4]);
  assert.deepEqual([...readerBreaks([row(400, true), row(200, false, true)], 850)], [0, 1]);
});

test('blank sheets keep the original ink anchors across middle and end insertions', () => {
  const first = insertNotePage([], 2, undefined, 'a');
  const second = insertNotePage(first, 2, 'a', 'b');
  const end = insertNotePage(second, 3, undefined, 'c');
  const middle = insertNotePage(end, 2, 'a', 'd');
  assert.deepEqual(first, [{ source: 2, id: 'a' }]);
  assert.deepEqual(paperSheets(3, JSON.parse(JSON.stringify(middle))), [
    { source: 1, id: '' },
    { source: 2, id: '' },
    { source: 2, id: 'a' },
    { source: 2, id: 'd' },
    { source: 2, id: 'b' },
    { source: 3, id: '' },
    { source: 3, id: 'c' },
  ]);
  assert.deepEqual(paperSheets(1, middle), [{ source: 1, id: '' }]);
  assert.deepEqual(paperSheets(2, []), [
    { source: 1, id: '' },
    { source: 2, id: '' },
  ]);
});
