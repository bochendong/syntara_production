import { skipsWorkspace } from '../../../../lib/chat/context-opt-out';
import { z } from 'zod';
import { teachingRequest } from '../../../../lib/workspace-read';
import { compareHandouts } from '../../../../lib/handout-order';
import {
  questionFile,
  questionPath,
  questionText,
  type StudentQuestions,
} from '../../../../lib/student-chat-files';
import type { WorkspaceHandles } from './workspace-directory';
import type { listChatFiles } from '../data/chat-temporary-files';
import { exploreFiles } from './workspace-reader';
import type { LocalCourseWorkspace, LocalProblem, LocalProblemAttempt } from '../domain/models';
import type { LocalRepository } from '../data/repository';
import type { NativeClassroomState, NativeNotebookArchive } from '../data/platform-api-client';
import type { CourseLayerState } from '../lib/course-layers';
import { courseChats, studentAnswers, studentSessions, sessionProgress } from '../lib/course-files';
import { visibleBankProblems } from '../data/problem-bank-filters';
import { readRemovedMistakes, sortMistakes } from '../data/mistake-book';
import { listWorkspaceFiles, loadWorkspaceFile, type readDirectory } from '../data/workspace-files';
import { memoryTerms, notebookAccess, notebookChunks, searchTerms, safeText } from './context';
import { memoryExcerpt, memoryMatches, memoryTitle } from './memory-recall';
import { examKey, findFocusedProblem } from './problem-focus';
import type { WorkspaceResponse, WorkspaceMatch } from './types';

type Folder = WorkspaceMatch['folder'];
const reads = z.array(teachingRequest).min(1).max(4);

export function visibleWorkspace(workspace: LocalCourseWorkspace, layers: CourseLayerState) {
  const id = workspace.course.id;
  const hidden = new Set(layers.hidden.map((item) => item.targetType + ':' + item.targetId));
  const notebooks = workspace.notebooks.filter(
    (n) => n.courseId === id && !hidden.has('notebook:' + n.id),
  );
  const notebookIds = new Set(notebooks.map((n) => n.id));
  const problems = visibleBankProblems(
    workspace.problems.filter((p) => p.courseId === id && !hidden.has('problem:' + p.id)),
    (p) => layers.problems[p.id]?.layer === 'private',
  );
  return {
    ...workspace,
    notebooks,
    problems,
    memories: workspace.memories.filter(
      (m) =>
        m.courseId === id &&
        m.status === 'active' &&
        (!m.notebookId || notebookIds.has(m.notebookId)),
    ),
    conversations: courseChats(id, workspace.conversations, ''),
  };
}

export type ReadContext = {
  storage?: {
    readDirectory: typeof readDirectory;
    loadWorkspaceFile: typeof loadWorkspaceFile;
    listChatFiles?: typeof listChatFiles;
  };
  handles?: WorkspaceHandles;
  resultSlots?: number;
  /** Current user text, never a model-supplied filename or a prior turn. */
  question?: string;
  skipMemory?: boolean;
  activeMemoryId?: string;
  skipHandouts?: boolean;
  skipPersonalNotes?: boolean;
  repository: LocalRepository;
  workspace: LocalCourseWorkspace;
  layers: CourseLayerState;
  scope: string;
  phone: boolean;
  resetTimes: Record<string, number>;
  activeProblemId?: string;
  activeNote?: { id: string; folder: '笔记' | '讲义' | '临时文件' };
  syncedNotebook?: (id: string) => Promise<NativeNotebookArchive | null>;
  currentConversation?: string;
  studentQuestions?: () => Promise<StudentQuestions>;
  classroom?: NativeClassroomState;
  imageSlots: number;
  // Always the authenticated learner's attempts; the model cannot supply an ID.
  syncedAnswers?: (
    problem: LocalProblem,
    local: LocalProblemAttempt[],
  ) => Promise<LocalProblemAttempt[] | null>;
};

const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
function relevance(text: string, query: string) {
  if (!query) return 1;
  const flat = normalize(text);
  if (flat === normalize(query)) return 1000;
  if (flat.includes(normalize(query))) return 500;
  return searchTerms(query).filter((term) => flat.includes(term)).length;
}
function excerpt(text: string, query: string, length = 4700) {
  if (text.length <= length) return text;
  const index = text.toLowerCase().indexOf(query.toLowerCase());
  const start = Math.max(0, index - 700);
  return (start ? '…' : '') + text.slice(start, start + length) + '…（节选）';
}
const verdicts: Record<string, string> = {
  passed: '正确',
  failed: '错误',
  partial: '部分正确',
  pending: '待判定',
  error: '运行或判题出错',
};
function answerText(a: LocalProblemAttempt) {
  const feedback = a.result?.feedback;
  return [
    new Date(a.createdAt).toISOString(),
    verdicts[a.status] ?? a.status,
    a.score != null ? '得分 ' + a.score : '',
    '学生作答 ' + excerpt(safeText(a.answer), '', 800),
    typeof feedback === 'string' ? feedback.slice(0, 300) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

async function bankRows(ctx: ReadContext, folder: Folder, query: string) {
  const { repository, workspace, resetTimes } = ctx;
  const courseId = workspace.course.id;
  const progress = new Map(
    (await repository.listProblemProgress(courseId))
      .filter((p) => !resetTimes[p.problemId] || (p.lastAttemptAt ?? 0) > resetTimes[p.problemId])
      .map((p) => [p.problemId, p]),
  );
  const mistakes = folder === '错题本';
  const items = mistakes
    ? sortMistakes(
        workspace.problems,
        new Set(
          [...progress.values()].filter((p) => p.hasIncorrectAttempt).map((p) => p.problemId),
        ),
        progress,
        readRemovedMistakes(courseId),
      )
        .filter((e) => e.tab === 'book')
        .map((e) => e.problem)
    : workspace.problems;
  const exact = items.filter((p) => normalize(p.title) === normalize(query) || p.id === query);
  const focus = query
    ? exact.length === 1
      ? exact[0]
      : findFocusedProblem(items, query)
    : items.find((p) => p.id === ctx.activeProblemId);
  if (!query && ctx.activeProblemId && !focus) return [];
  const key = examKey(query);
  const ranked = items
    .map((p) => {
      const label = [p.title, p.chapterName, ...p.tags].join(' ');
      if (/^p[0-9]+$/.test(key) && !new RegExp(key + '(?![0-9])').test(examKey(label)))
        return { p, score: 0, at: 0 };
      const score =
        p === focus
          ? 5000
          : query && key && examKey(label).includes(key)
            ? 2000
            : relevance(label, query) ||
              (typeof p.publicContent.stem === 'string' &&
              normalize(p.publicContent.stem).includes(normalize(query))
                ? 1
                : 0);
      return { p, score, at: progress.get(p.id)?.lastAttemptAt ?? 0 };
    })
    .filter((r) => r.score)
    .sort((a, b) => b.score - a.score || b.at - a.at);
  const top = focus ? [focus] : ranked.slice(0, 4).map((r) => r.p);
  const rows: WorkspaceMatch[] = [];
  if (!query && !focus)
    rows.push({
      folder,
      title: folder + '概览',
      text:
        '共 ' +
        items.length +
        ' 道。按最近一次作答列出前 40 道。\n' +
        ranked
          .slice(0, 40)
          .map(({ p }) => {
            const record = progress.get(p.id);
            return (
              p.title +
              ' · ' +
              (record?.attemptedCount ? (verdicts[record.status] ?? record.status) : '未查到作答')
            );
          })
          .join('\n'),
    });
  for (const p of top.slice(0, rows.length ? 3 : 4)) {
    const doc = await repository.loadProblemDocument(p.id);
    const since = resetTimes[p.id] ?? 0;
    let answers = studentAnswers(
      p.id,
      doc?.problem.courseId === courseId && doc.problem.id === p.id ? doc.attempts : [],
      since,
    );
    let source = '本机记录';
    if (ctx.syncedAnswers && (focus || (query && ranked.length === 1))) {
      try {
        const synced = await ctx.syncedAnswers(p, answers);
        if (synced) {
          answers = studentAnswers(p.id, synced, since);
          source = '本机及已同步记录';
        }
      } catch {
        source = '仅本机记录，无法核实云端';
      }
    }
    const record = progress.get(p.id);
    const linked = workspace.notebooks.find((n) => n.id === p.notebookId);
    const status =
      record?.attemptedCount &&
      (!answers.length || (record.lastAttemptAt ?? 0) > answers[0].createdAt)
        ? '最新进度 ' + (verdicts[record.status] ?? record.status)
        : '';
    rows.push({
      folder,
      title: p.title,
      target: { kind: 'problem', id: p.id },
      text: [
        source + '（最近三次，时间从新到旧）',
        linked
          ? '关联资料 ' +
            (ctx.layers.privateNotebookIds.includes(linked.id) ? '笔记/' : '讲义/') +
            linked.name
          : '',
        status,
        ...answers.slice(0, 3).map(answerText),
        answers.length ? '' : '未查到具体作答',
        '题面 ' + safeText(p.publicContent),
      ]
        .filter(Boolean)
        .join('\n'),
    });
  }
  return rows;
}

async function noteRows(
  ctx: ReadContext,
  folder: Folder,
  request: z.infer<typeof reads>[number],
  images: WorkspaceResponse['images'],
) {
  const { query, page, list } = request;
  const personal = folder === '笔记';
  const rows: { row: WorkspaceMatch; score: number }[] = [];
  const current =
    !list && !query && ctx.activeNote?.folder === folder ? ctx.activeNote.id : undefined;
  const active = (id: string) => (id === current ? 10000 : 0);
  const notebooks = ctx.workspace.notebooks.filter(
    (n) =>
      (!current || n.id === current) && ctx.layers.privateNotebookIds.includes(n.id) === personal,
  );
  // Empty queries fall back here even when the directory was injected.
  // Keep listing and opening files on the same storage backend.
  const files = await (
    ctx.storage
      ? ctx.storage.readDirectory(ctx.scope).then(({ documents }) => documents)
      : listWorkspaceFiles(ctx.scope)
  )
    .then((rows) => rows.filter((row) => (row.folder !== '讲义') === personal))
    .catch(() => null);
  if (list) {
    const items = [...notebooks, ...(files ?? [])];
    if (!personal) items.sort(compareHandouts);
    const names = items
      .map((item) => item.name + (item.kind === 'ink' ? '（手写）' : ''))
      .filter((name) => relevance(name, query));
    return [
      {
        folder,
        title: folder + '目录',
        text: [
          files === null ? '本机文件列表暂不可用。' : '',
          '可见匹配项共 ' + names.length + ' 份。' + (names.length > 60 ? '只列前 60 份。' : ''),
          ...names.slice(0, 60),
        ]
          .filter(Boolean)
          .join('\n'),
        unavailable: files === null && !names.length,
      },
    ];
  }
  const ranked = notebooks
    .map((n) => ({ n, score: active(n.id) || relevance(n.name, query) }))
    .sort((a, b) => b.score - a.score);
  // Read in small batches to avoid loading a whole library of image-heavy notebooks at once.
  for (const { n, score } of ranked.slice(0, 30)) {
    if (!score && rows.length >= 4 && rows.some((r) => r.score >= 500)) break;
    if (!query && rows.length >= 4) break;
    const chunks = await notebookChunks(
      ctx.repository,
      n,
      score || !rows.length ? ctx.syncedNotebook : undefined,
      JSON.stringify([ctx.scope, folder]),
    ).catch(() => []);
    if (!chunks.length && score)
      rows.push({
        score,
        row: { folder, title: n.name, text: '暂无可读正文', unavailable: true },
      });
    for (const chunk of chunks) {
      const hits = relevance(chunk.haystack, query);
      if (hits || score)
        rows.push({
          score: score + hits,
          row: {
            folder,
            target: { kind: 'notebook', id: n.id },
            title: n.name + ' · ' + chunk.title,
            text: chunk.content,
          },
        });
    }
  }
  if (files) {
    const matches = files
      .filter((file) => !current || file.id === current)
      .map((file) => ({ file, score: active(file.id) || relevance(file.name, query) }))
      .sort((a, b) => b.score - a.score);
    for (const { file, score } of matches.slice(0, query ? 10 : 3)) {
      if (file.kind === 'ink' && !active(file.id) && (!query || score < 500)) continue;
      const row: WorkspaceMatch = {
        folder,
        target: { kind: 'file', id: file.id },
        title: file.name,
        text: '',
      };
      try {
        const blob = await (ctx.storage?.loadWorkspaceFile ?? loadWorkspaceFile)(
          ctx.scope,
          file.id,
          file.savedAt,
        );
        if (file.kind === 'doc') {
          const { wordText } = await import('./workspace-word');
          const text = await wordText(blob);
          if (!score && !normalize(text).includes(normalize(query))) continue;
          row.text = excerpt(text, query) || '空白 Word 文档或仅含图片';
          if (personal) row.document = { id: file.id, savedAt: file.savedAt };
        } else if (file.kind === 'text') {
          const text = await blob.text();
          if (!score && !normalize(text).includes(normalize(query))) continue;
          row.text = excerpt(text, query);
        } else if (file.kind === 'pdf' || file.kind === 'image') {
          if (!score) continue;
          row.unavailable = true;
          row.text = '请在聊天中附上文件以读取内容。';
        } else if (file.kind === 'slides') {
          const { slidesText } = await import('../data/office');
          const text = await slidesText(blob);
          if (!score && !normalize(text).includes(normalize(query))) continue;
          row.text = excerpt(text, query);
        } else {
          if (images.length >= ctx.imageSlots) throw new Error();
          const { inkSearchImage } = await import('../data/workspace-ink');
          const pageNumber = page ?? 1;
          const { dataBase64, pages } = await inkSearchImage(file.id, blob, pageNumber);
          images.push({ name: 'ink-' + pageNumber + '.jpg', mimeType: 'image/jpeg', dataBase64 });
          row.text =
            '手写笔记第 ' + pageNumber + ' / ' + pages + ' 页，见附加的手写图片 ' + images.length;
        }
        rows.push({ row, score: score + 100 });
      } catch {
        if (score)
          rows.push({ row: { ...row, unavailable: true, text: '无法读取指定文档或页码' }, score });
      }
    }
  }
  return rows
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((item) => item.row);
}

async function search(
  ctx: ReadContext,
  request: z.infer<typeof reads>[number],
  images: WorkspaceResponse['images'],
): Promise<WorkspaceMatch[]> {
  const { folder, query } = request;
  const { workspace } = ctx;
  if (skipsWorkspace(ctx.question ?? '') || (folder === '笔记' && ctx.skipPersonalNotes))
    return [{ folder, title: folder, text: '本轮已按要求跳过查阅。', unavailable: true }];
  if (folder === '学生') {
    if (!ctx.studentQuestions || request.id || request.page || request.list) return [];
    const body = questionText(await ctx.studentQuestions(), query === questionFile ? '' : query);
    const offset = request.offset ?? 0;
    if (offset >= body.length) return [];
    const next = offset + 4500;
    return [
      {
        folder,
        title: questionFile,
        text: body.slice(offset, next) + (next < body.length ? '\n（节选，可续读）' : ''),
        target: { kind: 'studentQuestions', id: questionPath },
        location: {
          path: '学生/' + questionFile + '.md',
          offset,
          ...(next < body.length ? { nextOffset: next } : {}),
        },
      },
    ];
  }
  if (folder === '讲义' && ctx.skipHandouts)
    return [{ folder, title: folder, text: '已按本轮要求跳过讲义。', unavailable: true }];
  if (folder === '讲义' || folder === '笔记' || folder === '临时文件') {
    if (ctx.handles)
      return exploreFiles(ctx, ctx.handles, folder, request, images, () =>
        noteRows(ctx, folder, request, images),
      );
    if (request.id || request.offset || folder === '临时文件') return [];
  } else if (request.id || request.offset || request.list || request.page) return [];
  // A mixed batch may request overviews and synonyms on all items. Only file
  // roots use these hints. Structured records still use the exact scoped query.
  switch (folder) {
    case '讲义':
    case '笔记':
      return noteRows(ctx, folder, request, images);
    case '题库':
    case '错题本':
      return ctx.phone ? [] : bankRows(ctx, folder, query);
    case '记忆': {
      if (ctx.skipMemory)
        return [{ folder, title: folder, text: '已按本轮要求跳过记忆。', unavailable: true }];
      const candidates =
        !query && ctx.activeMemoryId
          ? workspace.memories.filter((m) => m.id === ctx.activeMemoryId)
          : workspace.memories;
      return memoryMatches(candidates, query, memoryTerms(query), true)
        .filter((r) => !query || r.score)
        .sort((a, b) => b.score - a.score || b.memory.updatedAt - a.memory.updatedAt)
        .slice(0, 4)
        .map(({ memory, concepts, offset }) => {
          const labels = concepts.length ? '关联概念 · ' + concepts.join('、') + '\n' : '';
          return {
            folder,
            target: { kind: 'memory' as const, id: memory.id },
            title: memoryTitle(memory),
            text: labels + memoryExcerpt(memory.text, offset, 4800 - labels.length),
          };
        });
    }
    case '课堂':
      return ctx.phone
        ? []
        : studentSessions(workspace.course.id, ctx.classroom)
            .map((s) => ({
              folder,
              target: { kind: 'session' as const, id: s.id },
              title: s.name || s.className + ' 第' + s.number + '节',
              text: [
                sessionProgress(s),
                ...s.items.map(
                  (i) =>
                    i.title +
                    ' · ' +
                    (i.myStatus ? (verdicts[i.myStatus] ?? i.myStatus) : '未作答'),
                ),
              ].join('\n'),
            }))
            .filter((s) => relevance(s.title + ' ' + s.text, query))
            .slice(0, 4);
    case '聊天': {
      const matches: WorkspaceMatch[] = [];
      for (const c of workspace.conversations
        .filter((c) => c.id !== ctx.currentConversation)
        .sort((a, b) => relevance(b.title, query) - relevance(a.title, query))
        .slice(0, 20)) {
        const messages = await ctx.repository.listMessages(c.id);
        const text = messages
          .filter((m) => m.conversationId === c.id && (m.role === 'user' || m.role === 'assistant'))
          .map((m) => m.role + ' ' + m.text)
          .join('\n');
        if (text && (relevance(c.title, query) || normalize(text).includes(normalize(query))))
          matches.push({
            folder,
            target: { kind: 'chat', id: c.id },
            title: c.title,
            text: excerpt(text, query),
          });
        if (matches.length === 3) break;
      }
      return matches;
    }
  }
}

export async function readWorkspace(
  ctx: ReadContext,
  requests: unknown,
): Promise<WorkspaceResponse> {
  const scope = z.tuple([z.string().nullable(), z.string()]).parse(JSON.parse(ctx.scope));
  if (scope[1] !== ctx.workspace.course.id) throw new Error('工作空间与当前课程不符。');
  const results: WorkspaceMatch[] = [];
  const images: WorkspaceResponse['images'] = [];
  let remaining = 3;
  const fetchNotebook = ctx.syncedNotebook;
  const access = notebookAccess(ctx.question ?? '', ctx.layers.privateNotebookIds, ctx);
  const input: ReadContext = {
    ...ctx,
    workspace: visibleWorkspace(
      {
        ...ctx.workspace,
        notebooks: ctx.workspace.notebooks.filter(access.allows),
      },
      ctx.layers,
    ),
    skipPersonalNotes: access.skipPersonalNotes,
    skipHandouts: access.skipHandouts,
    syncedNotebook: fetchNotebook
      ? async (id) => (remaining-- > 0 ? fetchNotebook(id) : null)
      : undefined,
  };
  const batch = reads.parse(requests);
  const slots = Math.min(16, ctx.resultSlots ?? 16);
  if (batch.length > slots) throw new Error('本轮查阅结果已达上限。');
  for (const [index, request] of batch.entries()) {
    const { folder, query } = request;
    try {
      const rows = await search(input, request, images);
      if (rows.length) {
        for (const row of rows.slice(0, slots - results.length - (batch.length - index - 1)))
          results.push({
            ...row,
            title: row.title.slice(0, 300),
            text: excerpt(row.text, '', 4800),
          });
      } else
        results.push({
          folder,
          title: query || folder,
          text: '在本次可查阅范围内未找到匹配内容。',
          unavailable: true,
        });
    } catch {
      results.push({
        folder,
        title: query || folder,
        text: '读取失败，请勿推断内容。',
        unavailable: true,
      });
    }
  }
  return { results, images };
}
