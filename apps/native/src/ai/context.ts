import { relatedMemories, topicTag, normalizeConcept } from '../lib/memory-links';
import { studentAnswers } from '../lib/course-files';
import { groupNotebookTranslations } from '../lib/notebook-translations';
import type { LocalCourseEvent } from '../domain/learning-experiences';
import type {
  LocalCourseLearningState,
  LocalCourseWorkspace,
  LocalMessage,
  LocalNotebook,
  LocalNotebookDocument,
  LocalStudyMemory,
} from '../domain/models';
import type { LocalRepository } from '../data/repository';
import { findFocusedProblem, focusedProblemText } from './problem-focus';
import type { NativeChatContext, NativeChatSurface } from './types';

const MAX_NOTES = 6;
const MAX_NOTE_CHARS = 5000;
const MAX_NOTES_TOTAL_CHARS = 20_000;
const CHUNK_CHARS = 2400;
const MAX_SEARCHED_NOTEBOOKS = 30;

interface NoteChunk {
  id: string;
  notebookId: string;
  notebook: string;
  title: string;
  content: string;
  /** 小写、NFKC 后的标题和正文，检索用。 */
  haystack: string;
}

// 笔记本内容切块后缓存，避免每次发消息都重新读整本笔记。
const chunkCaches = new WeakMap<LocalRepository, Map<string, NoteChunk[]>>();

function normalized(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase();
}

/** 页面 JSON 里的可读文字（图片笔记的页面没有 Markdown）。 */
function readableText(value: unknown, output: string[] = [], depth = 0): string[] {
  if (depth > 8 || output.length > 400) return output;
  if (typeof value === 'string') {
    const text = value.trim();
    if (text && !/^(data:|blob:|https?:\/\/|\/)/.test(text) && !/^[\w-]{16,}$/.test(text)) {
      output.push(text);
    }
  } else if (Array.isArray(value)) {
    for (const item of value) readableText(item, output, depth + 1);
  } else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (/^(id|src|url|style|color|className|type|width|height|x|y)$/i.test(key)) continue;
      readableText(item, output, depth + 1);
    }
  }
  return output;
}

/**
 * 笔记 Markdown 里内嵌的 data: 图片（一本 CPSC 110 讲义 90% 以上是 base64）会被切成乱码片段，
 * 还会随机命中检索词。切块前换成一个占位。
 */
export function withoutInlineImages(markdown: string): string {
  return markdown
    .replace(/!\[([^\]]*)\]\(data:[^)]*\)/g, (_, alt: string) => (alt ? `[图：${alt}]` : '[图]'))
    .replace(/<img[^>]+src=["']data:[^"']*["'][^>]*>/gi, '[图]')
    .replace(/data:[a-z]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{100,}/gi, '[图]');
}

export function safeText(value: unknown) {
  return withoutInlineImages(
    JSON.stringify(value ?? '', (key, v) =>
      /^(dataBase64|base64|strokes|images|imageData|grading|hiddenTests|referenceAnswer)$/i.test(
        key,
      )
        ? undefined
        : v,
    ),
  );
}

export function notebookSections(
  document: Pick<LocalNotebookDocument, 'notebook' | 'pages' | 'markdownSections'>,
) {
  const notebook = document.notebook;
  const belongs = (row: { notebookId: string; courseId: string | null }) =>
    row.notebookId === notebook.id && (row.courseId == null || row.courseId === notebook.courseId);
  const markdown = document.markdownSections.filter(belongs);
  return markdown.length
    ? markdown
        .sort((left, right) => left.order - right.order)
        .map((section) => ({ id: section.id, title: section.title, text: section.markdown }))
    : document.pages
        .filter(belongs)
        .sort((left, right) => left.order - right.order)
        .map((page) => ({
          id: page.id,
          title: page.title,
          text: readableText(page.content).join('\n'),
        }));
}

export function chunksOf(
  document: Pick<LocalNotebookDocument, 'notebook' | 'pages' | 'markdownSections'>,
): NoteChunk[] {
  const notebook = document.notebook;
  return notebookSections(document).flatMap((section) => {
    const text = withoutInlineImages(section.text).trim();
    if (!text) return [];
    const parts: string[] = [];
    for (let start = 0; start < text.length; start += CHUNK_CHARS) {
      parts.push(text.slice(start, start + CHUNK_CHARS));
    }
    return parts.map((content, index) => ({
      id: `${section.id}${parts.length > 1 ? `#${index + 1}` : ''}`,
      notebookId: notebook.id,
      notebook: notebook.name,
      title: section.title || notebook.name,
      content,
      haystack: normalized(`${notebook.name}\n${section.title}\n${content}`),
    }));
  });
}

export async function notebookChunks(
  repository: LocalRepository,
  notebook: LocalNotebook,
): Promise<NoteChunk[]> {
  const key = JSON.stringify([notebook.courseId, notebook.id, notebook.updatedAt]);
  const chunkCache = chunkCaches.get(repository) ?? new Map<string, NoteChunk[]>();
  chunkCaches.set(repository, chunkCache);
  const cached = chunkCache.get(key);
  if (cached) return cached;
  const document = await repository.loadNotebookDocument(notebook.id);
  if (
    !document ||
    document.notebook.courseId !== notebook.courseId ||
    document.notebook.id !== notebook.id
  )
    return [];
  const chunks = chunksOf(document);
  if (chunkCache.size >= 60) chunkCache.clear();
  if (chunks.length) chunkCache.set(key, chunks);
  return chunks;
}

/** 检索词：英文/数字整词，中文用两字片段（Intl 分词对“导数”“极限”这类两字词也要命中）。 */
export function searchAliases(text: string) {
  // A whole bilingual algorithm name is a better signal than the word "sort" alone.
  return /(?:选择排序|\bsel(?:ec|ce)tion[ _-]*sort\b)/.test(normalized(text))
    ? ['selection sort', 'selection_sort', '选择排序']
    : [];
}

export function searchTerms(text: string): string[] {
  const terms = new Set(searchAliases(text));
  const value = normalized(text);
  for (const word of value.match(/[a-z][a-z0-9_+-]{2,}|\d+(?:\.\d+)?/g) ?? []) terms.add(word);
  for (const run of value.match(/[\p{Script=Han}]{2,}/gu) ?? []) {
    const chars = [...run];
    for (let index = 0; index + 1 < chars.length; index += 1) {
      terms.add(chars[index] + chars[index + 1]);
    }
  }
  return [...terms].slice(0, 60);
}

const STOP_TERMS = new Set([
  '什么',
  '怎么',
  '为什',
  '么是',
  '一下',
  '这个',
  '那个',
  '可以',
  '如何',
  '是不',
  '不是',
  'the',
  'and',
  'what',
  'how',
  'why',
]);

function score(chunk: NoteChunk, primary: string[], secondary: string[]): number {
  let total = 0;
  for (const term of primary) {
    if (STOP_TERMS.has(term) || !chunk.haystack.includes(term)) continue;
    total += term.length > 2 ? 4 : 3;
  }
  for (const term of secondary) {
    if (!STOP_TERMS.has(term) && chunk.haystack.includes(term)) total += 1;
  }
  return total;
}

const MAX_MEMORIES = 30;
const MAX_LINKED_MEMORIES = 20;
/**
 * 「看过参考答案 / 隐藏测试」的求助记录每点一次就多一条，以前能占满记忆名额，
 * 每条回答都挂着一串求助珠子。相关的优先，加上“最近”补进来的，总共最多几条。
 */
const MAX_HELP_MEMORIES = 3;
const HELP_MEMORY_KINDS = new Set(['solution_help', 'hidden_tests_help']);
const isHelpMemory = (memory: LocalStudyMemory) => HELP_MEMORY_KINDS.has(memory.kind);

function memoryRefs(memory: LocalStudyMemory): string[] {
  return memory.sourceReferences.filter((item): item is string => typeof item === 'string');
}

/**
 * 按星图连线挑记忆：和这次检索到的笔记节、笔记本、概念连着的珠子优先，
 * 再用最近的记忆补满。记忆越多，带给 Agent 的越相关，而不是越杂。
 */
export function recallMemories(
  candidates: LocalStudyMemory[],
  notes: NativeChatContext['notes'],
  terms: string[],
  focus?: {
    memoryId?: string;
    problem?: LocalCourseWorkspace['problems'][number];
    conversationId?: string;
  },
): NativeChatContext['memories'] {
  const sections = new Set(notes.map((note) => `section:${note.id.split('#')[0]}`));
  const notebooks = new Set(notes.flatMap((note) => (note.notebookId ? [note.notebookId] : [])));
  const concepts = new Set(
    focus?.problem?.tags.filter(topicTag).map((tag) => 'concept:' + normalizeConcept(tag)),
  );
  const selected = focus?.memoryId ? candidates.find((m) => m.id === focus.memoryId) : undefined;
  const neighbours = new Set(
    selected
      ? relatedMemories(selected, candidates)
          .slice(0, 4)
          .map((link) => link.memory.id)
      : [],
  );
  const scored = candidates.map((memory) => {
    const refs = memoryRefs(memory);
    let value = selected === memory ? 40 : neighbours.has(memory.id) ? 8 : 0;
    if (focus?.problem && refs.includes('problem:' + focus.problem.id)) value += 14;
    if (focus?.conversationId && memory.conversationId === focus.conversationId) value += 2;
    if (
      concepts.size &&
      refs.some((ref) => concepts.has(normalized(ref).trim().replace(/\s+/g, ' ')))
    )
      value += 4;
    if (refs.some((ref) => sections.has(ref))) value += 6;
    if (memory.notebookId && notebooks.has(memory.notebookId)) value += 3;
    const haystack = normalized(
      `${memory.title} ${refs.filter((ref) => ref.startsWith('concept:')).join(' ')}`,
    );
    value += Math.min(6, terms.filter((term) => haystack.includes(term)).length * 2);
    return { memory, value };
  });
  let helpCount = 0;
  const linked = scored
    .filter(({ value }) => value > 0)
    .sort(
      (left, right) => right.value - left.value || right.memory.updatedAt - left.memory.updatedAt,
    )
    .filter(({ memory }) => !isHelpMemory(memory) || ++helpCount <= MAX_HELP_MEMORIES)
    .slice(0, MAX_LINKED_MEMORIES)
    .map(({ memory }) => memory);
  const linkedIds = new Set(linked.map((memory) => memory.id));
  const recent = candidates
    .filter((memory) => !linkedIds.has(memory.id))
    .sort((left, right) => right.updatedAt - left.updatedAt)
    // 刚看过答案的那条仍要让下一轮看到，但求助记录总共最多 MAX_HELP_MEMORIES 条。
    .filter((memory) => !isHelpMemory(memory) || ++helpCount <= MAX_HELP_MEMORIES)
    .slice(0, MAX_MEMORIES - linked.length);
  return [...linked, ...recent].map((memory) => ({
    id: memory.id,
    kind: memory.kind.slice(0, 80),
    title: memory.title.slice(0, 300),
    text: memory.text.slice(0, 1200),
    concepts: memoryRefs(memory)
      .filter((ref) => ref.startsWith('concept:'))
      .map((ref) => ref.slice('concept:'.length).slice(0, 60))
      .slice(0, 6),
  }));
}

export interface BuildNativeChatContextInput {
  repository: LocalRepository;
  workspace: LocalCourseWorkspace;
  surface: NativeChatSurface;
  /** 学习进度之内的笔记本（已按学习顺序排好）。 */
  readableNotebooks: LocalNotebook[];
  learningState: LocalCourseLearningState | null;
  scheduleItems: LocalCourseEvent[];
  history: LocalMessage[];
  resetTimes?: Record<string, number>;
  activeProblemId?: string;
  activeMemoryId?: string;
}

function localDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 这次提问要带给 Agent 的本机资料：按问题挑笔记片段，手机不带题库。 */
export async function buildNativeChatContext(
  input: BuildNativeChatContextInput,
): Promise<NativeChatContext> {
  const { repository, workspace, surface, readableNotebooks, learningState, history } = input;
  const question = history.at(-1)?.role === 'user' ? (history.at(-1)?.text ?? '') : '';
  const earlier = history
    .slice(-5, -1)
    .map((message) => message.text.slice(0, 600))
    .join('\n');

  // 学生还没标记学习进度时，不能一条笔记都不给：从整门课的笔记里检索，并告诉 Agent 进度未设置。
  const progressUnset = readableNotebooks.length === 0;
  const searched = (progressUnset ? workspace.notebooks : readableNotebooks).slice(
    -MAX_SEARCHED_NOTEBOOKS,
  );
  const chunks = (
    await Promise.all(searched.map((notebook) => notebookChunks(repository, notebook)))
  ).flat();
  const primary = searchTerms(question);
  const secondary = searchTerms(earlier);
  let picked = chunks
    .map((chunk) => ({ chunk, value: score(chunk, primary, secondary) }))
    .filter(({ value }) => value >= 3)
    .sort((left, right) => right.value - left.value)
    .map(({ chunk }) => chunk);
  if (!picked.length) {
    // 没命中（比如“继续”“这题怎么做”配照片）：给正在学的那本的开头几节。
    const currentId = learningState?.currentNotebookId ?? searched.at(-1)?.id;
    picked = chunks.filter((chunk) => chunk.notebookId === currentId).slice(0, 2);
  }
  const notes: NativeChatContext['notes'] = [];
  let budget = MAX_NOTES_TOTAL_CHARS;
  for (const chunk of picked) {
    if (notes.length >= MAX_NOTES || budget <= 0) break;
    const content = chunk.content.slice(0, Math.min(MAX_NOTE_CHARS, budget));
    budget -= content.length;
    notes.push({
      id: chunk.id,
      notebookId: chunk.notebookId,
      notebook: chunk.notebook,
      title: chunk.title,
      content,
    });
  }

  const readableIds = new Set(
    (progressUnset ? workspace.notebooks : readableNotebooks).map((notebook) => notebook.id),
  );
  // A solution may have been revealed while the chat workspace stayed mounted.
  // Read local help memories again so the very next AI turn sees that snapshot.
  let memoryCandidates = workspace.memories;
  try {
    memoryCandidates =
      (await repository.loadCourseWorkspace(workspace.course.id))?.memories ?? memoryCandidates;
  } catch {
    // Keep the last readable workspace available if a refresh cannot be read.
  }
  const focused =
    surface === 'phone'
      ? undefined
      : (findFocusedProblem(workspace.problems, question) ??
        workspace.problems.find((p) => p.id === input.activeProblemId) ??
        findFocusedProblem(workspace.problems, question, earlier));
  const memories = recallMemories(
    memoryCandidates
      .filter((memory) => memory.courseId === workspace.course.id && memory.status === 'active')
      .filter((memory) => !memory.notebookId || readableIds.has(memory.notebookId)),
    notes,
    [...primary, ...secondary],
    {
      memoryId: input.activeMemoryId,
      problem: focused ?? undefined,
      conversationId: history.at(-1)?.conversationId,
    },
  );

  const today = localDateKey();
  const windowStart = localDateKey(new Date(Date.now() - 14 * 86_400_000));
  const calendar = input.scheduleItems
    .filter((event) => event.courseId === workspace.course.id && event.date >= windowStart)
    .sort((left, right) => left.date.localeCompare(right.date))
    .slice(0, 80)
    .map((event) => ({
      id: event.id.slice(0, 240),
      title: event.title.slice(0, 300),
      date: event.date,
      kind: event.kind,
      status: event.status,
    }));

  const currentNotebook = workspace.notebooks.find(
    (notebook) => notebook.id === learningState?.currentNotebookId,
  );
  const context: NativeChatContext = {
    today,
    progress: {
      completedNotebooks: groupNotebookTranslations(readableNotebooks).length,
      totalNotebooks: groupNotebookTranslations(workspace.notebooks).length,
      currentNotebook: currentNotebook?.name ?? null,
      ...(progressUnset ? { unset: true } : {}),
    },
    notes,
    memories,
    calendar,
    attempts: [],
    problems: [],
  };

  // 题库只在 iPad / 桌面端提供。
  if (surface !== 'phone') {
    const visibleIds = new Set(workspace.problems.map((p) => p.id));
    const progress = (await repository.listProblemProgress(workspace.course.id)).filter(
      (item) =>
        visibleIds.has(item.problemId) &&
        (!input.resetTimes?.[item.problemId] ||
          (item.lastAttemptAt ?? 0) > input.resetTimes[item.problemId]),
    );
    const progressById = new Map(progress.map((item) => [item.problemId, item]));
    const recent = await Promise.all(
      [
        ...new Set([
          ...(focused ? [focused.id] : []),
          ...progress
            .filter((item) => item.latestAttemptId)
            .sort((a, b) => (b.lastAttemptAt ?? 0) - (a.lastAttemptAt ?? 0))
            .map((p) => p.problemId),
        ]),
      ]
        .slice(0, 8)
        .map((id) => repository.loadProblemDocument(id)),
    );
    context.attempts = recent.flatMap((document) => {
      if (
        !document ||
        document.problem.courseId !== workspace.course.id ||
        !visibleIds.has(document.problem.id)
      )
        return [];
      const attempt = studentAnswers(
        document.problem.id,
        document.attempts,
        input.resetTimes?.[document.problem.id],
      )[0];
      if (!attempt) return [];
      const result = (attempt.result ?? {}) as Record<string, unknown>;
      return [
        {
          problemId: document.problem.id,
          title: document.problem.title.slice(0, 300),
          status: attempt.status.slice(0, 80),
          answer: safeText(attempt.answer).slice(0, 1200),
          feedback: typeof result.feedback === 'string' ? result.feedback.slice(0, 800) : undefined,
        },
      ];
    });
    // 学生点名了某道题：把题面原文和参考答案带上，不然 Agent 只看得到标题。
    if (focused)
      context.focusProblem = {
        id: focused.id,
        title: focused.title.slice(0, 300),
        text: focusedProblemText(focused),
      };
    const problemTerms = [...primary, ...secondary];
    context.problems = workspace.problems
      .filter((problem) => problem.status !== 'archived')
      .map((problem) => {
        const haystack = normalized(`${problem.title} ${problem.tags.join(' ')}`);
        return {
          problem,
          hits:
            problem.id === focused?.id
              ? Number.MAX_SAFE_INTEGER
              : problemTerms.filter((term) => haystack.includes(term)).length,
        };
      })
      .sort((left, right) => right.hits - left.hits)
      .slice(0, 40)
      .map(({ problem }) => ({
        id: problem.id,
        title: problem.title.slice(0, 300),
        type: problem.type,
        difficulty: problem.difficulty,
        tags: problem.tags.slice(0, 12).map((tag) => tag.slice(0, 80)),
        excerpt: JSON.stringify(problem.publicContent).slice(0, 600),
        status: progressById.get(problem.id)?.status ?? null,
      }));
  }

  return context;
}
