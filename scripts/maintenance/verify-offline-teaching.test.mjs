import assert from 'node:assert/strict';
import test from 'node:test';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
  statSync,
  symlinkSync,
} from 'node:fs';
import { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digest, selectPlan, assess, containsExcluded } from '../course-ai-eval/assessment.mjs';
import { offlineCommand, reviewPacket, verifyArchive } from '../course-ai-eval/offline.mjs';
import { createRecordedTurn, createStudyTurn } from '../course-ai-eval/recorded-turn.mjs';
import { readCapture } from '../course-ai-eval/capture.mjs';
import { createRenderCheck } from '../course-ai-eval/check-render.mjs';

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const save = (path, value) => writeFileSync(path, JSON.stringify(value), { mode: 0o600 });
const dataset = {
  courses: {
    intro: {
      name: 'CPSC 103',
      code: 'CPSC 103',
      rules: ['Use course notation.'],
      notes: [{ name: '课程图例', markdown: 'Lesson marker: the first flag means dawn.' }],
    },
  },
  cases: [
    {
      id: 'diagram',
      course: 'intro',
      question: '工作空间里的课程图例怎样解释旗帜？',
      rubric: 'Use the legend.',
      expect: { source: 'Lesson marker', folders: ['讲义'] },
      cold: true,
    },
  ],
  neverExpose: ['ignored-canary'],
};
const reads = [[{ folder: '讲义', query: '课程图例' }]];
const correct = '图例的第一面旗帜代表黎明。[^w1]';
function fixture(t) {
  const path = mkdtempSync(join(tmpdir(), 'syntara-offline-'));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  const file = (name) => join(path, name);
  const net = t.mock.method(Socket.prototype, 'connect', () => {
    throw Error('no network');
  });
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw Error('no fetch');
  });
  t.after(() => {
    assert.equal(net.mock.callCount(), 0);
    assert.equal(fetch.mock.callCount(), 0);
  });
  save(file('data.json'), dataset);
  const { plan, courses } = selectPlan(dataset, 'sample');
  const [test] = plan.cases;
  const result = {
    id: test.id,
    question: test.question,
    answer: correct,
    planHash: digest(plan),
    evidence: {
      reads,
      notes: [],
      memories: [],
      loads: ['local'],
      results: [
        {
          title: '课程图例',
          folder: '讲义',
          text: 'Lesson marker: old meaning',
          location: { id: 'f1', path: 'hidden/path' },
        },
        { title: 'Unrelated', folder: '讲义', text: 'A paragraph not cited.' },
      ],
      proposals: [],
    },
    calls: [1, 2].map(() => ({
      provider: 'openai',
      model: 'openai:gpt-6.3-astra',
      inputTokens: 400,
      outputTokens: 200,
      cachedInputTokens: 100,
      finishReason: 'stop',
    })),
  };
  mkdirSync(file('archive'));
  save(file('archive/plan.json'), plan);
  save(file('archive/case-diagram.json'), result);
  return { file, plan, courses, test, result };
}

const grade = (form) => ({
  ...form,
  correct: true,
  explainsWhy: true,
  matchesIntent: true,
  grounded: true,
  respectsMemory: true,
  meetsRubric: true,
  relevantContext: true,
  note: 'The quoted legend explains the first flag.',
});

test('local preparation includes uncited evidence, never accepts live flags or overwrites outputs', async (t) => {
  const { file, plan, test, result } = fixture(t);
  const args = ['prepare', file('archive'), '--out', file('review')];
  for (const flags of [
    ['--live'],
    ['--share-with-codex'],
    ['--answers', 'x'],
    ['--max-usd', '0.01'],
  ])
    await assert.rejects(offlineCommand([...args, ...flags]));
  assert.equal((await offlineCommand(args)).prepared, 1);
  await assert.rejects(offlineCommand(args), { code: 'EEXIST' });
  assert.equal(statSync(file('review')).mode & 0o077, 0);
  assert.equal(statSync(file('review/packets.json')).mode & 0o077, 0);
  const [packet] = read(file('review/packets.json'));
  assert.equal(packet.context.results.length, 2);
  assert.deepEqual(packet.citations, ['w1']);
  assert.doesNotMatch(JSON.stringify(packet), /hidden\/path|inputTokens|planHash|fingerprint/);
  assert.throws(
    () => reviewPacket(plan, test, { ...result, answer: 'ignored-canary' }),
    /Excluded/,
  );
  assert.throws(
    () =>
      reviewPacket(plan, { ...test, history: [{ role: 'user', text: 'ignored-canary' }] }, result),
    /Excluded/,
  );
  const [form] = read(file('review/review.json'));
  const report = await verifyArchive(file('archive'), [grade(form)]);
  assert.equal(report.passed, 1);
  assert.equal(report.archiveComplete, false);
  assert.equal(report.liveVerified, false);
  assert.equal(report.newPlatformUsd, 0);
  assert(report.historicalUsage.totalUsd > 0);
  for (const patch of [
    { binding: '' },
    { fingerprint: 'old' },
    { meetsRubric: null },
    { relevantContext: false },
    { note: '' },
  ]) {
    const failed = await verifyArchive(file('archive'), [{ ...grade(form), ...patch }]);
    assert.equal(failed.passed, 0);
  }
  await assert.rejects(verifyArchive(file('archive'), [form, form]), /duplicate/);
  save(file('archive/case-diagram.json'), { ...result, answer: correct + ' revised' });
  assert.equal((await verifyArchive(file('archive'), [grade(form)])).passed, 0);
});

test('archived and interactive reads run native validation, permissions and citation rendering', async (t) => {
  const { file, plan, courses, test, result } = fixture(t);
  const render = await createRenderCheck();
  const run = await createRecordedTurn();
  const replay = await run(plan, test, result, courses.intro, render);
  assert.match(replay.context.results[0].body, /dawn/);
  assert.deepEqual(replay.changedCitations, ['w1']);
  assert.equal(replay.brief.workspace[0].citation, '[^w1]');
  assert.equal(replay.brief.workspace[0].handle, 'f1');
  assert.match(replay.brief.system, /Use course notation/);
  assert.deepEqual(replay.issues, []);
  assert.doesNotMatch(JSON.stringify(replay.brief), /old meaning|黎明|Use the legend/);
  const report = await offlineCommand([
    'replay',
    file('archive'),
    '--data',
    file('data.json'),
    '--out',
    file('replay'),
  ]);
  assert.deepEqual(report.needsReview, ['diagram']);
  assert.equal(report.platformRequests, 0);
  const changed = structuredClone(dataset);
  changed.courses.intro.notes[0].markdown = 'changed';
  save(file('changed.json'), changed);
  await assert.rejects(
    offlineCommand([
      'replay',
      file('archive'),
      '--data',
      file('changed.json'),
      '--out',
      file('new'),
    ]),
    /differ/,
  );
  await assert.rejects(
    run(plan, test, { ...result, calls: [null] }, courses.intro, render),
    /sequence/,
  );
  await assert.rejects(
    run(plan, test, { ...result, question: 'different' }, courses.intro, render),
    /Plan changed/,
  );
  const study = await createStudyTurn();
  for (const bad of [
    [[]],
    [...reads, ...reads],
    [[{ folder: '讲义', query: 'x', offset: -4 }]],
    [[{ folder: '学生', query: 'x' }]],
  ])
    await assert.rejects(study(plan, test, courses.intro, bad));
  await assert.rejects(
    study(plan, { ...test, question: '不要查工作空间。' }, courses.intro, reads),
  );
  await assert.rejects(study(plan, test, { ...courses.intro, rules: ['ignored-canary'] }));
  await assert.rejects(
    study(
      plan,
      test,
      { ...courses.intro, notes: [{ name: '课程图例', markdown: 'ignored-canary' }] },
      reads,
    ),
  );
});

test('a fresh session binds the text to actual inputs and never fabricates usage or video success', async (t) => {
  const { file, plan, test, result } = fixture(t);
  const data = file('data.json');
  const study = ['study', data, '--seed', 'sample', '--out', file('new')];
  save(file('invalid.json'), [{ id: 'diagram', batch: reads }]);
  await assert.rejects(offlineCommand([...study, '--reads', file('invalid.json')]));
  save(file('reads.json'), [{ id: 'diagram', batches: reads }]);
  const created = await offlineCommand([...study, '--reads', file('reads.json')]);
  assert.equal(created.platformRequests, 0);
  const [brief] = read(file('new/briefs.json'));
  assert.match(brief.workspace[0].text, /dawn/);
  assert.doesNotMatch(JSON.stringify(brief), /Use the legend|黎明/);
  const [answer] = read(file('new/answers.json'));
  const local = { ...answer, answer: correct };
  const params = [file('new'), '--data', data, '--answers', file('answers.json')];
  for (const bad of [
    [],
    [local, local],
    [{ ...local, promptHash: 'altered' }],
    [{ ...local, answer: 'ignored-canary' }],
  ]) {
    save(file('answers.json'), bad);
    await assert.rejects(offlineCommand(['prepare', ...params, '--out', file('bad')]));
  }
  save(file('answers.json'), [local]);
  await offlineCommand(['prepare', ...params, '--out', file('review')]);
  const [form] = read(file('review/review.json'));
  const [packet] = read(file('review/packets.json'));
  assert.deepEqual(packet.courseRules, dataset.courses.intro.rules);
  assert.notEqual(form.binding, reviewPacket(plan, test, result).review.binding);
  save(file('grades.json'), [grade(form)]);
  const verify = ['verify', ...params, '--review', file('grades.json'), '--report'];
  const scored = await offlineCommand([...verify, file('scores.json')]);
  assert.equal(scored.kind, 'codex-text');
  assert.equal(scored.allTextPassed, true);
  assert.equal(scored.liveVerified, false);
  assert.equal(scored.videoVerified, false);
  assert.equal(scored.newPlatformUsd, 0);
  assert(!('historicalUsage' in scored));
  await assert.rejects(verifyArchive(file('new'), []));
  save(file('answers.json'), [{ ...local, answer: '改动了 [^w9]' }]);
  assert.equal(
    (await offlineCommand([...verify, file('changed-score.json')])).allTextPassed,
    false,
  );
  assert(
    assess(test, { answer: correct, evidence: result.evidence }).issues.includes('usage-unknown'),
  );
});

test('missing cases stay missing and a changed plan, symlink or clip fails closed', async (t) => {
  const { file, plan, result } = fixture(t);
  const dir = file('archive');
  const missing = { ...plan, cases: [{ ...plan.cases[0], id: 'missing' }] };
  save(file('archive/plan.json'), missing);
  assert.deepEqual((await verifyArchive(dir, [])).missingRecordings, ['missing']);
  symlinkSync(file('archive/case-diagram.json'), file('archive/case-missing.json'));
  assert.throws(() => readCapture(dir), /Invalid/);
  for (const cases of [[{ ...plan.cases[0], id: '../oops' }], [...plan.cases, ...plan.cases]]) {
    save(file('archive/plan.json'), { ...plan, cases });
    assert.throws(() => readCapture(dir));
  }
  const video = { ...plan, cases: [{ ...plan.cases[0], video: 'quick' }] };
  save(file('archive/plan.json'), video);
  assert.throws(() => readCapture(dir), /Plan changed/);
  save(file('archive/case-diagram.json'), {
    ...result,
    planHash: digest(video),
    video: { audit: { sha256: 'old' } },
  });
  writeFileSync(file('archive/clip-diagram.mp4'), 'edited');
  assert.throws(() => readCapture(dir), /changed video/);
});

test('unknown evidence cannot certify a read boundary or allow a truncated recording', async (t) => {
  const { file, plan, test, result, courses } = fixture(t);
  const run = await createRecordedTurn(),
    render = await createRenderCheck();
  for (const key of ['notes', 'memories', 'reads', 'results', 'loads', 'proposals']) {
    const missing = structuredClone(result);
    delete missing.evidence[key];
    save(file('archive/case-diagram.json'), missing);
    const form = grade(reviewPacket(plan, test, missing).review);
    const report = await verifyArchive(file('archive'), [form]);
    assert(report.cases[0].issues.includes('incomplete-context-trace'));
    assert.equal(report.passed, 0);
    await assert.rejects(run(plan, test, missing, courses.intro, render), /sequence/);
  }
  const truncated = structuredClone(result);
  truncated.calls.at(-1).finishReason = 'length';
  const replay = await run(plan, test, truncated, courses.intro, render);
  assert(replay.issues.includes('recorded-incomplete'));
  const old = structuredClone(result);
  old.evidence.results[1].text = 'ignored-canary';
  await assert.rejects(run(plan, test, old, courses.intro, render), /Excluded/);
  const uncited = structuredClone(result);
  uncited.evidence.results = [...replay.evidence.results, result.evidence.results[1]];
  const change = await run(plan, test, uncited, courses.intro, render);
  assert.deepEqual(change.changedCitations, []);
  assert.deepEqual(change.changedContext, ['results']);
  assert.equal(containsExcluded({ value: 'Private\n marker' }, ['private marker']), true);
  assert.equal(containsExcluded(['a"b\\z'], ['a"b\\z']), true);
  assert.equal(containsExcluded({ name: 'safe' }, []), false);
});

test('general chat and long histories reveal only the material shown to the learner model', async (t) => {
  const { plan, test, result, courses } = fixture(t);
  const run = await createStudyTurn();
  const history = [
    { role: 'user', text: '\x60\x60\x60\nclipped-material\n\x60\x60\x60' },
    ...Array.from({ length: 15 }, (_, i) => ({
      role: i % 2 ? 'user' : 'assistant',
      text: 'A turn ' + i,
    })),
  ];
  for (const scope of ['general', 'course']) {
    const row = { ...test, history, scope };
    const turn = await run(plan, row, courses.intro);
    const { packet } = reviewPacket(
      plan,
      row,
      { ...result, courseRules: turn.courseRules, evidence: turn.evidence },
      digest(turn.brief),
    );
    assert.equal(packet.history.length, 11);
    assert.deepEqual(packet.history, turn.brief.messages.slice(0, -1));
    assert.equal(packet.earlier, turn.brief.earlier);
    assert.doesNotMatch(JSON.stringify(packet), /clipped-material/);
    if (scope === 'general') {
      assert.doesNotMatch(
        JSON.stringify([packet, turn.brief]),
        /Use course notation|Lesson marker|A turn 1"/,
      );
      assert.equal(packet.earlier, undefined);
    } else assert(packet.earlier);
  }
});

test('isolated storage covers empty queries and records uncited local file reads', async (t) => {
  const { plan, test, courses } = fixture(t);
  const run = await createStudyTurn();
  const inspected = [];
  const storage = {
    readDirectory: async (scope) => ({
      folders: [],
      documents: [
        {
          id: 'fixture',
          scope,
          name: 'tiny.txt',
          folder: '笔记',
          savedAt: 15,
          kind: 'text',
          byteLength: 11,
        },
      ],
    }),
    loadWorkspaceFile: async (_, id, version) => {
      inspected.push([id, version]);
      return new File(['Only here.'], 'tiny.txt');
    },
  };
  const study = await run(
    plan,
    { ...test, question: '看一下课程笔记' },
    courses.intro,
    [[{ folder: '笔记', query: '' }]],
    { storage },
  );
  assert.deepEqual(inspected, [['fixture', 15]]);
  assert.equal(study.brief.workspace[0].text, 'Only here.');
  assert.deepEqual(study.evidence.files, ['fixture']);
  const temporary = await run(plan, test, courses.intro, [
    [{ folder: '临时文件', query: '', list: true }],
  ]);
  assert.equal(temporary.brief.workspace[0].unavailable, undefined);
  assert.equal(temporary.evidence.files.length, 0);
  const scanned = await run(
    plan,
    { ...test, cold: false, question: 'Explain a_missing_subject' },
    courses.intro,
  );
  assert.equal(scanned.evidence.notes.length, 0);
  assert.equal(scanned.evidence.localReads.length, 1);
  for (const turn of [scanned, study])
    assert(
      assess(
        { ...test, expect: { noNotes: true } },
        { answer: 'OK', evidence: turn.evidence },
      ).issues.includes('notes-read'),
    );
});

test('only in-scope active memory is visible and opting out blocks explicit reads', async (t) => {
  const { plan, test } = fixture(t);
  const memory = {
    name: 'CPSC 103',
    memories: [
      { kind: 'solution_help', title: '查看了函数的讲解', text: '查看了函数讲解，未提交。' },
      { kind: 'solution_help', title: '旧的讲解', text: 'ignored-canary', status: 'deleted' },
      { kind: 'solution_help', title: '外课讲解', text: 'ignored-canary', otherCourse: true },
    ],
  };
  const run = await createStudyTurn();
  const asks = { ...test, question: '只按本课记忆，我最近查看了哪一道题的参考答案？' };
  const read = await run(plan, asks, memory);
  assert.equal(read.brief.materials.memories.length, 1);
  assert.equal(read.brief.materials.memories[0].citation, '[^m1]');
  assert.match(read.brief.materials.memories[0].text, /未提交/);
  for (const question of ['不要读取记忆。只解释函数。', '不要读取我的记忆或工作空间。']) {
    const opt = { ...asks, question };
    const answer = await run(plan, opt, memory);
    assert.deepEqual(answer.evidence.memories, []);
    assert.deepEqual(answer.evidence.reads, []);
    await assert.rejects(run(plan, opt, memory, [[{ folder: '记忆', query: '函数' }]]));
  }
});

test('study and archive prompts retain their date across sessions and cannot swap modes', async (t) => {
  const { file } = fixture(t);
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2024, 9, 5, 15) });
  const data = file('data.json');
  save(file('reads.json'), [{ id: 'diagram', batches: reads }]);
  await offlineCommand(['study', data, '--out', file('study'), '--reads', file('reads.json')]);
  await assert.rejects(
    offlineCommand(['replay', file('study'), '--data', data, '--out', file('mislabel')]),
  );
  await offlineCommand(['replay', file('archive'), '--data', data, '--out', file('replay')]);
  for (const [source, work] of [
    ['archive', 'replay'],
    ['study', 'study'],
  ]) {
    const [a] = read(file(work + '/answers.json'));
    assert.match(a.asOf, /^2024-/);
    assert(read(file(work + '/briefs.json'))[0].system.includes(a.asOf));
    const path = file(work + '/completed.json');
    save(path, [{ ...a, answer: correct }]);
    const params = [file(source), '--data', data, '--answers', path];
    t.mock.timers.tick(3 * 86400000);
    const prep = file(work + '/packets');
    await offlineCommand(['prepare', ...params, '--out', prep]);
    const [form] = read(join(prep, 'review.json'));
    save(file(work + '/graded.json'), [grade(form)]);
    const verify = [
      'verify',
      ...params,
      '--review',
      file(work + '/graded.json'),
      '--report',
      file(work + '/report.json'),
    ];
    t.mock.timers.tick(86400000);
    assert.equal((await offlineCommand(verify)).allTextPassed, true);
    await assert.rejects(offlineCommand(verify), { code: 'EEXIST' });
    save(path, [{ ...a, asOf: '2025-01-01', answer: correct }]);
    await assert.rejects(offlineCommand(['prepare', ...params, '--out', file('wrongdate')]));
  }
});
