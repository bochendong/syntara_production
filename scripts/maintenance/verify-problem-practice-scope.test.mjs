import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
const {
  practiceLaunchForResults,
  adjacentPracticeProblem,
  recommendedPracticeIds,
  practiceTab,
  practiceTabLabel,
  practiceStatusPath,
} = jiti('../../apps/native/src/data/problem-practice-scope.ts');
const {
  matchesProblemFilters,
  namedMidtermYear,
  paperLabels,
  problemPaperSeries,
  usesCsc108PaperNames,
} = jiti('../../apps/native/src/data/problem-bank-filters.ts');
const rows = [
  {
    id: 'function-a1',
    chapterId: 'functions',
    difficulty: 'medium',
    type: 'choice',
    tags: ['TT1模拟A卷'],
  },
  {
    id: 'function-b',
    chapterId: 'functions',
    difficulty: 'medium',
    type: 'choice',
    tags: ['TT1模拟B卷'],
  },
  {
    id: 'function-a2',
    chapterId: 'functions',
    difficulty: 'hard',
    type: 'proof',
    tags: ['TT1模拟A卷'],
  },
  {
    id: 'relation-a1',
    chapterId: 'relations',
    difficulty: 'medium',
    type: 'choice',
    tags: ['TT1模拟A卷'],
  },
  {
    id: 'relation-a2',
    chapterId: 'relations',
    difficulty: 'hard',
    type: 'proof',
    tags: ['TT1模拟A卷'],
  },
].map((row) => ({ title: row.id, publicContent: {}, ...row }));
const base = { query: '', chapter: 'all', difficulty: 'all', type: 'all', series: '' };

test('opening a folder starts at Q1 and keeps one question number on each tab', () => {
  const first = { id: 'first', title: 'Q1 · Choose a data definition' };
  const second = { id: 'second', title: 'Q2 · The Purpose of the Reference Rule' };
  const launch = practiceLaunchForResults([first, second], undefined, 'Practice Examlet 3');
  assert.equal(launch.initialProblemId, first.id);
  assert.equal(adjacentPracticeProblem(launch.problemIds, first.id, 1), second.id);
  assert.equal(practiceTabLabel(first, launch).name, first.title);
  assert.equal(practiceTabLabel(second, launch).name, second.title);
  const nextPaper = { ...second, title: 'Q1 · Complete the HtDD' };
  const tab = practiceTabLabel(nextPaper, launch);
  assert.equal(tab.title, nextPaper.title);
  assert.equal(tab.name, 'Q2 · Complete the HtDD');
});

test('status path follows the selected set, sheet number and current question', () => {
  const first = { id: 'a', chapterName: 'Sets', title: 'Q9 · Union' };
  const second = { id: 'b', chapterName: 'Logic', title: 'Q1 · Implication' };
  const launch = practiceLaunchForResults([first, second], 'a', 'Midterm A');
  assert.equal(
    practiceStatusPath('MAT102', first, launch),
    'MAT102 › 题库 › 题目 › Midterm A › Q1 · Union',
  );
  assert.equal(
    practiceStatusPath('MAT102', second, launch),
    'MAT102 › 题库 › 题目 › Midterm A › Q2 · Implication',
  );
  assert.equal(
    practiceStatusPath('MAT102', second, { ...launch, title: undefined }),
    'MAT102 › 题库 › 题目 › Logic › Q2 · Implication',
  );
  assert.equal(
    practiceStatusPath('MAT102', first, { ...launch, title: '错题本', freshRound: true }),
    'MAT102 › 题库 › 错题本 › Q1 · Union',
  );
});

test('a bank tab resumes the current question without conflating a read-only card or another round', () => {
  const launch = practiceLaunchForResults(rows, rows[0].id, 'Sets');
  const card = { kind: 'problem', id: 'problem:' + rows[0].id, problemId: rows[0].id };
  const first = practiceTab([card], rows[0], launch);
  assert.notEqual(first.id, card.id);
  assert.equal(practiceTab([card, first], rows[0], launch), first);
  const second = { ...first, ...practiceTabLabel(rows[1], launch) };
  assert.equal(second.id, first.id);
  assert.equal(second.name, 'Q2 · function-b');
  assert.equal(practiceTab([second], rows[1], { ...launch, initialProblemId: rows[1].id }), second);
  assert.notEqual(practiceTab([second], rows[0], launch).id, first.id);
  const filtered = practiceLaunchForResults(rows.slice(0, 2), rows[0].id, 'Sets');
  assert.notEqual(practiceTab([first], rows[0], filtered).id, first.id);
  const fresh = { ...launch, freshRound: true };
  const redo = practiceTab([first], rows[0], fresh);
  assert.notEqual(redo.id, first.id);
  assert.notEqual(practiceTab([redo], rows[0], fresh).id, redo.id);
});

test('a recommendation opens only its own ids, preserving order and excluding unrelated selections', () => {
  const ids = recommendedPracticeIds(
    ['relation-a2', 'function-a1', 'relation-a2', 'other-course'],
    ['function-b', 'relation-a1'],
    rows,
  );
  assert.deepEqual(ids, ['relation-a2', 'function-a1']);
  const first = practiceLaunchForResults(
    ids.map((id) => ({ id })),
    ids[0],
    '推荐练习',
  );
  const reopened = practiceLaunchForResults(
    ids.map((id) => ({ id })),
    ids[0],
    '推荐练习',
  );
  assert.deepEqual(first, reopened);
  assert.equal(adjacentPracticeProblem(first.problemIds, 'function-a1', 1), null);
});

test('legacy recommendations use captured message selection only when explicit ids are absent', () => {
  assert.deepEqual(recommendedPracticeIds([], ['function-b', 'relation-a1'], rows), [
    'function-b',
    'relation-a1',
  ]);
  assert.deepEqual(recommendedPracticeIds(['missing'], ['function-b'], rows), []);
  assert.deepEqual(recommendedPracticeIds([], [], rows), []);
});

test('series launch captures the visible sequence across chapters and excludes other series', () => {
  const visible = rows.filter((row) =>
    matchesProblemFilters(row, { ...base, series: 'TT1模拟A卷' }),
  );
  const launch = practiceLaunchForResults(visible, 'function-a2', 'TT1模拟A卷');
  assert.deepEqual(launch.problemIds, ['function-a1', 'function-a2', 'relation-a1', 'relation-a2']);
  assert.deepEqual(launch.numbers, {
    'function-a1': 1,
    'function-a2': 2,
    'relation-a1': 3,
    'relation-a2': 4,
  });
  assert.equal(launch.title, 'TT1模拟A卷');
  assert.equal(launch.language, undefined);
  assert.equal(launch.initialProblemId, 'function-a2');
  assert.equal(adjacentPracticeProblem(launch.problemIds, 'function-a2', 1), 'relation-a1');
  visible.reverse();
  assert.equal(launch.problemIds[0], 'function-a1');
});

test('an explicitly named CSC108 midterm replaces its numeric fallback only', () => {
  const title = 'UTSG CSC 108 26F Midterm';
  const seriesRows = [
    { ...rows[0], tags: ['midterm', 'set-26', title] },
    { ...rows[3], tags: [title, 'set-26', 'midterm', 'set-03'] },
    { ...rows[1], tags: ['midterm', 'set-03'] },
    rows[4],
  ];
  const series = new Map(problemPaperSeries(seriesRows));
  assert.equal(series.get(title), 2);
  assert.equal(series.get('Midterm Set 03'), 2);
  assert.equal(series.get('TT1模拟A卷'), 1);
  assert(!series.has('Midterm Set 26'));
  assert.deepEqual(
    seriesRows
      .filter((row) => matchesProblemFilters(row, { ...base, series: title }))
      .map((row) => row.chapterId),
    ['functions', 'relations'],
  );
});

test('difficulty, type, chapter and series intersections define the entire practice scope', () => {
  for (const filters of [
    { difficulty: 'medium' },
    { difficulty: 'hard' },
    { type: 'proof' },
    { series: 'TT1模拟A卷', difficulty: 'medium', type: 'choice' },
    { chapter: 'relations', series: 'TT1模拟A卷', difficulty: 'hard', type: 'proof' },
  ]) {
    const visible = rows.filter((row) => matchesProblemFilters(row, { ...base, ...filters }));
    const launch = practiceLaunchForResults(visible, visible[0]?.id, '筛选结果');
    assert.deepEqual(
      launch.problemIds,
      visible.map((row) => row.id),
    );
    for (let i = 0; i < visible.length; i++) {
      assert.equal(
        adjacentPracticeProblem(launch.problemIds, visible[i].id, 1),
        visible[i + 1]?.id ?? null,
      );
      assert.equal(
        adjacentPracticeProblem(launch.problemIds, visible[i].id, -1),
        visible[i - 1]?.id ?? null,
      );
    }
  }
});

test('next never skips a completed question, wraps at the end or expands an unknown scope', () => {
  const ids = ['first', 'already-passed', 'third'];
  assert.equal(adjacentPracticeProblem(ids, 'first', 1), 'already-passed');
  assert.equal(adjacentPracticeProblem(ids, 'third', 1), null);
  assert.equal(adjacentPracticeProblem(ids, 'first', -1), null);
  assert.equal(adjacentPracticeProblem(ids, 'not-in-scope', 1), null);
  assert.equal(practiceLaunchForResults([], undefined, 'empty'), null);
  assert.equal(
    practiceLaunchForResults([{ id: 'first' }], 'absent', 'one').initialProblemId,
    'first',
  );
});

test('CSC108 review and renamed papers are independent series with no duplicate legacy labels', () => {
  const review = 'UTM Term Test 2 Review A';
  const quiz = 'UTSG Quiz 2 Review B';
  const mock = 'UTM Term Test 2 Mock A';
  const original = 'UTM Term Test 2 Original A';
  const midterm = 'UTSG Fall 2026 Midterm';
  const practice = 'UTSG Midterm Mock 01';
  const seriesRows = [
    { ...rows[0], tags: [review, 'TT2模拟A卷', mock, 'TT2原版模拟A卷', original] },
    { ...rows[1], tags: [quiz, 'Shared review'] },
    { ...rows[2], tags: [practice, 'midterm', 'set-01', 'set-02'] },
    { ...rows[3], tags: [midterm, 'UTSG CSC 108 26F Midterm', 'midterm', 'set-26'] },
    { ...rows[4], tags: ['TT2模拟A卷', 'UTM Term Test 2 Review'] },
  ];
  assert.deepEqual(Object.fromEntries(problemPaperSeries(seriesRows)), {
    'Midterm Set 02': 1,
    TT2模拟A卷: 1,
    [mock]: 1,
    [original]: 1,
    [review]: 1,
    [midterm]: 1,
    [practice]: 1,
    [quiz]: 1,
  });
  assert.deepEqual(
    seriesRows.filter((row) => matchesProblemFilters(row, { ...base, series: review })),
    [seriesRows[0]],
  );
  assert.deepEqual(
    seriesRows.filter((row) => matchesProblemFilters(row, { ...base, series: quiz })),
    [seriesRows[1]],
  );
});

test('CSC108 series use the same campus, year, exam and letter in both banks', () => {
  const utm = usesCsc108PaperNames({ name: 'UTM-CSC108', courseCode: 'UTM-CSC108' });
  const utsg = usesCsc108PaperNames({ name: 'UTSG-CSC108Y', courseCode: 'CSC108(4)' });
  assert(utm && utsg);
  assert(!usesCsc108PaperNames({ name: 'MAT102', courseCode: 'MAT102' }));

  const mock = 'UTM-2026-Term Test 2 Mock-A';
  const adapted = 'UTM-2024-Term Test 2 Adapted-A';
  const review = 'UTM-2026-Term Test 2 Review-A';
  const practice = 'UTSG-2026-Midterm Mock-H';
  const midterm = 'UTSG-2026-Midterm-A';
  const utmTags = ['TT2模拟A卷', 'TT2原版模拟A卷', 'UTM Term Test 2 Review A', 'midterm', 'set-08'];
  const utsgTags = [
    ...utmTags,
    'UTM Term Test 2 Mock A',
    'UTM Term Test 2 Original A',
    'UTSG Midterm Mock 08',
    mock,
  ];
  const expected = [mock, adapted, review, practice].sort();
  assert.deepEqual(paperLabels(utmTags, utm).sort(), expected);
  assert.deepEqual(paperLabels(utsgTags, utsg).sort(), expected);
  assert.deepEqual(paperLabels([midterm, 'UTSG Fall 2026 Midterm', 'midterm', 'set-26'], utsg), [
    midterm,
  ]);
  assert.equal(namedMidtermYear(midterm), '26');
  assert.deepEqual(paperLabels(['midterm', 'set-08']), ['Midterm Set 08']);
  assert(matchesProblemFilters({ ...rows[0], tags: utmTags }, { ...base, series: mock }, utm));
});
