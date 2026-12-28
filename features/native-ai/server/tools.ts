import { canProposeMemory } from './memory-intent';
import {
  skipsWorkspace,
  skipsPersonalNotes,
  skipsSavedMemory,
  skipsCourseHandouts,
} from '../../../lib/chat/context-opt-out';
import { tool, type ToolSet } from 'ai';
import { z } from 'zod';

import { workspaceReadSchema, type NativeChatRequest } from './schema';
import {
  workspaceRequest,
  indexedRequest,
  profileRequest,
  teachingRequest,
  workspaceMoves,
  workspaceEdit,
  workspaceRename,
  type WorkspaceRequest,
} from '../../../lib/workspace-read';

/** 和 apps/native/src/domain/teaching.ts 的 NativeLearningAction 同形。 */
export interface NativeChatAction {
  id: string;
  kind:
    | 'calendar.propose_add'
    | 'calendar.propose_update'
    | 'calendar.propose_delete'
    | 'note.propose_write'
    | 'memory.propose_write'
    | 'practice.propose_generation';
  label: string;
  summary?: string;
  status: 'proposed';
  confirmation: 'required';
  payload: Record<string, unknown>;
}

export interface NativeChatProblemSelection {
  id: string;
  title: string;
  requestedCount: number;
  problems: Array<{
    problemId: string;
    title: string;
    reason: string;
    type?: string;
    difficulty?: string;
    tags?: string[];
    latestAttemptStatus?: string | null;
  }>;
}

/** 这一轮里模型提出的卡片，回答结束后一起放进消息 metadata。 */
export interface NativeChatProposals {
  change?: z.infer<typeof workspaceEdit> | z.infer<typeof workspaceRename>;
  moves?: z.infer<typeof workspaceMoves>;
  reads?: WorkspaceRequest[];
  actions: NativeChatAction[];
  problemSelection: NativeChatProblemSelection | null;
}

const ACCEPTED = { ok: true, note: '已显示给学生确认。继续用文字回答即可。' };

function blockedFolders(question: string) {
  const blocked = new Set<string>();
  if (skipsPersonalNotes(question)) blocked.add('笔记');
  if (skipsSavedMemory(question)) blocked.add('记忆');
  if (skipsCourseHandouts(question)) blocked.add('讲义');
  return blocked;
}

// Apply the same boundaries to course context from earlier clients before
// creating either the model messages or their numbered evidence metadata.
export function respectContextChoices(input: NativeChatRequest): NativeChatRequest {
  if (input.scope === 'general') return input;
  const question = latestQuestion(input);
  const { context } = input;
  const { workspace } = context;
  const all = skipsWorkspace(question);
  const blocked = blockedFolders(question);
  if (!all && !blocked.size) return input;
  const rows = workspace?.results;
  const images = rows?.some((row) => (all || blocked.has(row.folder)) && row.location?.imageNumber)
    ? []
    : input.images;
  if (all)
    return {
      ...input,
      images,
      context: {
        notes: [],
        memories: [],
        attempts: [],
        problems: [],
        calendar: [],
        workspace: { access: 'read', readsLeft: 0 },
      },
    };
  return {
    ...input,
    images,
    context: {
      ...context,
      // Legacy clients mixed personal notebooks into automatic excerpts.
      // A source label only narrows these excerpts. It cannot grant tool access.
      notes: blocked.has('讲义')
        ? []
        : blocked.has('笔记')
          ? context.notes.filter((note) => note.folder === '讲义' && !!note.notebookId)
          : context.notes,
      memories: blocked.has('记忆') ? [] : context.memories,
      progress:
        context.progress && (blocked.has('讲义') || blocked.has('笔记'))
          ? { ...context.progress, currentNotebook: null }
          : context.progress,
      workspace: workspace && {
        ...workspace,
        active: undefined,
        results: rows?.map((row) =>
          blocked.has(row.folder)
            ? {
                folder: row.folder,
                title: row.folder,
                text: '本轮已按要求跳过查阅。',
                unavailable: true,
              }
            : row,
        ),
      },
    },
  };
}

export function createNativeChatTools(
  input: NativeChatRequest,
  proposals: NativeChatProposals,
): ToolSet {
  if (input.scope === 'general' || skipsWorkspace(latestQuestion(input))) return {};
  const blocked = blockedFolders(latestQuestion(input));
  const workspace = input.context.workspace;
  const nextId = () => `${input.requestId}:action:${proposals.actions.length + 1}`;
  const knownEventIds = new Set(input.context.calendar.map((event) => event.id));
  const problemsById = new Map(input.context.problems.map((problem) => [problem.id, problem]));
  const notesById = new Map(input.context.notes.map((note) => [note.id, note]));
  const memoriesById = new Map(input.context.memories.map((memory) => [memory.id, memory]));

  const tools: ToolSet = {
    remember: tool({
      description:
        '把一条学习结论记进这门课的学习记忆（一颗弹珠）。学生明说“记住…”时 explicit=true。工作空间模式下始终等待学生确认。',
      inputSchema: z.object({
        kind: z
          .enum(['mistake', 'knowledge_gap', 'preference', 'reflection'])
          .describe(
            'mistake=做错的点, knowledge_gap=没掌握的知识, preference=学习偏好, reflection=学生自己的总结',
          ),
        title: z.string().min(1).max(40).describe('很短的标题'),
        text: z.string().min(1).max(300).describe('一两句话，以后复习时能看懂'),
        concepts: z
          .array(z.string().min(1).max(30))
          .max(3)
          .default([])
          .describe('1–3 个核心概念名，尽量沿用学习记忆里已有的概念写法，例如“链式法则”'),
        noteIds: z
          .array(z.string())
          .max(3)
          .default([])
          .describe('和这条记忆最相关的课程笔记片段 id（来自笔记列表）'),
        problemIds: z
          .array(z.string())
          .max(3)
          .default([])
          .describe('只填写学生实际讨论或作答的题目 id，必须来自本轮题目列表'),
        memoryId: z
          .string()
          .optional()
          .describe('同一个点以前已经记过时，填那条记忆的 id：合并进去而不是新增'),
        explicit: z.boolean().default(false).describe('学生自己明确要求记住'),
      }),
      execute: async ({
        kind,
        title,
        text,
        concepts,
        noteIds,
        problemIds = [],
        memoryId,
        explicit,
      }) => {
        if (proposals.actions.some((action) => action.kind === 'memory.propose_write')) {
          return { ok: false, note: '这一轮已经提议过一条记忆了。' };
        }
        const existing = memoryId ? memoriesById.get(memoryId) : undefined;
        const notes = noteIds.flatMap((id) => notesById.get(id) ?? []);
        const sourceReferences = [
          ...new Set([
            ...problemIds.filter((id) => problemsById.has(id)).map((id) => 'problem:' + id),
            ...notes.map((note) => `section:${note.id.split('#')[0]}`),
            ...concepts.map((concept) => `concept:${conceptKey(concept)}`),
          ]),
        ];
        proposals.actions.push({
          id: nextId(),
          kind: 'memory.propose_write',
          label: title,
          summary: text,
          status: 'proposed',
          confirmation: 'required',
          payload: {
            autoConfirm: (!workspace && explicit) || undefined,
            memory: {
              ...(existing ? { id: existing.id } : {}),
              kind,
              title,
              text,
              scope: 'course',
              targetType: 'course',
              notebookId: notes.find((note) => note.notebookId)?.notebookId,
              sourceReferences,
              question: latestQuestion(input),
            },
          },
        });
        return ACCEPTED;
      },
    }),

    propose_calendar: tool({
      description: '提议在这门课的日历里新增、修改或删除一个事项（学生确认后执行）。',
      inputSchema: z.object({
        op: z.enum(['add', 'update', 'delete']),
        eventId: z.string().optional().describe('update/delete 时必填，用日历列表里的 id'),
        title: z.string().min(1).max(80),
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .describe('YYYY-MM-DD'),
        kind: z
          .enum(['assignment', 'exam', 'progress', 'tutorial', 'holiday', 'other'])
          .default('other'),
        note: z.string().max(200).optional(),
      }),
      execute: async ({ op, eventId, title, date, kind, note }) => {
        if (op !== 'add' && (!eventId || !knownEventIds.has(eventId))) {
          return { ok: false, note: '找不到这个日历事项 id，请用日历列表里的 id。' };
        }
        if (proposals.actions.filter((action) => action.kind.startsWith('calendar.')).length >= 6) {
          return { ok: false, note: '一次最多提议 6 个日历变更。' };
        }
        proposals.actions.push({
          id: nextId(),
          kind: `calendar.propose_${op}`,
          label: op === 'delete' ? `删除：${title}` : title,
          summary: `${date}${note ? ` · ${note}` : ''}`,
          status: 'proposed',
          confirmation: 'required',
          payload: {
            event: { ...(eventId ? { id: eventId } : {}), title, date, kind, note: note ?? '' },
          },
        });
        return ACCEPTED;
      },
    }),
  };

  if (workspace?.access === 'read') {
    delete tools.remember;
    delete tools.propose_calendar;
  }
  if (workspace && input.course.id) {
    const explore = workspace.readsLeft !== undefined;
    const slots = 16 - (workspace.results?.length ?? 0);
    const modernRequest = workspace.studentQuestions
      ? teachingRequest
      : workspace.profiles
        ? profileRequest
        : workspace.indexed
          ? indexedRequest
          : workspaceRequest;
    if (explore ? (workspace.readsLeft ?? 0) > 0 && slots > 0 : !workspace.results) {
      tools.read_workspace = tool({
        // Responses can otherwise require every optional field and invent an ID even
        // before the first listing. Zod still validates both sides of the device boundary.
        strict: false,
        description: explore
          ? '只读查阅当前课程，每批最多四项。首次查询仅传 folder 和 query；列目录加 list=true，全文搜索加 related。省略不适用的参数。id 只能照抄之前返回的编号，page 仅用于指定页码，offset 仅用于翻页。题库和错题本等仅传 folder、query。'
          : '只读查阅当前课程。一次列全所需检索，每项一个短关键词，可跨文件夹。题库同时查本人作答和正误。不能读取其他用户或课程。',
        inputSchema: z.object({
          requests: z
            .array(explore ? modernRequest : workspaceReadSchema)
            .min(1)
            .max(Math.min(4, slots)),
        }),
        execute: async ({ requests }) => {
          if (proposals.reads || proposals.moves || proposals.change || proposals.actions.length)
            return { ok: false };
          const allowed = requests.filter(
            ({ folder }) =>
              !blocked.has(folder) &&
              (folder === '学生'
                ? !!workspace.studentQuestions && explore
                : input.surface !== 'phone' || !['题库', '错题本', '课堂'].includes(folder)),
          );
          if (!allowed.length) return { ok: false, note: '本设备不可查阅这些资料。' };
          proposals.reads = allowed;
          return { ok: true };
        },
      });
    }
    if (workspace.access === 'confirm' && !blocked.has('笔记')) {
      const movable = new Set(
        workspace.results?.flatMap((row) =>
          row.folder === '笔记' && !row.unavailable ? (row.location?.movable ?? []) : [],
        ),
      );
      const fileBusy = () =>
        Boolean(
          proposals.moves ||
          proposals.reads ||
          proposals.change ||
          proposals.actions.some((a) => a.kind === 'note.propose_write'),
        );
      if (workspace.editing && movable.size) {
        tools.propose_rename = tool({
          description:
            '仅应学生要求预览重命名。指定 movable 中的个人文件编号及包含原后缀的新名称。确认后才生效。',
          inputSchema: workspaceRename,
          execute: async (change) => {
            if (fileBusy() || !movable.has(change.id)) return { ok: false };
            proposals.change = change;
            return ACCEPTED;
          },
        });
        const editable = workspace.results?.filter(
          (row) =>
            row.folder === '笔记' &&
            !row.unavailable &&
            row.location?.editable &&
            row.location.id &&
            movable.has(row.location.id),
        );
        if (editable?.length)
          tools.propose_edit = tool({
            description:
              '仅应学生要求局部替换已读个人文件的一处原文。使用 editable 结果的文件 id。原文须唯一、逐字匹配，Word 不跨段。提交预览等待确认。',
            inputSchema: workspaceEdit,
            execute: async (change) => {
              const row = editable.find(
                (item) => item.location?.id === change.id && item.text.includes(change.original),
              );
              if (
                fileBusy() ||
                !row ||
                change.original === change.replacement ||
                (row.location?.editable === 'doc' &&
                  /[\r\n\t]/.test(change.original + change.replacement))
              )
                return { ok: false, note: '请核对文件编号和正文原文，每轮只提交一次文件更改。' };
              proposals.change = change;
              return ACCEPTED;
            },
          });
      }
      if (workspace.indexed && movable.size) {
        tools.propose_organization = tool({
          description:
            '仅应学生整理文件的请求，预览将个人文件移至笔记下的文件夹。只用本次查阅结果 movable 中的编号。目录名优先照录现有路径或学生引号内的名字。未指定完整名字时，“文件夹”“目录”是类别词，不要附加到名字中。须等学生确认。',
          inputSchema: z.object({ moves: workspaceMoves }),
          execute: async ({ moves }) => {
            if (
              fileBusy() ||
              new Set(moves.map((m) => m.id)).size !== moves.length ||
              moves.some((m) => !movable.has(m.id))
            )
              return { ok: false, note: '请核对待移动的文件编号，每份文件只选一次。' };
            proposals.moves = moves;
            return ACCEPTED;
          },
        });
      }
      tools.propose_note = tool({
        strict: false,
        description:
          '学生要求整理到个人笔记时提议新建 Word 笔记，或追加到本轮已查阅的个人 Word 文档。只提交预览，学生确认才执行。',
        inputSchema: z.object({
          title: z.string().trim().min(1).max(80),
          text: z.string().trim().min(1).max(4000).describe('要写入的完整纯文本，可换行'),
          appendTo: z
            .number()
            .int()
            .min(1)
            .max(16)
            .optional()
            .describe('追加时必填，工作空间返回的来源序号；新建时省略'),
        }),
        execute: async ({ title, text, appendTo }) => {
          if (fileBusy()) return { ok: false, note: '每轮仅一条笔记提案。' };
          const row = appendTo ? workspace.results?.[appendTo - 1] : undefined;
          if (appendTo && (row?.folder !== '笔记' || !row.document || row.unavailable))
            return { ok: false, note: '仅能追加到已查阅的个人 Word 笔记。' };
          proposals.actions.push({
            id: nextId(),
            kind: 'note.propose_write',
            status: 'proposed',
            confirmation: 'required',
            label: row ? '追加到「' + row.title + '」' : '新建笔记「' + title + '」',
            summary: text.slice(0, 100),
            payload: { courseId: input.course.id, title, text, document: row?.document },
          });
          return ACCEPTED;
        },
      });
    }
  }

  // 手机端不提供题库：根本不给模型这个工具。
  if (input.surface !== 'phone' && problemsById.size) {
    tools.select_practice = tool({
      description: '从题库里挑几道真实题目给学生练，学生确认后打开。',
      inputSchema: z.object({
        problems: z
          .array(z.object({ id: z.string(), reason: z.string().max(80) }))
          .min(1)
          .max(8),
      }),
      execute: async ({ problems }) => {
        const picked = problems.flatMap(({ id, reason }) => {
          const problem = problemsById.get(id);
          return problem ? [{ problem, reason }] : [];
        });
        if (!picked.length) return { ok: false, note: '这些题号都不在题库里，只能用列表里的 id。' };
        proposals.problemSelection = {
          id: `${input.requestId}:practice`,
          title: '针对练习',
          requestedCount: problems.length,
          problems: picked.map(({ problem, reason }) => ({
            problemId: problem.id,
            title: problem.title,
            reason,
            type: problem.type,
            difficulty: problem.difficulty,
            tags: problem.tags,
            latestAttemptStatus: problem.status ?? null,
          })),
        };
        proposals.actions = proposals.actions.filter(
          (action) => action.kind !== 'practice.propose_generation',
        );
        proposals.actions.push({
          id: nextId(),
          kind: 'practice.propose_generation',
          label: `练 ${picked.length} 道题`,
          status: 'proposed',
          confirmation: 'required',
          payload: { problemIds: picked.map(({ problem }) => problem.id) },
        });
        return { ...ACCEPTED, selected: picked.length };
      },
    });
  }

  if (!canProposeMemory(input)) delete tools.remember;
  return tools;
}

/** 概念标签统一写法：去空白、小写，星图按完全相同的字符串连线。 */
export function conceptKey(concept: string): string {
  return concept.normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/g, ' ').slice(0, 60);
}

export function latestQuestion(input: NativeChatRequest): string {
  return input.messages.at(-1)?.role === 'user' ? (input.messages.at(-1)?.text.trim() ?? '') : '';
}
