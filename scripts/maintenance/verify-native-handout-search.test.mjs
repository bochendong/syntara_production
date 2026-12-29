import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = new URL('../../', import.meta.url);
const jiti = createJiti(import.meta.url, { alias: { '@': fileURLToPath(root) } });
const { skipsHandouts } = await jiti.import('../../apps/native/src/ai/handout-search.ts');
const { buildNativeChatContext, chunksOf } = await jiti.import(
  '../../apps/native/src/ai/context.ts',
);
const { readWorkspace, visibleWorkspace } = await jiti.import(
  '../../apps/native/src/ai/workspace.ts',
);
const { WorkspaceHandles } = await jiti.import('../../apps/native/src/ai/workspace-directory.ts');

function book(id, name, markdown, fields = {}) {
  const notebook = {
    id,
    name,
    kind: 'markdown',
    tags: [],
    courseId: 'course',
    updatedAt: 1,
    ...fields,
  };
  const section = {
    id: id + '-section',
    notebookId: id,
    title: name,
    order: 1,
    courseId: notebook.courseId,
    markdown,
  };
  return { notebook, markdownSections: [section], pages: [], assets: [] };
}

function fixture(docs, { cold = false, hidden = [], privateIds = [] } = {}) {
  const layers = {
    hidden: hidden.map((targetId) => ({ targetType: 'notebook', targetId })),
    privateNotebookIds: privateIds,
    problems: {},
  };
  const workspace = visibleWorkspace(
    {
      course: { id: 'course', name: 'CPSC 103' },
      notebooks: docs.map((doc) => doc.notebook),
      conversations: [],
      memories: [],
      problems: [],
    },
    layers,
  );
  const find = (id) => docs.find((d) => d.notebook.id === id);
  const remote = [],
    local = [];
  const ctx = {
    scope: '["learner","course"]',
    resetTimes: {},
    handles: new WorkspaceHandles(),
    phone: true,
    imageSlots: 0,
    workspace,
    layers,
    storage: { readDirectory: async () => ({ folders: [], documents: [] }) },
    repository: {
      loadCourseWorkspace: async () => workspace,
      loadNotebookDocument: async (id) => {
        local.push(id);
        const doc = find(id);
        return cold ? { ...doc, markdownSections: [] } : doc;
      },
    },
    syncedNotebook: async (id) => {
      remote.push(id);
      const doc = find(id);
      return { ...doc, notebookPages: doc.pages };
    },
  };
  const ask = async (text, overrides = {}) =>
    buildNativeChatContext({
      repository: ctx.repository,
      workspace,
      privateNotebookIds: privateIds,
      syncedNotebook: ctx.syncedNotebook,
      readableNotebooks: [],
      learningState: null,
      surface: 'phone',
      scheduleItems: [],
      history: [{ role: 'user', text }],
      ...overrides,
    });
  const read = async (request) =>
    (await readWorkspace(ctx, [{ folder: '讲义', ...request }])).results;
  return { ctx, ask, read, remote, local };
}

const titles = Array.from({ length: 6 }, (_, i) =>
  book('intro' + i, 'CPSC 103 · Lecture ' + (i + 1), 'The first 3 numbers are 1, 2, 3.'),
);
const composition = book(
  'functions',
  'CPSC 103 · Lecture 7 · Function Composition',
  'Function composition uses the output from one function as input to the next.',
);

test('a course code, code literals or prior conversation cannot turn an unrelated handout into evidence', async () => {
  const { ask } = fixture([...titles, composition]);
  const text = 'CPSC 103 的函数组合怎么理解？比如两个步骤，输入 1 和 2。';
  const result = await ask(text, {
    history: [
      { role: 'user', text: 'CPSC 103 The first numbers' },
      { role: 'assistant', text: 'The first 3 numbers are 1, 2, 3.' },
      { role: 'user', text },
    ],
  });
  assert.deepEqual(
    result.notes.map((n) => n.notebookId),
    ['functions'],
  );
  assert.match(result.notes[0].content, /input to the next/);
});

test('no match or a courtesy turn never attaches the last handout, even with long history', async () => {
  const greeting = book('greeting', '谢谢', '你好，感谢大家。谢谢！');
  const { ask, remote } = fixture([...titles, composition, greeting]);
  for (const text of [
    '谢谢',
    '课程群的地址在哪？',
    'Can you translate this greeting?',
    'CPSC 103',
  ]) {
    const result = await ask(text, {
      history: [
        { role: 'user', text: 'function composition input output' },
        { role: 'user', text },
      ],
    });
    assert.deepEqual(result.notes, [], text);
  }
  assert.deepEqual(remote, []);
});

test('automatic context stays inside progress and never mixes private notes into the course rules', async () => {
  const mine = book('mine', 'Function composition', 'personal function composition');
  const { ask, read, local } = fixture([mine, composition, ...titles], { privateIds: ['mine'] });
  const result = await ask('function composition');
  assert.deepEqual(
    result.notes.map((n) => n.notebookId),
    ['functions'],
  );
  assert.ok(!local.includes('mine'));
  const limited = await ask('function composition', {
    readableNotebooks: [titles[0].notebook],
    learningState: { completedNotebookCount: 1, currentNotebookId: titles[0].notebook.id },
  });
  assert.deepEqual(limited.notes, []);
  const [personal] = await read({ folder: '笔记', query: 'composition' });
  assert.match(personal.text, /personal/);
  const [handout] = await read({ query: 'composition' });
  assert.equal(handout.target.id, 'functions');
});

test('hiding every completed lecture does not reopen the syllabus for automatic recall', async () => {
  const { ask, remote, local } = fixture([...titles, composition], { hidden: ['intro0'] });
  const result = await ask('function composition', {
    learningState: { completedNotebookCount: 1, currentNotebookId: 'intro0' },
  });
  assert.deepEqual(result.notes, []);
  assert.ok(!result.progress.unset);
  assert.deepEqual(remote, []);
  assert.deepEqual(local, []);
});

test('only a matching public catalog entry may be fetched automatically, once per revision', async () => {
  const foreign = book('foreign', 'Function composition', 'foreign', { courseId: 'elsewhere' });
  const mine = book('mine', 'Function composition', 'secret');
  const { ask, remote } = fixture([mine, foreign, ...titles, composition], {
    cold: true,
    privateIds: ['mine'],
  });
  const result = await ask('课上函数组合是什么意思？');
  assert.deepEqual(
    result.notes.map((n) => n.notebookId),
    ['functions'],
  );
  assert.deepEqual(remote, ['functions']);
  await ask('function composition');
  await ask('What is a mermaid?');
  assert.deepEqual(remote, ['functions']);
});

test('catalog-only topic search spends the three archive reads on likely handouts first', async () => {
  const { read, remote } = fixture([...titles, composition], { cold: true });
  const [result] = await read({ query: '函数组合', related: ['function composition'] });
  assert.equal(remote[0], 'functions');
  assert.ok(remote.length <= 3);
  assert.equal(result.target.id, 'functions');
  assert.match(result.text, /output from one function/);
  assert.match(result.text, /尚未完整索引/);
  const [exact] = await read({ query: '函数组合', related: [] });
  assert.ok(exact.unavailable);
});

test('catalog downloads with the wrong version, course or notebook ID never become evidence', async () => {
  for (const wrong of [{ updatedAt: 9 }, { courseId: 'other' }, { id: 'other' }]) {
    const { ctx, ask, read } = fixture([composition], { cold: true });
    ctx.syncedNotebook = async () => ({
      ...composition,
      notebook: { ...composition.notebook, ...wrong },
      notebookPages: [],
    });
    assert.deepEqual((await ask('function composition')).notes, []);
    assert.ok((await read({ query: 'function composition' }))[0].unavailable);
  }
});

test('one inaccessible document does not prevent a supported explanation', async () => {
  const { ctx, ask } = fixture([titles[0], composition]);
  const get = ctx.repository.loadNotebookDocument;
  ctx.repository.loadNotebookDocument = async (id) => {
    if (id === 'intro0') throw new Error('offline');
    return get(id);
  };
  const { notes } = await ask('function composition');
  assert.equal(notes[0].notebookId, 'functions');
});

test('rank the whole visible catalog before applying the local notebook limit', async () => {
  const docs = [
    composition,
    ...Array.from({ length: 32 }, (_, i) =>
      book('extra' + i, 'Lecture ' + i, 'Unrelated material'),
    ),
  ];
  const { ask, local } = fixture(docs);
  const { notes } = await ask('function composition');
  assert.equal(notes[0].notebookId, 'functions');
  assert.ok(local.length <= 30);
});

test('cached passages do not auto-attach for isolated API words, example numbers or conversion notes', async () => {
  const docs = Array.from({ length: 9 }, (_, i) =>
    book(
      'cached-' + i,
      'Module ' + (i + 1),
      [
        '> 整理说明：练习内容和示例代码均按原文件保留。',
        '> 原文件提示：代码第 32 行在打印时未显示。',
        'The first example uses count as a variable. An error can print a warning.',
        'Walk through the data to break down the task.',
        'There are 32 lines and the average is 4.75. We use the test runner.',
        '## Composition\nFunction composition takes two functions.',
      ].join('\n\n'),
    ),
  );
  const { ask, read } = fixture(docs);
  for (const question of [
    '.count 是什么意思？',
    '第一个为什么 error？',
    '这题不是 32 行吗？n 结尾',
    '为什么 print() 打印字符串时不显示引号？',
    '这次先复习所有内容，保留练习题以后做。',
    '计算经过 (32, 4.75) 和 (17, 4) 两点的直线斜率。',
    'Why does my first test give an error?',
    'Could you break down why I got it wrong?',
    'Walk through this again please.',
    'What is chemical composition?',
  ])
    assert.deepEqual((await ask(question)).notes, [], question);
  // An explicit tool request still gets its exact substring search.
  assert.match((await read({ query: 'count', related: [] }))[0]?.text, /count/);
});

test('one generic term needs a course reference; nearby subject words get one paragraph', async () => {
  const data = [
    'An error can signal a failed precondition.',
    'Our cost model is an example of linear regression.',
    'The derivative gives the slope. 线性回归是一种统计模型。',
    'UNRELATED ' + 'long remaining text. '.repeat(80),
  ].join('\n\n');
  const { ask } = fixture([book('a', 'Module 8', data), book('b', 'Module 9', data)]);
  for (const [question, match] of [
    ['按讲义里的解释，error 是什么意思？', /failed precondition/],
    ['What is linear regression?', /linear regression/],
    ['什么是线性回归？', /线性回归/],
    ['CPSC 103 里的 derivative 是什么？', /gives the slope/],
  ]) {
    const { notes } = await ask(question);
    assert.equal(notes.length, 1, question);
    assert.match(notes[0].content, match);
    assert.doesNotMatch(notes[0].content, /UNRELATED/);
  }
});

test('automatic evidence preserves identifiers, quoted phrases, specific recipes and cold catalog reads', async () => {
  const docs = [
    book('recipe', 'How to Design Data', '## HtDD\nExamples are redundant in this case.'),
    book(
      'id',
      'Module 2',
      'find-best-path uses RouteNode. fn_for_route reads each stop. The cost of travel matters.',
    ),
    book('noise', 'Another lecture', 'Travel examples often refer to the trip cost.'),
  ];
  const { ask } = fixture(docs);
  for (const question of [
    'find-best-path',
    'RouteNode 的定义在哪儿？',
    '这里为什么用 fn_for_route？',
    '这里的 “cost of travel” 指什么？',
  ]) {
    const { notes } = await ask(question);
    assert.deepEqual(
      notes.map((n) => n.notebookId),
      ['id'],
      question,
    );
  }
  const { ask: cold, remote } = fixture(docs, { cold: true });
  assert.deepEqual((await cold('为什么是 32？')).notes, []);
  assert.deepEqual(remote, []);
  assert.match((await cold('HtDD 里哪些时候可以不写 examples？')).notes[0]?.content, /redundant/);
  assert.deepEqual(remote, ['recipe']);
});

test('a single academic subject can name a heading outside the vocabulary without selecting passing mentions', async () => {
  const { ask } = fixture([
    book('other', 'Unit A', 'We mentioned eigenvectors before.'),
    book(
      'class',
      'Unit B',
      '## Eigenvectors\n\nAn eigenvector is scaled by a linear transformation.',
    ),
  ]);
  const { notes } = await ask('What are eigenvectors?');
  assert.deepEqual(
    notes.map((n) => n.notebookId),
    ['class'],
  );
});

test('a mention of let is not evidence for a handout about athletes', async () => {
  const { ask, read } = fixture([book('d', 'Data', 'An athlete wants to complete her race.')]);
  assert.deepEqual((await ask('let')).notes, []);
  assert.ok((await read({ query: 'let', related: ['local binding'] }))[0].unavailable);
});

test('an explicit opt-out suppresses automatic and requested lecture reads for one turn', async () => {
  const { ask, ctx, local, remote, read } = fixture([composition], { cold: true });
  for (const text of [
    '不要查讲义，直接讲函数组合',
    '这次别看课件，解释函数组合。',
    'Explain function composition without using the lecture notes.',
  ]) {
    ctx.skipHandouts = skipsHandouts(text);
    assert.equal(ctx.skipHandouts, true);
    assert.deepEqual((await ask(text)).notes, []);
    assert.ok((await read({ query: 'function composition' }))[0].unavailable);
    assert.ok((await read({ list: true, query: '' }))[0].unavailable);
  }
  assert.deepEqual(local, []);
  assert.deepEqual(remote, []);
  ctx.skipHandouts = skipsHandouts('不要只看讲义，补充一个函数组合的例子。');
  assert.equal(ctx.skipHandouts, false);
  assert.equal((await ask('函数组合')).notes[0]?.notebookId, 'functions');
});

test('a brief follow-up inherits the last student topic in this conversation only', async () => {
  const { ask } = fixture([...titles, composition]);
  const history = [
    { role: 'user', text: '什么是函数组合？', conversationId: 'a' },
    { role: 'assistant', text: 'The first 3 numbers', conversationId: 'a' },
    { role: 'user', text: '再解释一下', conversationId: 'a' },
  ];
  const result = await ask('再解释一下', { history });
  assert.deepEqual(
    result.notes.map((note) => note.notebookId),
    ['functions'],
  );
  history.at(-1).conversationId = 'b';
  assert.deepEqual((await ask('再解释一下', { history })).notes, []);
});

test('a numbered topic works with leading zeroes, Chinese ordinals and worksheet references', async () => {
  const moduleBook = book('m6', 'Module_06', '# Module 6\n\nThree helper rules.');
  const worksheet = book('w7', 'Worksheet 07', 'W7.2 is an exercise on subject matter.');
  const { ask, remote } = fixture([...titles, moduleBook, worksheet], { cold: true });
  assert.equal((await ask('第六单元讲什么？')).notes[0]?.notebookId, 'm6');
  assert.equal((await ask('W7.2 讲什么？')).notes[0]?.notebookId, 'w7');
  assert.deepEqual(remote, ['m6', 'w7']);
});

test('a multi-word concept does not match incidental words in a different lesson', async () => {
  const { ask, read } = fixture([
    book(
      'other',
      'Module 2',
      'Prior knowledge helps to understand a function. 数组的下标从零开始。',
    ),
  ]);
  for (const query of ['knowledge domain shift', 'function composition', '函数组合']) {
    assert.deepEqual((await ask(query)).notes, [], query);
    assert.ok((await read({ query }))[0].unavailable, query);
  }
});

test('a later search can complete an incomplete index without fetching the same lectures again', async () => {
  const worksheets = titles.map((_, i) => book('w' + i, 'Worksheet ' + (i + 1), 'Prior knowledge'));
  const lectures = titles.map((_, i) => book('m' + i, 'Module ' + (i + 1), 'Prior knowledge'));
  const last = book('target', 'Module 7', 'A knowledge domain shift calls for a helper.');
  const { read, remote } = fixture([...worksheets, ...lectures, last], { cold: true });
  for (const query of ['knowledge domain shift', '知识领域转换']) {
    const result = (await read({ query }))[0];
    assert.ok(result.unavailable);
    assert.match(result.text, /尚未完整索引/);
  }
  const result = (await read({ query: 'domain shift' }))[0];
  assert.equal(result.target.id, 'target');
  assert.deepEqual(remote.slice(0, 7), [...lectures.map((d) => d.notebook.id), 'target']);
  assert.equal(new Set(remote).size, remote.length);
  assert.ok(remote.length <= 9);
});

test('a lecture beyond the automatic checkpoint can be read directly, a hidden one cannot', async () => {
  const { ask, read } = fixture([...titles, composition], { hidden: ['intro1'] });
  assert.deepEqual(
    (
      await ask('函数组合', {
        readableNotebooks: [titles[0].notebook],
        learningState: { completedNotebookCount: 1 },
      })
    ).notes,
    [],
  );
  assert.equal((await read({ query: 'Function Composition' }))[0].target.id, 'functions');
  assert.ok((await read({ query: 'Lecture 2' }))[0].unavailable);
});

test('legacy, full-text and named reads reject stale downloads and mixed course sections', async () => {
  const { ctx, read } = fixture([composition], { cold: true });
  const valid = ctx.syncedNotebook;
  ctx.syncedNotebook = async (id) => ({
    ...(await valid(id)),
    notebook: { ...composition.notebook, updatedAt: 8 },
  });
  assert.ok((await read({ query: 'Function Composition' }))[0].unavailable);
  assert.ok((await read({ query: '函数组合' }))[0].unavailable);
  ctx.handles = undefined;
  assert.ok((await read({ query: 'Function Composition' }))[0].unavailable);
  const doc = book('mixed', 'Topic', 'public paragraph');
  doc.markdownSections.push({
    ...doc.markdownSections[0],
    courseId: 'other',
    markdown: 'foreign paragraph',
  });
  assert.deepEqual(
    chunksOf(doc).map((c) => c.content),
    ['public paragraph'],
  );
});

test('short fenced examples stay with the explanation; long Unicode text respects the transport cap', () => {
  const sample = '\x60\x60\x60python\n@typecheck\n\ndef fn(n):\n    return n + 1\n\x60\x60\x60';
  const text =
    'A stub has a purpose. '.repeat(115) + '\n\n' + sample + '\n\n' + 'Details. '.repeat(85);
  const chunks = chunksOf(book('example', 'Functions', text));
  assert.equal(chunks.length, 2);
  assert.ok(chunks[0].content.endsWith(sample));
  const long = '👩‍🏫'.repeat(2100);
  const parts = chunksOf(book('unicode', 'Functions', 'a' + long));
  assert.equal(parts.map((p) => p.content).join(''), 'a' + long);
  assert.ok(parts.every((p) => p.content.length <= 5000 && p.content.isWellFormed()));
});

test('full text still supports single Han characters, math symbols and exact substrings', async () => {
  const { read } = fixture([book('t', 'Overview', '二叉树 ∑ athlete')]);
  for (const query of ['树', '∑']) assert.equal((await read({ query }))[0].target.id, 't');
  assert.ok((await read({ query: 'let' }))[0].unavailable);
  assert.equal((await read({ query: 'let', related: [] }))[0].target.id, 't');
});

test('the named lecture, its preceding definition and the same tool request resolve together', async () => {
  const distractors = titles.map((_, i) =>
    book('d' + i, '0' + (i + 1) + '_Data', 'Find a stop near the next station.'),
  );
  const lesson = book(
    'target',
    '12_Train_Routes',
    [
      '## Example 1\n(define-struct stop (id name))\n' + 'A'.repeat(2450),
      '(define (find-next-stop journey) ...)\n' + 'B'.repeat(2450),
      '## Variant\n(define-struct stop (id name city country))',
    ].join('\n\n'),
  );
  for (const [ordinal, overview] of [
    ['第 12 讲', true],
    ['第十二讲', false],
  ]) {
    const { ask, read, remote } = fixture([...distractors, lesson], { cold: true });
    const { notes } = await ask('按' + ordinal + '的 find-next-stop，Stop 里面有什么？');
    assert.deepEqual(remote, ['target']);
    assert.match(notes[0]?.content, /find-next-stop/);
    assert.ok(notes.some((n) => n.content.includes('stop (id name)')));
    assert.ok(!notes.some((n) => n.content.includes('country')));
    const [row] = await read({ query: 'find-next-stop', related: ['find next stop'], overview });
    assert.equal(row.target.id, 'target');
    assert.match(row.text, /find-next-stop/);
    assert.equal(remote[1], 'target');
  }
});

test('a direct numbered request works when the title alone carries the number', async () => {
  const lesson = book(
    'named',
    '[EN] 12_Transit',
    'The route starts with find-next-stop and a timetable.',
  );
  const docs = [
    ...titles,
    lesson,
    book('other', '13_Time', 'The find-next-stop variant uses GPS.'),
  ];
  const { ask, read, remote } = fixture(docs, { cold: true });
  const summary = await ask('请概括第十二讲的内容。');
  assert.equal(summary.notes[0]?.notebookId, 'named');
  assert.deepEqual(remote, ['named']);
  assert.equal((await read({ query: '第12讲' }))[0].target.id, 'named');
  const [direct] = await read({ query: 'Lecture 12', related: ['find-next-stop'], overview: true });
  assert.equal(direct.target.id, 'named');
  assert.match(direct.text, /timetable/);
  assert.doesNotMatch(direct.text, /GPS/);
  const [list] = await read({ query: '第 12 讲', list: true });
  assert.match(list.text, /12_Transit/);
  assert.doesNotMatch(list.text, /13_Time/);
});

test('a standalone two-character Chinese topic can select a matching catalog title', async () => {
  const { ask, remote } = fixture([...titles, book('math', '导数', '导数定义需要取极限。')], {
    cold: true,
  });
  assert.equal((await ask('导数')).notes[0]?.notebookId, 'math');
  assert.deepEqual(remote, ['math']);
});

test('a list request opens the one explicitly named source, never a same-named item in the other folder', async () => {
  const docs = [
    book('lesson', '抽象', 'LECTURE_CONTENT'),
    book('private', '抽象', 'PRIVATE_CONTENT'),
  ];
  const { ctx, read, local } = fixture(docs, { privateIds: ['private'] });
  ctx.question = '请根据讲义《抽象》解释内容，再给我做笔记';
  const listing = { query: '抽象', list: true };
  for (const overview of [false, true]) {
    const [wrong] = await read({ ...listing, folder: '笔记', overview });
    assert.doesNotMatch(wrong.text, /PRIVATE_CONTENT/);
    assert.ok(!local.includes('private'));
  }
  const [lecture] = await read(listing);
  assert.match(lecture.text, /LECTURE_CONTENT/);
  ctx.question = '请查我的笔记《抽象》写了什么，再对照一下讲义';
  const [wrong] = await read(listing);
  assert.doesNotMatch(wrong.text, /LECTURE_CONTENT/);
  const [personal] = await read({ ...listing, folder: '笔记' });
  assert.match(personal.text, /PRIVATE_CONTENT/);
});

test('personal documents cannot be read through a temporary alias, including cached handles and search', async () => {
  const { ctx, read } = fixture([]);
  const saved = { id: 'agent-17', folder: '笔记', kind: 'text', name: 'Private.md', savedAt: 9 };
  const uploads = [
    { id: 'upload:19', name: 'Attachment.md', kind: 'image', scope: ctx.scope, savedAt: 2 },
  ];
  let fileReads = 0;
  ctx.storage = {
    readDirectory: async () => ({ folders: [], documents: [saved] }),
    listChatFiles: async () => uploads,
    loadWorkspaceFile: async () => {
      fileReads++;
      return new File(['Private_Canary'], saved.name);
    },
  };
  const query = { folder: '临时文件', query: 'Private_Canary', related: [] };
  const [found] = await read(query);
  assert.match(found.text, /Private_Canary/);
  assert.equal(fileReads, 1);
  ctx.question = '不要读取我的笔记，只列出本轮临时文件。';
  const [list] = await read({ folder: '临时文件', query: '', list: true });
  assert.match(list.text, /Attachment\.md/);
  assert.doesNotMatch(list.text, /Private/);
  for (const request of [
    query,
    { ...query, overview: true },
    { folder: '临时文件', query: '', id: found.location.id },
    { folder: '临时文件', query: 'Private.md' },
  ]) {
    const [blocked] = await read(request);
    assert.doesNotMatch(blocked.text, /Private_Canary/);
    assert.notEqual(blocked.target?.id, saved.id);
  }
  assert.equal(fileReads, 1);
  ctx.question = '请读我的笔记';
  assert.match((await read(query))[0].text, /Private_Canary/);
});

test('opted-out notebooks do not reappear in progress, linked memories or question-bank references', async () => {
  for (const [id, question] of [
    ['mine', '不要读取我的笔记，解释函数组合'],
    ['lesson', '不要查讲义，解释函数组合'],
  ]) {
    const docs = [
      book('mine', 'PRIVATE_TITLE', 'private'),
      book('lesson', 'LECTURE_TITLE', 'lesson'),
    ];
    const subject = docs.find((doc) => doc.notebook.id === id).notebook;
    const { ctx, read, ask } = fixture(docs, { privateIds: ['mine'] });
    ctx.phone = false;
    ctx.repository.listProblemProgress = async () => [];
    ctx.repository.loadProblemDocument = async () => null;
    ctx.workspace.problems = [
      {
        id: 'q',
        title: 'Q1',
        status: 'published',
        courseId: 'course',
        notebookId: id,
        tags: [],
        publicContent: { stem: 'Visible exercise' },
      },
    ];
    ctx.workspace.memories = [
      {
        id: 'memory',
        title: '函数组合',
        kind: 'mistake',
        scope: 'course',
        text: 'LINKED_SECRET',
        courseId: 'course',
        status: 'active',
        notebookId: id,
        sourceReferences: [],
        updatedAt: 1,
      },
    ];
    const request = { folder: '题库', query: 'Q1' };
    assert.ok((await read(request))[0].text.includes(subject.name));
    ctx.question = question;
    const [result] = await read(request);
    assert.match(result.text, /Visible exercise/);
    assert.ok(!result.text.includes(subject.name));
    const context = await ask(question, {
      readableNotebooks: [subject],
      learningState: { completedNotebookCount: 1, currentNotebookId: id },
    });
    assert.ok(!JSON.stringify(context).includes(subject.name));
    assert.deepEqual(context.memories, []);
    assert.ok((await read({ folder: '记忆', query: '函数组合' }))[0].unavailable);
    assert.ok(!context.progress?.unset);
  }
});

test('renaming a document invalidates its handle, body and index even if the version was retained', async () => {
  const { ctx, read } = fixture([]);
  const file = { id: 'stable-id', folder: '讲义', kind: 'text', name: 'Original.md', savedAt: 7 };
  ctx.storage = {
    readDirectory: async () => ({ folders: [], documents: [{ ...file }] }),
    loadWorkspaceFile: async () => new File([file.name + ' terminology'], file.name),
  };
  const search = { query: 'terminology', related: [] };
  const [first] = await read(search);
  assert.match(first.text, /Original/);
  file.name = 'Replacement.md';
  assert.ok((await read({ query: '', id: first.location.id }))[0].unavailable);
  const [replacement] = await read(search);
  assert.match(replacement.text, /Replacement/);
  assert.doesNotMatch(JSON.stringify(replacement), /Original/);
});

test('automatic retrieval drops cached excerpts when the notebook metadata changes', async () => {
  const original = book('lesson', 'Original', 'function composition ORIGINAL');
  const docs = [original];
  const { ctx, ask } = fixture(docs);
  assert.match((await ask('函数组合')).notes[0].content, /ORIGINAL/);
  const replacement = book('lesson', 'Replacement', 'function composition UPDATED');
  docs[0] = replacement;
  ctx.workspace.notebooks = [replacement.notebook];
  const { notes } = await ask('函数组合');
  assert.equal(notes[0].notebook, 'Replacement');
  assert.match(notes[0].content, /UPDATED/);
});

test('an offline directory and paged overviews never open a different root for a named document', async () => {
  const { ctx, read, local } = fixture(
    [
      book('lesson', '抽象', 'LECTURE_CONTENT'),
      book('mine', '抽象', 'PRIVATE_CONTENT'),
      book('mine2', '抽象2', 'PRIVATE_CONTENT_2'),
    ],
    { privateIds: ['mine', 'mine2'] },
  );
  ctx.storage.readDirectory = async () => {
    throw new Error('offline');
  };
  ctx.question = '请根据讲义《抽象》解释内容，再给我做笔记';
  for (const offset of [0, 1]) {
    const [wrong] = await read({
      folder: '笔记',
      query: '抽象',
      list: true,
      overview: true,
      offset,
    });
    assert.equal(wrong.unavailable, true);
    assert.doesNotMatch(wrong.text, /PRIVATE_CONTENT/);
  }
  assert.deepEqual(local, []);
});

test('workspace handles and excerpts are refreshed when only notebook metadata changes', async () => {
  const docs = [
    book('lesson', 'Same title', 'function composition ORIGINAL', { tags: ['originalTag'] }),
  ];
  const { ctx, ask, read } = fixture(docs);
  const search = { query: 'composition', related: [], overview: true };
  const [original] = await read(search);
  assert.match(original.text, /ORIGINAL/);
  assert.match((await ask('函数组合')).notes[0].content, /ORIGINAL/);
  docs[0] = book('lesson', 'Same title', 'function composition CURRENT', { tags: ['currentTag'] });
  ctx.workspace.notebooks = [docs[0].notebook];
  assert.ok((await read({ query: '', id: original.location.id }))[0].unavailable);
  const [fresh] = await read(search);
  assert.match(fresh.text, /CURRENT/);
  assert.doesNotMatch(fresh.text, /ORIGINAL|originalTag/);
  assert.match((await ask('函数组合')).notes[0].content, /CURRENT/);
});

test('personal file links and topic tags disappear from a cached lecture overview on opt-out', async () => {
  const docs = [
    book('mine', 'PRIVATE_TITLE', 'PRIVATE_CONTENT', { tags: ['binarySearch'] }),
    book('public', 'Intro to binarySearch', 'Learn the way to search.'),
  ];
  const { ctx, read, local } = fixture(docs, { privateIds: ['mine'] });
  const request = { query: 'Intro', list: true, overview: true };
  const [first] = await read(request);
  assert.match(first.text, /PRIVATE_TITLE/);
  assert.match(first.text, /"concepts":\[[^\]]*"binarySearch"/);
  ctx.question = '请避免看我的私密文件，不要读取我的笔记。';
  const [second] = await read(request);
  assert.match(second.text, /Intro to binarySearch/);
  assert.doesNotMatch(second.text, /PRIVATE_TITLE|"concepts":\[[^\]]*"binarySearch"/);
  assert.deepEqual(local, ['public']);
});

test('legacy reads isolate cached notebook content across account and folder changes', async () => {
  const docs = [book('lesson', 'Intro', 'ACCOUNT_ONE')];
  const { ctx, read } = fixture(docs);
  ctx.handles = undefined;
  const request = { query: 'Intro' };
  assert.match((await read(request))[0].text, /ACCOUNT_ONE/);
  ctx.scope = '["second","course"]';
  docs[0] = book('lesson', 'Intro', 'ACCOUNT_TWO');
  assert.match((await read(request))[0].text, /ACCOUNT_TWO/);
  ctx.layers.privateNotebookIds = ['lesson'];
  docs[0] = book('lesson', 'Intro', 'PERSONAL');
  assert.match((await read({ ...request, folder: '笔记' }))[0].text, /PERSONAL/);
  assert.ok((await read(request))[0].unavailable);
});

test('server excludes automatic excerpts of unknown origin on personal opt-out and retains visible class handouts', async () => {
  const { nativeChatRequestSchema } = await jiti.import(
    '../../features/native-ai/server/schema.ts',
  );
  const { respectContextChoices, createNativeChatTools } = await jiti.import(
    '../../features/native-ai/server/tools.ts',
  );
  const { nativeChatMaterials } = await jiti.import('../../features/native-ai/server/prompt.ts');
  const question = '不要读取我的笔记，只按讲义解释函数组合。';
  const { ask, local } = fixture(
    [
      composition,
      book('mine', 'Lecture 7', 'PRIVATE function composition'),
      book('hidden', 'Lecture 7', 'HIDDEN function composition'),
    ],
    { privateIds: ['mine'], hidden: ['hidden'] },
  );
  const context = await ask(question);
  assert.deepEqual(local, ['functions']);
  assert.equal(context.notes.length, 1);
  const legacy = {
    id: 'old-section',
    notebookId: 'mine',
    notebook: 'Lecture 7',
    title: 'Intro',
    content: 'PRIVATE',
  };
  const parsed = (q, notes) =>
    nativeChatRequestSchema.parse({
      requestId: 'probe',
      surface: 'desktop',
      course: { id: 'course', name: 'CPSC 103' },
      messages: [{ role: 'user', text: q }],
      context: { ...context, notes, workspace: { access: 'read', readsLeft: 1 } },
    });
  const labelOnly = { ...legacy, notebookId: undefined, folder: '讲义' };
  assert.deepEqual(respectContextChoices(parsed(question, [labelOnly])).context.notes, []);
  const old = parsed(question, [legacy]);
  assert.deepEqual(respectContextChoices(old).context.notes, []);
  const current = parsed(question, [legacy, ...context.notes]);
  const filtered = respectContextChoices(current);
  const { notes } = JSON.parse(nativeChatMaterials(filtered));
  assert.deepEqual(
    notes.map((n) => [n.id, n.citation]),
    [[context.notes[0].id, '[^1]']],
  );
  assert.match(notes[0].content, /input to the next/);
  assert.doesNotMatch(JSON.stringify(filtered), /PRIVATE|HIDDEN/);
  assert.equal(respectContextChoices(parsed('讲解函数组合', [legacy])).context.notes.length, 1);
  for (const q of ['不要看讲义', '不要看笔记和讲义', '不要查工作空间']) {
    assert.deepEqual(respectContextChoices(parsed(q, current.context.notes)).context.notes, []);
  }
  const blocked = createNativeChatTools(filtered, { actions: [] });
  assert.equal(
    (await blocked.read_workspace.execute({ requests: [{ folder: '笔记', query: 'Lecture 7' }] }))
      .ok,
    false,
  );
  assert.equal(blocked.propose_note, undefined);
});

// Run the actual course send path up to the transport boundary. Use local
// doubles for the file catalog, platform and UI. No model or browser needed.
function replyFixture({
  docs = [],
  hidden = [],
  lookup,
  source,
  question = '你好',
  practice = false,
  onText = () => {},
  setThinkingRecall = () => {},
  stream,
} = {}) {
  const { ctx } = fixture(docs, { hidden });
  ctx.repository.listProblemProgress = async () => [];
  const activeScope = { current: ctx.scope };
  const sent = [];
  const path = new URL('apps/native/src/components/course-workspace/request-course-reply.ts', root);
  const program = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mocks = {
    '../../lib/course-layers': { readCourseLayers: () => ctx.layers },
    '../../data/problem-bank-round': { bankResetTimes: () => ({}) },
    '../../data/chat-sync': { isPlatformCourse: async () => false },
    '../../data/platform-api-client': {},
    '../../data/problem-sync': {},
    '../../data/workspace-files': {
      getWorkspaceFolder: async () => lookup?.(activeScope) ?? '笔记',
    },
    '../problem-bank/ProblemAgentCoach': {},
    '../../ai/workspace-organize': {},
    '../../ai/workspace-edit': {},
    '../../ai/chat': {
      detectChatSurface: () => 'desktop',
      streamNativeChat: async (payload, options, onDelta) => {
        sent.push({ payload, practiceSource: options.practiceSource });
        if (stream) await stream(options, onDelta);
        return { text: 'ok' };
      },
    },
  };
  const mod = {};
  Function(
    'exports',
    'require',
    program,
  )(mod, (dep) => mocks[dep] ?? jiti(fileURLToPath(new URL(dep, path))));
  const messages = [{ role: 'user', text: question, conversationId: 'thread' }];
  const send = () =>
    mod.requestCourseReply({
      context: {
        workspace: {
          ...ctx.workspace,
          course: { ...ctx.workspace.course, description: '', language: 'zh-CN' },
        },
        activeScope,
        wordScope: ctx.scope,
        currentSource: source,
        dirty: new Set(),
        courseLearningState: null,
        scheduleItems: [],
        courseStrength: 'medium',
        phoneLayout: false,
        agentAccess: 'confirm',
        canAskStudents: false,
      },
      repository: ctx.repository,
      conversationId: 'thread',
      history: messages,
      compact: { messages },
      problem: null,
      problemMove: 'ask',
      requestImages: [],
      requestFiles: [],
      optimisticAssistantId: 'mock',
      turn: practice ? { practice: true } : undefined,
      onText,
      setThinkingRecall,
    });
  return { send, sent };
}

test('workspace reads restore the handout indicator without streaming status text into the answer', async () => {
  const states = [];
  const text = [];
  const { send } = replyFixture({
    docs: [composition],
    question: '函数组合怎么理解？',
    setThinkingRecall: (state) => states.push(state),
    onText: (value) => {
      if (value) text.push(value);
    },
    async stream({ onReading, readWorkspace }, onDelta) {
      onReading();
      await readWorkspace([{ folder: '讲义', query: '函数组合' }], {
        imageSlots: 0,
        resultSlots: 1,
      });
      onDelta('ok');
    },
  });
  await send();
  const recall = { messageId: 'mock', hasHandouts: true, hasMemories: false };
  assert.deepEqual(states, [recall, { ...recall, readingWorkspace: true }, recall]);
  assert.deepEqual(text, ['ok']);
});

test('course sends resolve the active notebook against the visible catalog, including practice', async () => {
  const source = { kind: 'note', id: 'course-doc', name: 'STALE_TAB_TITLE' };
  const docs = [book(source.id, 'Current lecture', 'Current content')];
  for (const options of [
    { docs, hidden: [source.id] },
    { docs: [] },
    { docs, hidden: [source.id], practice: true },
  ]) {
    const { send, sent } = replyFixture({ source, ...options });
    await send();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].payload.context.workspace.active, undefined);
    assert.equal(sent[0].practiceSource, undefined);
    assert.doesNotMatch(JSON.stringify(sent), /STALE_TAB_TITLE/);
  }
  const visible = replyFixture({ source, docs });
  await visible.send();
  assert.equal(visible.sent[0].payload.context.workspace.active, '讲义 · Current lecture');
});

test('switching account or course during active file lookup cancels the original course send', async () => {
  for (const next of ['["other","course"]', '["learner","different"]', null]) {
    const { send, sent } = replyFixture({
      source: { kind: 'doc', id: 'saved', name: 'LOCAL_DOC.docx' },
      lookup: (scope) => {
        scope.current = next;
        return '笔记';
      },
    });
    await assert.rejects(send(), /工作空间已切换/);
    assert.equal(sent.length, 0);
  }
});

test('removed exercise tabs cannot disclose stale names or act as a practice source', async () => {
  const source = { kind: 'problem', id: 'tab', problemId: 'removed', name: 'REMOVED_TITLE' };
  const { send, sent } = replyFixture({ source, practice: true });
  await send();
  assert.equal(sent[0].payload.context.workspace.active, undefined);
  assert.equal(sent[0].practiceSource, undefined);
  assert.doesNotMatch(JSON.stringify(sent), /REMOVED_TITLE/);
});

test('complete designs pair the named guide with one tested example in that section only', async () => {
  const intro = 'How to Design Functions (HtDF). Begin with the purpose.\n' + 'a'.repeat(2380);
  const sample = (fn) =>
    [
      '## Worked Examples',
      '',
      '~~~python',
      'def ' + fn + '(n: int) -> int:',
      '    return n',
      'expect(' + fn + '(1), 1)',
      '~~~',
    ].join('\n');
  const guide = book(
    'guide',
    'How to Design Functions',
    [intro, 'b'.repeat(2450), sample('identity')].join('\n\n'),
  );
  guide.markdownSections.push({
    ...guide.markdownSections[0],
    id: 'separate',
    order: 2,
    markdown: sample('unrelated'),
  });
  const other = book('other', 'Readings', sample('different'));
  const request = '按本课完整 HtDF 设计写一个函数。';
  for (const cold of [true, false]) {
    const { ask, remote } = fixture([other, guide], { cold });
    const { notes } = await ask(request);
    assert.equal(notes.length, 2);
    assert.ok(notes.every((n) => n.notebookId === 'guide'));
    assert.match(notes[0].content, /Begin with the purpose/);
    assert.match(notes[1].content, /expect\(identity/);
    assert.doesNotMatch(JSON.stringify(notes), /unrelated|different/);
    assert.deepEqual(remote, cold ? ['guide'] : []);
    for (const question of [
      'HtDF 是什么意思？',
      '完整 HtDF 怎么理解？只要提示。',
      'Explain the full HtDF, no code.',
    ]) {
      assert.doesNotMatch(JSON.stringify((await ask(question)).notes), /expect\(identity/);
    }
    assert.deepEqual((await ask('不要看讲义。' + request)).notes, []);
  }
  for (const aux of [
    '## Examples\n\n~~~py\ndef never(n): return n\n~~~\n\nexpect(never(1),1)',
    sample('never').slice(0, -3),
    sample('never').replace('## Worked Examples', '## Different topic'),
  ]) {
    const { ask } = fixture([
      book('short', 'How to Design Functions', [intro, 'c'.repeat(2450), aux].join('\n\n')),
    ]);
    assert.doesNotMatch(JSON.stringify((await ask(request)).notes), /never/);
  }
});

test('a named data definition survives even when only the preceding page names the recipe', async () => {
  const guide = book(
    'data',
    'How to Design Data',
    [
      '## HtDD\nStart with the types.\n' + 'a'.repeat(2480),
      'More about primitives.\n' + 'b'.repeat(2500),
      '~~~python\nDuration = Optional[int]\nD1 = None\n~~~',
    ].join('\n\n'),
  );
  for (const cold of [true, false]) {
    const result = await fixture([guide], { cold }).ask(
      '在 HtDD 的 Duration 里，None 和零一样吗？',
    );
    assert.match(JSON.stringify(result.notes), /Duration = Optional/);
  }
});
test('a named module prioritizes relevant files within the first three tool reads, without inferring part letters', async () => {
  const other = Array.from({ length: 6 }, (_, i) =>
    book('d' + i, 'Module ' + (i + 1), 'Unrelated lesson.'),
  );
  const first = book('first', 'Module 7: Pre-Class Reading', 'The introduction has no target.');
  const second = book(
    'second',
    'Module 7: Pre-Class Reading 2',
    'def process_elements(ns): return ns',
  );
  const exact = book('exact', 'Module 7b: Extra Practice', 'A different exercise.');
  const hidden = book('hidden', 'Module 7b', 'process_elements SECRET');
  const docs = [...other, first, second, exact, hidden];
  const run = async (question, query) => {
    const { ctx, read, remote } = fixture(docs, { cold: true, hidden: ['hidden'] });
    ctx.question = question;
    const hits = await read({ query, related: [] });
    assert.ok(remote.length <= 3);
    assert.ok(!remote.includes('hidden'));
    return { hits, remote };
  };
  const q = 'Module 7b 中 process_elements 怎么处理列表？';
  const { hits, remote } = await run(q, 'process_elements');
  assert.equal(remote[0], 'exact');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].target.id, 'second');
  assert.match(hits[0].text, /def process_elements/);
  assert.ok((await run(q, 'missing_symbol')).hits[0].unavailable);
  assert.equal((await run(q, 'Module 6')).remote[0], 'd5');
  assert.equal((await run(q + ' 还有 Module 1。', 'process_elements')).remote[0], 'd0');
});

test('a cold matching heading includes its definition without borrowing another section', async () => {
  const heading = '## Type inference';
  const question = 'Module 6 的 type inference 是啥？';
  const { ask, remote } = fixture(
    [
      book(
        'guide',
        'Module 6 · Programming Languages',
        [
          heading,
          'The compiler infers the type from surrounding code.',
          '## Other',
          'Unrelated.',
        ].join('\n\n'),
      ),
    ],
    { cold: true },
  );
  const { notes } = await ask(question);
  assert.deepEqual(remote, ['guide']);
  assert.match(notes[0]?.content, /compiler infers/);
  assert.doesNotMatch(notes[0].content, /Other|Unrelated/);
  const empty = fixture(
    [book('empty', 'Module 6', [heading, '## Other', 'Unrelated.'].join('\n\n'))],
    { cold: true },
  );
  assert.doesNotMatch(JSON.stringify((await empty.ask(question)).notes), /Other|Unrelated/);
});

test('a bilingual algorithm name matches the whole subject in either language', async () => {
  for (const [heading, question] of [
    ['Selection Sort', '什么是选择排序？'],
    ['Selection Sort', 'selection_sort'],
    ['选择排序', 'What is selection sort?'],
  ]) {
    const { ask } = fixture([
      book('guide', 'Lecture 7', '## ' + heading + '\n\nPick the smallest remaining element.'),
      book('other', 'Lecture 8', '## Insertion Sort\n\nA different selection technique.'),
    ]);
    const { notes } = await ask(question);
    assert.deepEqual(
      notes.map((n) => n.notebookId),
      ['guide'],
      question,
    );
    assert.match(notes[0].content, /smallest/);
  }
});

test('question framing cannot hide a cached type declaration or a short subject heading', async () => {
  const { ask, remote } = fixture([
    book('type', 'Module 7', '~~~python\nDuration = Optional[int]\nD1 = None\n~~~'),
    book('passing', 'Module 8', 'The duration is unknown. None of this is a definition.'),
    book('zh', 'Lesson A', '## 递归\n\n函数调用自己来解决规模更小的问题。'),
    book('en', 'Lesson B', '## Recursion\n\nA recursive function calls itself.'),
  ]);
  for (const [question, id] of [
    ['为什么 Duration 可以为 None？', 'type'],
    ['Duration 可以等于 None 吗？', 'type'],
    ['怎么理解 recursion？', 'en'],
    ['recursion 是什么意思？', 'en'],
    ['recursion 什么意思？', 'en'],
    ['什么是递归？', 'zh'],
    ['递归是什么？', 'zh'],
  ]) {
    const { notes } = await ask(question);
    assert.deepEqual(
      notes.map((n) => n.notebookId),
      [id],
      question,
    );
  }
  assert.deepEqual(remote, []);
});

test('step-by-step is a style request, while a hyphenated function name stays searchable', async () => {
  const { ask } = fixture([
    book(
      'intro',
      'Lecture 1',
      'Follow the step-by-step instructions to install Python.\n\n' + 'z'.repeat(4720),
    ),
    book('paths', 'Lecture 2', 'find-best-path uses RouteNode.'),
  ]);
  for (const style of ['step-by-step', 'step by step', 'step‑by‑step']) {
    assert.deepEqual((await ask('Can you explain why the sky is blue ' + style + '?')).notes, []);
    assert.deepEqual(
      (await ask('Explain find-best-path ' + style)).notes.map((n) => n.notebookId),
      ['paths'],
    );
  }
  assert.match((await ask('讲义中的 “step-by-step” 指什么？')).notes[0]?.content, /instructions/);
});

test('an exact function name takes priority over longer variants before the four excerpt limit', async () => {
  for (const id of ['fn-for-lon', 'fn_for_lop']) {
    const { ask } = fixture([
      ...Array.from({ length: 5 }, (_, i) =>
        book(
          'variant' + i,
          'Lecture ' + (i + 1) + ' · ' + id + '-acc' + i,
          '(define (' + id + '-acc' + i + ' n) 17)',
        ),
      ),
      book('definition', 'Lecture 6', '(define (' + id + ' n) 42)'),
    ]);
    const { notes } = await ask('请解释 ' + id + '，step by step');
    assert.deepEqual(
      notes.map((n) => n.notebookId),
      ['definition'],
      id,
    );
  }
});

test('a function heading wins over incidental calls in later examples of that lesson', async () => {
  const lesson = book(
    'drawing',
    'Lecture 4 · World Program',
    [
      '## stamp-sprite\n\n(stamp-sprite icon canvas)\n' + 'A'.repeat(2450),
      '**Example: movement**\n\n(define (draw x) (stamp-sprite x canvas))\n' + 'B'.repeat(2450),
      '### Event handlers\n\n(check-expect (redraw y) (stamp-sprite y canvas))',
    ].join('\n\n'),
  );
  for (const cold of [true, false]) {
    const { ask } = fixture([lesson], { cold });
    for (const name of ['stamp-sprite', '`stamp-sprite`']) {
      const { notes } = await ask('第 4 讲的 ' + name + ' 如何使用 canvas？');
      assert.equal(notes.length, 1);
      assert.match(notes[0].content, /stamp-sprite icon/);
    }
    const comparison = await ask('第 4 讲的 stamp-sprite 和 redraw 有什么关系？');
    assert.match(JSON.stringify(comparison.notes), /stamp-sprite icon/);
    assert.match(JSON.stringify(comparison.notes), /redraw y/);
    const movement = await ask('第 4 讲的 stamp-sprite 在 “movement” 示例中怎么用？');
    assert.match(JSON.stringify(movement.notes), /Example: movement/);
  }
});

test('a named procedure keeps its own steps and tests without other exercises on the same topic', async () => {
  for (const signature of ['(define (weave xs) xs)', 'def weave(xs): return xs']) {
    const lesson = book(
      'loops',
      'Lecture 5 · Accumulator',
      [
        '## Accumulator\n\n' + signature + '\n' + 'A'.repeat(2450),
        'Try a different accumulator.\n(define (flatten ns) ns)\n' + 'B'.repeat(2450),
        '## Accumulator exercises\n(define (weave-extra ns) ns)\n' + 'C'.repeat(2450),
        '## Accumulator tests\n(check-expect (weave empty) empty)',
      ].join('\n\n'),
    );
    for (const cold of [true, false]) {
      const { ask } = fixture([lesson], { cold });
      const { notes } = await ask('第 5 讲 weave 的 accumulator 有什么用？');
      assert.equal(notes.length, 2);
      assert.ok(notes.some((n) => n.content.includes(signature)));
      assert.ok(notes.some((n) => n.content.includes('check-expect')));
      const comparison = await ask('第 5 讲 weave 和 flatten 的 accumulator 有什么区别？');
      assert.match(JSON.stringify(comparison.notes), /flatten ns/);
      assert.ok(comparison.notes.some((n) => n.content.includes(signature)));
    }
  }
});

test('a focused example preserves separate declarations and tests outside its heading', async () => {
  const lesson = book(
    'maps',
    'Lecture 9 · Accumulator',
    [
      '## Accumulator\n(define (flatten xs) xs)\n' + 'A'.repeat(2450),
      '## Types\n(define-struct route (id name))\n(define (route-label r) (route-name r))\nAccumulator setup.\n' +
        'B'.repeat(2450),
      '## trace-route\n(trace-route r)\n' + 'C'.repeat(2450),
      '## Tests\n(check-expect (trace-route r) empty)',
    ].join('\n\n'),
  );
  const { ask } = fixture([lesson]);
  const setup = await ask('第 9 讲 flatten 的 accumulator 怎么处理 Route？');
  assert.match(setup.notes[0].content, /define \(flatten/);
  assert.match(JSON.stringify(setup.notes), /define-struct route/);
  const tests = await ask('第 9 讲 trace-route 的示例是什么？');
  assert.match(JSON.stringify(tests.notes), /check-expect/);
});

test('a named type anchors a recipe question to its definition, skipping other guides and link lists', async () => {
  const { ask } = fixture([
    book('links', 'Module 3', 'HtDD Playlist\n\nHow to design data'),
    book(
      'general',
      'How to Design Functions',
      'After HtDD is introduced the template comes from the data definition.',
    ),
    book(
      'data',
      'How to Design Data',
      [
        '## HtDD\n\nHow to design data\n' + 'x'.repeat(2460),
        '## Optionals\n\n~~~python\nDuration = Optional[int]\nD0 = None\nD1 = 0\n~~~',
      ].join('\n\n'),
    ),
  ]);
  const { notes } = await ask('按 HtDD，为什么 Duration 可以为 None？');
  assert.deepEqual(
    notes.map((n) => n.notebookId),
    ['data'],
  );
  assert.match(notes[0].content, /Duration = Optional/);
});

test('looking up a declaration keeps uses and constructor aliases but not the syntax alone', async () => {
  const lesson = book('uses', '08 Routes', '(check-expect (stops R24) (list 24 18))');
  const alias = book('group', '09 Routes', '(define NODES7 (list R20 R24A))');
  const create = book('ctor', '10 Routes', '(make-route 24 "south")');
  const distractors = [
    book('syntax', '03 Shapes', '(define DOT (make-dot 24 24))'),
    book('prefix', '01 Intro', '(define R240 (make-route 240 "north"))'),
    book('suffix', '02 Intro', '(define R24-backup 24)'),
    book('word', '04 Articles', 'Please define the word route.'),
  ];
  for (const overview of [true, false]) {
    const { read } = fixture([...distractors, lesson, alias, create]);
    const hits = await read({
      query: 'define R24',
      related: ['define NODES7', 'make-route 24'],
      overview,
    });
    assert.deepEqual(hits.map((h) => h.target?.id).sort(), ['ctor', 'group', 'uses']);
    const missing = await read({ query: 'define R48', related: ['make-route 48'] });
    assert.equal(missing.length, 1);
    assert.ok(missing[0].unavailable);
  }
});

test('a declaration search checks the individual passage before ranking and honours literal mode', async () => {
  const { read } = fixture([
    book('all', 'Examples', '(define X11 42)\n'.repeat(90) + '\n(check-expect (cost X1) 7)'),
    book('name', 'Helpers', '(define (count-days-extra n) n)'),
    book('call', 'Tests', '(check-expect (count-days year) 365)'),
  ]);
  const [usage] = await read({ query: '(define X1' });
  assert.match(usage.text, /cost X1/);
  assert.deepEqual(
    (await read({ query: 'define (count-days' })).map((h) => h.target?.id),
    ['call'],
  );
  const [exact] = await read({ query: 'define X1', related: [] });
  assert.match(exact.text, /define X11/);
});

test('an expanded function lookup cannot match def or a longer identifier alone', async () => {
  const { read } = fixture([
    book('test', 'Usage', 'expect(grade_score(10), True)'),
    book('other', 'Other', 'def grade_score_avg(n): ...\ndef unrelated(): pass'),
    book('def', 'Function', 'def grade_score(x: int) -> bool:\n    return x >= 10'),
  ]);
  for (const request of [
    { query: 'def grade_score' },
    { query: 'grade_score', related: ['def grade_score'] },
  ]) {
    const hits = await read(request);
    assert.deepEqual(
      hits.map((h) => h.target?.id),
      ['def', 'test'],
    );
  }
});

test('code search keeps predicate punctuation literal and ignores bare syntax expansions', async () => {
  const { read } = fixture([
    book('usage', 'Contract', '(check-expect (valid? 9) true)'),
    book('other', 'Unrelated', '(define X (make-node 9 0))'),
    book('prefix', 'Functions', '(define (valid n) (not n))'),
    book('similar', 'Alternative', '(define (valid-input? x) true)'),
  ]);
  const hits = await read({ query: 'define (valid?', related: ['define', '9', 'make'] });
  assert.deepEqual(
    hits.map((h) => h.target?.id),
    ['usage'],
  );
  const plain = await read({ query: 'define (valid' });
  assert.deepEqual(
    plain.map((h) => h.target?.id),
    ['prefix'],
  );
});

test('short ordinary requests avoid even a local scan without suppressing named lookups', async () => {
  const docs = [
    book('p', 'Module 3', '## .count\nOur definition of count.'),
    book('h', 'Examples', '## 递归\n复习时先看递归的基本情形。'),
  ];
  for (const question of [
    '.count 是啥意思？',
    'What does .strip() mean?',
    'list.extend 怎么用？',
    '请一步一步讲解这道题',
    '我还是没看懂啊',
    '给我写一个简单的代码',
    '这次先复习所有内容，保留练习题以后做。',
    '这个题怎么回事不是 8 行吗？n 结尾',
    'if not (x < 3 or y >= 5) 和 x >= 3 and y < 5 等价吗？',
  ]) {
    // No prior request may prime the local cache.
    const { ask, local, remote } = fixture(docs);
    assert.deepEqual((await ask(question)).notes, [], question);
    assert.deepEqual([local, remote], [[], []], question);
  }
  const { ask, read } = fixture(docs);
  assert.match((await ask('按讲义解释 .count')).notes[0]?.content, /count/);
  assert.match((await ask('递归是什么？')).notes[0]?.content, /基本情形/);
  assert.match((await ask('Module 3')).notes[0]?.content, /count/);
  assert.match((await read({ query: 'count', related: [] }))[0].text, /definition/);
});

test('changing the local cache does not authorize a fresh lookup for a vague request or ordinary print syntax', async () => {
  const docs = [
    book('print', 'Lecture 9', '## 字符串\nprint() 如何显示引号，讲义中的示例。'),
    book('rec', 'Recursion', '## Tail recursion\n尾递归中的累加器。'),
  ];
  for (const cold of [true, false]) {
    for (const text of [
      '请从头来讲讲这个问题',
      '从零开始一步步讲解一下这道题',
      '还是不懂这是什么意思啊',
      '请问那是什么意思？',
      'print() 为什么不显示引号？',
      '为什么 print() 打印字符串时会换行？',
      '遇到 17.isnumeric() 为什么报错？',
    ]) {
      const { ask, local, remote } = fixture(docs, { cold });
      assert.deepEqual((await ask(text)).notes, [], text);
      assert.deepEqual([local, remote], [[], []], text);
    }
  }
  for (const question of ['按讲义解释 print() 如何显示引号', '第 9 讲的 print() 如何显示引号？']) {
    const { ask } = fixture(docs);
    assert.match((await ask(question)).notes[0]?.content, /引号/);
  }
  const { ask } = fixture(docs);
  assert.match((await ask('从头来讲讲尾递归')).notes[0]?.content, /累加器/);
  assert.match(
    (await ask('用 print() 打印字符串怎么跟踪尾递归？')).notes.map((t) => t.content).join(''),
    /累加器/,
  );
});
