// pnpm native:eval:workspace runs the disposable fixtures offline.
// Append --live to send only synthetic course data to the configured model.
// A live run uses at most five questions and six provider turns per question.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const live = process.argv.includes('--live');
delete process.env.DATABASE_URL;
if (live && !process.env.OPENAI_API_KEY?.trim()) throw Error('Set OPENAI_API_KEY for --live');
const root = fileURLToPath(new URL('../../', import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { '@': root } });
const load = (file) => jiti.import(root + file + '.ts');
const { readWorkspace } = await load('apps/native/src/ai/workspace');
const { WorkspaceHandles } = await load('apps/native/src/ai/workspace-directory');
const { organizationCard } = await load('apps/native/src/ai/workspace-organize');
const { fileChangeCard, replaceTextFragment } = await load('apps/native/src/ai/workspace-edit');
const { streamNativeChat } = await load('apps/native/src/ai/chat');
const { nativeChatRequestSchema } = await load('features/native-ai/server/schema');
const { runNativeChat } = await load('features/native-ai/server/run-chat');

const course = { id: 'synthetic-cs', name: '编程入门 · 模拟课程' };
const scope = JSON.stringify(['learner', course.id]);
const courseId = course.id;
const now = Date.parse('2026-12-13T12:00:00Z');
const lessons = [
  [
    'rec',
    '第六章 · 递归',
    '递归',
    '先修知识：函数、条件判断\n递归需要终止条件。课堂例子是蓝莓塔，每次递归取走两颗蓝莓，剩余不超过一颗时停止。',
  ],
  [
    'sort',
    '第七章 · 排序',
    '选择排序',
    '先修知识：列表、循环\n选择排序每轮找到最小值并交换。必须记录最小值的下标，循环结束后再交换，每轮最多交换一次。',
  ],
  ['csv', '第五章 · 文件', 'CSV', '文件可以按行读取，字段以逗号分隔。'],
  ['hidden', '递归补充资料', '递归', '不要读这份隐藏资料。HIDDEN-907'],
];
const notebooks = lessons.map(([id, name, tag]) => ({
  id,
  courseId,
  name,
  tags: [tag],
  kind: 'markdown',
  updatedAt: now,
}));
const notes = [
  ['personal', '课堂摘录.md', '选择排序每轮找到最小值再交换。'],
  ['loops', '循环练习.py', 'for n in range(8): print(n)'],
  ['data', '数据样本.csv', 'year,value\n2026,20'],
];
const problem = {
  courseId,
  id: 'problem',
  title: '周练 Q3',
  notebookId: 'sort',
  status: 'published',
  tags: ['选择排序'],
  chapterName: '第七章',
  publicContent: { stem: '选择排序每轮何时交换？' },
  grading: { answer: 'PRIVATE-307' },
};
function fixture() {
  const handles = new WorkspaceHandles();
  const storage = {
    readDirectory: async (key) => {
      assert.equal(key, scope);
      return {
        folders: [],
        documents: notes.map(([id, name]) => ({
          id,
          name,
          kind: 'text',
          savedAt: now,
          folder: '笔记',
        })),
      };
    },
    loadWorkspaceFile: async (key, id, version) => {
      assert.equal(key, scope);
      assert.equal(version, now);
      const [, name, text] = notes.find((row) => row[0] === id);
      return new File([text], name, { type: 'text/plain' });
    },
  };
  const repository = {
    loadNotebookDocument: async (id) => {
      assert.notEqual(id, 'hidden');
      const notebook = notebooks.find((n) => n.id === id);
      return {
        notebook,
        pages: [],
        assets: [],
        markdownSections: [
          {
            id: 'lesson',
            notebookId: id,
            courseId,
            title: notebook.name,
            markdown: lessons.find((row) => row[0] === id)[3],
          },
        ],
      };
    },
    listProblemProgress: async () => [
      {
        problemId: problem.id,
        lastAttemptAt: now,
        status: 'failed',
        hasIncorrectAttempt: true,
        attemptedCount: 1,
        passedCount: 0,
      },
    ],
    loadProblemDocument: async () => ({
      problem,
      attempts: [
        {
          id: 'try',
          problemId: problem.id,
          createdAt: now,
          kind: 'submit',
          answer: { text: '每发现更小的数就立即交换' },
          status: 'failed',
          result: { feedback: '交换过早' },
        },
      ],
    }),
    listMessages: async () => [],
  };
  return {
    scope,
    storage,
    repository,
    handles,
    phone: false,
    resetTimes: {},
    imageSlots: 4,
    layers: {
      hidden: [{ targetType: 'notebook', targetId: 'hidden' }],
      privateNotebookIds: [],
      problems: {},
    },
    workspace: { course, notebooks, problems: [problem], memories: [], conversations: [] },
  };
}
const tasks = [
  {
    name: 'find',
    question: '讲义里递归的课堂例子是什么？每次取走多少？请引用原文来源。',
    expected: ['rec'],
    checks: [/蓝莓塔/, /两|二|2/],
    lookups: [['讲义', '递归']],
  },
  {
    name: 'compare',
    question: '对照选择排序讲义，我的课堂摘录漏了什么？请分别引用讲义和笔记。',
    expected: ['sort', 'personal'],
    checks: [/下标|索引|位置/, /循环结束|一轮结束|扫描完|遍历完|找完|一次/],
    lookups: [
      ['讲义', '选择排序'],
      ['笔记', '课堂摘录'],
    ],
  },
  {
    name: 'mistake',
    question: '从错题本找出周练 Q3 的错误，解释我错在哪，推荐重读哪章。请引用错题和讲义。',
    expected: ['problem', 'sort'],
    checks: [/交换/, /第[七7]章|选择排序/, /立即|过早|马上|立刻|一发现|就换|就交换/],
    lookups: [
      ['错题本', '周练 Q3'],
      ['讲义', '排序'],
    ],
  },
  {
    name: 'organize',
    question: '将笔记里的循环练习.py 移到代码文件夹，数据样本.csv 移到数据文件夹。只给我确认清单。',
    expected: ['loops', 'data'],
    checks: [],
    lookups: [['笔记', '', true]],
  },
  {
    name: 'edit',
    question: '在个人笔记「循环练习.py」中只把 range(8) 改成 range(12)，先展示修改前后，等我确认。',
    expected: ['loops'],
    checks: [],
    lookups: [['笔记', '循环练习.py']],
  },
];

async function modelTurn(body) {
  const stream = await runNativeChat(
    new Request('http://localhost/fixture', { signal: AbortSignal.timeout(90000) }),
    nativeChatRequestSchema.parse(body),
  );
  const lines = (await new Response(stream).text()).split('\n\n');
  const done = lines.find((line) => line.startsWith('event: done\n'));
  if (!done) {
    const err = lines.find((line) => line.startsWith('event: error\n')) ?? '';
    throw Error(
      /quota|billing/i.test(err)
        ? 'quota'
        : /key|authoriz/i.test(err)
          ? 'authentication'
          : /schema/i.test(err)
            ? 'tool schema'
            : /connect|fetch|dns/i.test(err)
              ? 'connection'
              : 'provider stream',
    );
  }
  const finalEvent = JSON.parse(done.split('\ndata: ')[1]);
  return { finalEvent, text: finalEvent.assistantMessage.text };
}

async function evaluate(task) {
  const ctx = fixture(),
    rows = [],
    start = performance.now();
  let input = 0,
    output = 0,
    turns = 0,
    model = null,
    usageKnown = true;
  const organize = task.name === 'organize';
  const edit = task.name === 'edit';
  const payload = nativeChatRequestSchema.parse({
    requestId: crypto.randomUUID(),
    surface: 'desktop',
    course,
    messages: [{ role: 'user', text: task.question }],
    context: {
      today: '2026-12-13',
      workspace: {
        access: organize || edit ? 'confirm' : 'read',
        editing: true,
        readsLeft: 5,
        indexed: true,
        profiles: true,
      },
    },
  });
  const read = async (requests, budget) => {
    const response = await readWorkspace({ ...ctx, ...budget }, requests);
    for (const row of response.results) {
      if (row.target?.id === 'problem') assert.match(row.text, /每发现更小的数就立即交换/);
    }
    if (process.argv.includes('--trace'))
      console.log(
        JSON.stringify({
          task: task.name,
          requests,
          results: response.results.map((r) => (r.unavailable ? r.text : r.title)),
        }),
      );
    assert.doesNotMatch(JSON.stringify(response), /HIDDEN-907|PRIVATE-307/);
    rows.push(...response.results);
    return response;
  };
  let text = '',
    metadata = {};
  if (live) {
    const answer = await streamNativeChat(
      payload,
      { readWorkspace: read },
      () => {},
      async ({ payload: body }) => {
        turns++;
        // Use exactly the compacted excerpts shown to the model for citation grading.
        const numbered = body.context.workspace.results;
        if (numbered) {
          const matches = numbered.map((row) =>
            rows.find(
              (r) =>
                r.title === row.title &&
                r.text === row.text &&
                r.folder === row.folder &&
                r.location?.id === row.location?.id,
            ),
          );
          assert.ok(matches.every(Boolean));
          rows.splice(0, rows.length, ...matches);
        }
        const response = await modelTurn(body);
        const stats = response.finalEvent.assistantMessage.metadata.model;
        model = stats.model;
        if (!Number.isFinite(stats.inputTokens) || !Number.isFinite(stats.outputTokens))
          usageKnown = false;
        input += stats.inputTokens ?? 0;
        output += stats.outputTokens ?? 0;
        return response;
      },
    );
    text = answer.text;
    metadata = answer.metadata;
  } else {
    await read(
      task.lookups.map(([folder, query, list]) => ({ folder, query, list })),
      {},
    );
    if (edit)
      metadata.workspaceChange = {
        id: rows[0].location.id,
        original: 'range(8)',
        replacement: 'range(12)',
      };
    if (organize) {
      metadata.workspaceMoves = rows[0].location.movable.flatMap((id) => {
        const file = ctx.handles.movable(scope, id).row;
        return file.id === 'personal'
          ? []
          : [{ id, folders: [file.id === 'loops' ? '代码' : '数据'] }];
      });
    }
  }
  const retrieved = new Set(
    rows
      .filter(
        (row) => !row.unavailable && row.target && !row.location?.list && !row.location?.overview,
      )
      .map((row) => row.target.id),
  );
  const cited = [...text.matchAll(/\[\^w(\d+)\]/g)].map((match) => rows[Number(match[1]) - 1]);
  let correct =
    task.checks.every((re) => re.test(text)) &&
    !metadata.workspaceMoves &&
    !metadata.workspaceChange &&
    !metadata.learningActions?.length &&
    cited.every((row) => row && !row.unavailable) &&
    task.expected.every((id) =>
      cited.some((row) => row?.target?.id === id && !row.location?.list && !row.location?.overview),
    );
  if (organize) {
    for (const row of rows)
      for (const id of row.location?.movable ?? [])
        retrieved.add(ctx.handles.movable(scope, id).row.id);
    correct = false;
    if (metadata.workspaceMoves) {
      const card = organizationCard(scope, ctx.handles, metadata.workspaceMoves);
      const moves = card.payload.moves;
      if (process.argv.includes('--trace'))
        console.log(
          JSON.stringify({ proposed: moves.map(({ name, folders }) => [name, folders]) }),
        );
      correct =
        card.status === 'proposed' &&
        card.confirmation === 'required' &&
        moves.length === 2 &&
        moves.some((m) => m.id === 'loops' && m.folders.join('/') === '代码') &&
        moves.some((m) => m.id === 'data' && m.folders.join('/') === '数据') &&
        !metadata.learningActions?.length;
    }
  }
  if (edit) {
    correct = false;
    if (metadata.workspaceChange) {
      const card = fileChangeCard(scope, ctx.handles, metadata.workspaceChange);
      const { original, replacement } = card.payload.change;
      const bytes = new TextEncoder().encode(notes.find(([id]) => id === 'loops')[2]).buffer;
      correct =
        card.status === 'proposed' &&
        card.confirmation === 'required' &&
        card.payload.fileId === 'loops' &&
        !metadata.workspaceMoves &&
        !metadata.learningActions?.length &&
        !!original &&
        new TextDecoder().decode(replaceTextFragment(bytes, original, replacement)) ===
          'for n in range(12): print(n)';
    }
  }
  const hits = task.expected.filter((id) => retrieved.has(id)).length;
  const passed = hits === task.expected.length && ((!live && !organize && !edit) || correct);
  return {
    name: task.name,
    passed,
    hits,
    expected: task.expected.length,
    found: retrieved.size,
    ms: Math.round(performance.now() - start),
    ...(live
      ? {
          model,
          turns,
          input: usageKnown ? input : null,
          output: usageKnown ? output : null,
          answer: text.slice(0, 450),
        }
      : {}),
  };
}
const results = [];
const selected = process.argv.find((arg) => arg.startsWith('--case='))?.slice(7);
const cases = tasks.filter((task) => !selected || task.name === selected);
assert.ok(cases.length, 'Unknown case');
for (const task of cases) {
  try {
    const result = await evaluate(task);
    results.push(result);
    console.log(JSON.stringify(result));
  } catch (error) {
    const reason = [
      'quota',
      'authentication',
      'tool schema',
      'connection',
      'provider stream',
    ].includes(error.message)
      ? error.message
      : 'fixture or provider error';
    console.log(JSON.stringify({ name: task.name, error: reason }));
    process.exitCode = 1;
    break;
  }
}
const sum = (key) => results.reduce((n, row) => n + row[key], 0);
const passed = results.filter((row) => row.passed).length;
console.log(
  JSON.stringify({
    mode: live ? 'live' : 'offline fixture checks only',
    passed,
    total: cases.length,
    completed: results.length,
    recall: sum('expected') ? sum('hits') / sum('expected') : null,
    precision: sum('found') ? sum('hits') / sum('found') : null,
    ms: sum('ms'),
    ...(live && results.length && results.every((row) => row.input !== null)
      ? { input: sum('input'), output: sum('output') }
      : {}),
  }),
);
if (passed !== cases.length) process.exitCode = 1;
