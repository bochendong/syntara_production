import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { publicBook, readBook } = load('../../lib/teaching-activity.ts');
const { gradeFill } = load('../../lib/word-question.ts');
const { choiceRanges } = load('../../apps/native/src/data/choice-rows.ts');
const { createHandoutStore } = load('../../apps/native/src/data/handout-practice-store.ts');
const { gradeHandout, handoutProblems, lessonExercises, submitHandout } = load(
  '../../apps/native/src/data/handout-exam.ts',
);
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');
const { HandoutResponse, wordReviewPanels } = (() => {
  const { extensions } = createRequire(import.meta.url);
  const saved = { ...extensions };
  try {
    for (const ext of ['.css', '.webp']) extensions[ext] = () => {};
    return {
      ...load('../../apps/native/src/components/handout/HandoutResponse.tsx'),
      ...load('../../apps/native/src/components/problem-bank/WordReviewPanels.tsx'),
    };
  } finally {
    for (const ext of ['.css', '.webp']) {
      if (saved[ext]) extensions[ext] = saved[ext];
      else delete extensions[ext];
    }
  }
})();

const prompt = '代码执行后，补全变量引用、对象和列表数量。';
const starterCode = 'a = [7]\nb = a';
const diagram = {
  variables: [
    { name: 'a', reference: 'id10' },
    { name: 'b', reference: { blankId: '9' } },
  ],
  objects: [
    { id: 'id10', pythonType: { blankId: '4' }, value: [{ blankId: '2' }] },
    { id: 'id1', pythonType: 'int', value: { blankId: '8' } },
  ],
  listCount: { blankId: '3' },
};
const book = readBook(
  JSON.stringify({
    version: 1,
    items: [],
    fills: [
      {
        kind: 'memory',
        stem: 'trace',
        after: 'end',
        starterCode,
        memoryDiagram: diagram,
        // Field order is deliberately independent of the diagram's layout.
        fields: [
          { id: '4', answer: 'list', points: 1 },
          { id: '9', answer: 'id10', aliases: ['10'], points: 2 },
          { id: '8', answer: '7', points: 1 },
          { id: '2', answer: 'id1', points: 1 },
          { id: '3', answer: '1', points: 1 },
        ],
        points: 6,
      },
    ],
  }),
);

function read(activity) {
  const rows = ['trace', 'end'].map((id) => ({
    id,
    text: id === 'trace' ? prompt : '',
    style: '',
    list: false,
    table: false,
    picture: false,
    pictures: [],
  }));
  const nodes = rows.map(({ id }) => ({ localName: 'p', getAttributeNS: () => id }));
  const exercises = lessonExercises(rows, choiceRanges(nodes, activity.fills), 'CSC148');
  assert.deepEqual(
    exercises.map((e) => e.keepPrompt),
    [true],
  );
  return handoutProblems(rows, exercises, 'CSC148');
}

function render(problem, store = { readDraft: () => undefined, hasUnsavedDraft: () => false }) {
  return renderToStaticMarkup(createElement(HandoutResponse, { problem, handout: { store } }));
}

test('a Word memory question uses the platform diagram and keeps the Python listing visible', () => {
  const [problem] = read(book).problems;
  const content = problem.publicContent;
  assert.equal(problem.title, '内存模型题');
  assert.equal(content.type, 'fill_blank');
  assert.equal(content.handoutPrintedPrompt, true);
  assert.equal(content.stem, [prompt, '', '~~~python', starterCode, '~~~'].join('\n'));
  assert.equal(content.stemTemplate, content.stem);
  assert.equal(wordFieldsFor(content), undefined);
  const html = render(problem);
  assert.equal(html.match(/class="word-answer-code"/g).length, 1);
  assert.match(html.replace(/<[^>]*>/g, ''), /a = \[7\]\nb = a/);
  assert.match(html, /class="memory-model"/);
  assert.match(html, /aria-label="变量 b 引用"/);
  assert.match(html, /aria-haspopup="dialog"/);
  assert.match(html, /class="mc-element"><span>0<\/span>/);
  assert.doesNotMatch(html, /mc-dot|mc-wires|marker-end|data-edge|拖动圆点/);
  assert.match(html, /<select[^>]*data-blank-id="4"/);
  assert.equal(html.match(/data-blank-id=/g).length, 5);
  assert.match(
    html,
    /class="hl-heading".*?答案<\/button>.*?记录<\/button>.*?重置<\/button>.*?提交<\/button>/s,
  );
  assert.match(html, /<button[^>]*title="查看参考答案"[^>]*aria-pressed="false">/);
  assert.doesNotMatch(html, /<button[^>]*title="查看参考答案"[^>]*disabled/);
  const solution = renderToStaticMarkup(wordReviewPanels({ problem, locale: 'zh-CN' }).solution);
  assert.match(solution, /class="memory-model"/);
  assert.equal(solution.match(/>id10<\/code>/g).length, 3);
  assert.match(solution, />list<\/code>/);
  assert.doesNotMatch(solution, /<input|<select/);
});

test('a diagram can follow existing Word code, and partial keys stay hidden', () => {
  const draft = structuredClone(book);
  delete draft.fills[0].starterCode;
  delete draft.fills[0].fields[0].answer;
  const [problem] = read(draft).problems;
  assert.equal(problem.publicContent.stem, prompt);
  assert.equal(problem.grading.blanks, undefined);
  const html = render(problem);
  assert.match(html, /class="memory-model"/);
  assert.doesNotMatch(html, /word-answer-code|查看参考答案/);
  assert.doesNotMatch(html, /答案<\/button>/);
});

test('student drafts and per-cell grades survive reopening without exposing the private key', async (t) => {
  const { problems, questions } = read(readBook(JSON.stringify(publicBook(book))));
  const [problem] = problems;
  const { id } = problem;
  assert.deepEqual(problem.publicContent.memoryDiagram, diagram);
  assert.equal(problem.publicContent.starterCode, starterCode);
  assert.doesNotMatch(
    JSON.stringify([problem, questions.get(id)]),
    /acceptedAnswers|aliases|"answer"/,
  );
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  const values = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
  });
  const open = () => createHandoutStore('lesson', problems, questions);
  const answer = { kind: 'blanks', blanks: { 9: 'id99', 4: 'list', 8: '7', 2: 'id1', 3: '1' } };
  open().writeDraft(id, answer);
  assert.deepEqual(open().readDraft(id), answer);
  const html = render(problem, open());
  assert.match(html, /data-blank-id="9"[^>]+value="id99"/);
  assert.match(html, /<option value="list" selected=""/);
  assert.doesNotMatch(html, /查看参考答案/);
  assert.doesNotMatch(html, /答案<\/button>/);
  const grade = (id, answer) =>
    gradeHandout(
      questions.get(id),
      answer,
      async (_, selected) => gradeFill(book.fills[0], selected),
      problem,
    );
  const { attempt } = await submitHandout({ store: open(), grade }, id, answer);
  assert.equal(attempt.status, 'partial');
  assert.equal(attempt.score, 4 / 6);
  assert.deepEqual(attempt.result.cells, [
    { key: '4', correct: true },
    { key: '9', correct: false },
    { key: '8', correct: true },
    { key: '2', correct: true },
    { key: '3', correct: true },
  ]);
  assert.deepEqual(open().readDraft(id), answer);
  const revised = { kind: 'blanks', blanks: { ...answer.blanks, 9: '10' } };
  open().writeDraft(id, revised);
  assert.deepEqual(open().readDraft(id), revised);
  assert.equal(
    (await submitHandout({ store: open(), grade }, id, revised)).attempt.status,
    'passed',
  );
  assert.deepEqual(open().readDraft(id), revised);
  assert.equal(open().attempts(id).length, 2);
});

test('blank and template drawings survive switching and a submitted graph never gets a blanks-only score', async (t) => {
  const { addSketch, emptySketch, drawingBase } = load(
    '../../apps/native/src/components/memory-sketch.ts',
  );
  const { problems, questions } = read(readBook(JSON.stringify(publicBook(book))));
  const { id } = problems[0];
  const values = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => values.get(k) ?? null,
      setItem: (k, v) => values.set(k, v),
      removeItem: (k) => values.delete(k),
    },
  });
  const open = () => createHandoutStore('drawing', problems, questions);
  const template = { kind: 'blanks', blanks: { 9: 'id1' } };
  assert.equal(open().swapMemoryDraft(id, template), undefined);
  const blank = drawingBase(diagram, true);
  const at = { x: 380, y: 52 };
  let sketch = addSketch(emptySketch(), blank, {}, 'int', at, 0);
  sketch = addSketch(sketch, blank, {}, 'variable', { x: 24, y: 108 }, 0);
  sketch.values['sketch-1'] = '7';
  sketch.values['sketch-2'] = 'id1';
  const answer = {
    kind: 'blanks',
    blanks: {},
    drawing: { free: true, sketch, layout: { o0: at } },
  };
  open().writeDraft(id, answer);
  assert.deepEqual(open().readDraft(id), answer);
  assert.deepEqual(open().swapMemoryDraft(id, answer), template);
  assert.deepEqual(open().swapMemoryDraft(id, template), answer);
  const grade = (id, a) =>
    gradeHandout(
      questions.get(id),
      a,
      async (_, selected, drawing) => {
        assert.deepEqual(selected, []);
        assert.doesNotMatch(JSON.stringify(drawing), /position|layout|blankId|sketch-/);
        return gradeFill(book.fills[0], selected, drawing);
      },
      problems[0],
    );
  const saved = await submitHandout({ store: open(), grade }, id, answer);
  assert.equal(saved.attempt.status, 'failed');
  assert.equal(saved.attempt.result.autoGraded, true);
  assert.match(saved.attempt.result.feedback, /缺少/);
  assert.deepEqual(open().attempts(id)[0].answer, answer);
  assert.deepEqual(open().readDraft(id), answer);
  assert.equal(
    (await grade(id, { ...answer, drawing: { ...answer.drawing, free: false } })).status,
    'failed',
  );
  const full = {
    kind: 'blanks',
    blanks: { 3: '1' },
    drawing: {
      free: true,
      layout: {},
      sketch: {
        frames: [],
        variables: [
          { name: 'b', frame: 0, reference: 'id23' },
          { name: 'a', reference: 'id23' },
        ],
        objects: [
          { id: 'id13', pythonType: 'int', value: '7', position: { x: 401, y: 37 } },
          { id: 'id23', pythonType: 'list', value: ['id13'] },
        ],
        values: {},
      },
    },
  };
  const passed = await submitHandout({ store: open(), grade }, id, full);
  assert.equal(passed.attempt.status, 'passed');
  assert.equal(passed.attempt.score, 1);
  assert.equal(passed.attempt.result.autoGraded, true);
  assert.deepEqual(open().attempts(id)[0].answer, full);
  assert.equal(open().attempts(id)[1].status, 'failed');
  open().clearMemoryDrafts(id);
  assert.equal(open().swapMemoryDraft(id, answer), undefined);
});
