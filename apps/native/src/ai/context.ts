import { skipsPersonalNotes, skipsWorkspace } from '../../../../lib/chat/context-opt-out';
import { recallMemories, skipsMemory } from './memory-recall';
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
import type { NativeNotebookArchive } from '../data/platform-api-contracts';
import { currentHandoutIndex, type HandoutTopicIndex } from '../../../../lib/handout-topics';
import {
  explicitHandoutTopic,
  handoutAliases,
  handoutQuery,
  numberedHandout,
  skipsHandouts,
  skipsAutomaticSearch,
} from './handout-search';
import { findFocusedProblem, focusedProblemText } from './problem-focus';
import type { NativeChatContext, NativeChatSurface } from './types';

export { recallMemories } from './memory-recall';

const MAX_NOTES = 4;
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

// Keep examples and design recipes intact at ordinary paragraph boundaries.
// Very long paragraphs and fenced blocks must still fit the transport limit.
function passageParts(text: string) {
  const parts: string[] = [];
  let start = 0,
    fence = '';
  function split(end: number) {
    while (end - start > MAX_NOTE_CHARS) {
      let stop = start + MAX_NOTE_CHARS;
      if (/[\uD800-\uDBFF]/.test(text[stop - 1])) stop--;
      parts.push(text.slice(start, stop));
      start = stop;
    }
    const body = text.slice(start, end).trim();
    if (body) parts.push(body);
    start = end;
  }
  for (const gap of text.matchAll(/^ {0,3}(```|~~~).*|\r?\n[ \t]*\r?\n/gm)) {
    if (gap[1]) fence = fence === gap[1] ? '' : fence || gap[1];
    else if (!fence && gap.index - start >= CHUNK_CHARS) {
      const next = gap.index + gap[0].length;
      const prefix = text.slice(next, next + 12);
      // Keep the next sample and any trailing delimiters with the example.
      if (/^ {0,3}(```|~~~|[)\]}])/.test(prefix)) continue;
      if (text.length - next > 320 || /^#{1,6}\s/.test(prefix)) split(next);
    }
  }
  split(text.length);
  return parts;
}

export function chunksOf(
  document: Pick<LocalNotebookDocument, 'notebook' | 'pages' | 'markdownSections'>,
): NoteChunk[] {
  const notebook = document.notebook;
  return notebookSections(document).flatMap((section) => {
    const text = withoutInlineImages(section.text).trim();
    if (!text) return [];
    const parts = passageParts(text);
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

function chunkKey(notebook: LocalNotebook, view = 'course') {
  return JSON.stringify([
    view,
    notebook.courseId,
    notebook.id,
    notebook.createdAt,
    notebook.updatedAt,
    notebook.kind,
    notebook.name,
    notebook.description,
    notebook.sectionCount,
    notebook.tags,
  ]);
}

// Called only after resolving a fresh, visible, course-scoped catalog entry.
// An identifier found in the lecture already used for this question should
// take precedence over unrelated files when the Agent asks for more detail.
export function cachedNotebookMatch(
  repository: LocalRepository,
  notebook: LocalNotebook,
  query: string,
) {
  const chunks = chunkCaches.get(repository)?.get(chunkKey(notebook));
  const key = normalized(query);
  return key.length >= 3 && !!chunks?.some((chunk) => chunk.haystack.includes(key));
}

export async function notebookChunks(
  repository: LocalRepository,
  notebook: LocalNotebook,
  syncedNotebook?: (id: string) => Promise<NativeNotebookArchive | null>,
  view?: string,
): Promise<NoteChunk[]> {
  const key = chunkKey(notebook, view);
  const chunkCache = chunkCaches.get(repository) ?? new Map<string, NoteChunk[]>();
  chunkCaches.set(repository, chunkCache);
  const cached = chunkCache.get(key);
  if (cached) return cached;
  let document = await repository.loadNotebookDocument(notebook.id);
  // Courses initially sync only the catalog. Never import an archive, update
  // progress or overwrite the student's edits while answering a question.
  if (!document?.pages.length && !document?.markdownSections.length && syncedNotebook) {
    const archive = await syncedNotebook(notebook.id);
    if (archive) document = { ...archive, pages: archive.notebookPages };
  }
  if (
    !document ||
    document.notebook.courseId !== notebook.courseId ||
    document.notebook.updatedAt !== notebook.updatedAt ||
    document.notebook.name !== notebook.name ||
    document.notebook.kind !== notebook.kind ||
    document.notebook.id !== notebook.id
  )
    return [];
  const chunks = chunksOf(document);
  if (chunks.length && Number.isFinite(notebook.updatedAt)) {
    if (chunkCache.size >= 60) chunkCache.clear();
    chunkCache.set(key, chunks);
  }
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

// Resolve only an unambiguous heading in the entire visible course. The
// local document budget must not turn two matches into a unique result.
function indexedHandout(
  ranked: { notebook: LocalNotebook; priority: number }[],
  topics: ReadonlyMap<string, HandoutTopicIndex>,
  question: string,
) {
  const topic = explicitHandoutTopic(question);
  if (!topic) return;
  const matches = ranked.flatMap(({ notebook }, position) => {
    const index = topics.get(notebook.id);
    return notebook.kind === 'markdown' &&
      currentHandoutIndex(index, notebook) &&
      index.topics.includes(topic)
      ? [{ notebook, position, contentVersion: index.contentVersion, topic }]
      : [];
  });
  return matches.length === 1 ? matches[0] : undefined;
}

function hasWorkedExample(content: string) {
  const heading = /^#{1,6}[ \t]+(?:(?:worked )?examples?\b|示例|例子)/im.exec(content);
  if (!heading) return false;
  const section = content.slice(heading.index + heading[0].length).split(/^#{2,6}[ \t]/m, 1)[0];
  for (const [, , code] of section.matchAll(
    /^ {0,3}(\x60{3}|~~~)[^\n]*\n([\s\S]*?)^ {0,3}\1[ \t]*$/gm,
  )) {
    if (/\b(?:def |define )/.test(code) && /\b(?:expect\(|check-expect\b)/.test(code)) return true;
  }
  return false;
}

async function relevantHandouts(
  input: BuildNativeChatContextInput,
  visible: LocalNotebook[],
  question: string,
) {
  if (!visible.length || !question.trim() || skipsAutomaticSearch(question)) return [];
  // Greetings often occur verbatim on the first and last slide of a class.
  if (
    /^(?:谢谢(?:你)?|好的?|懂了|知道了|明白了|你好|嗨|hi|hello|ok(?:ay)?|thanks?|thank you)[!！.。~ ]*$/i.test(
      question.trim(),
    )
  )
    return [];
  // Remove question frames before forming Han bigrams and code identifiers.
  // Preserve quoted searches verbatim, including literal hyphenated names.
  const topic = question.replace(
    /([“"「《\x60][^”"」》\x60\n]+[”"」》\x60])|(?:怎么|如何)理解|为什么|是?什么意思|是什么|什么是|请问|(?<![\w-])(?:step[ ‐‑–—-]+by[ ‐‑–—-]+step|line[ ‐‑–—-]+by[ ‐‑–—-]+line)(?![\w-])/gi,
    (_, literal) => literal ?? ' ',
  );
  const query = handoutQuery(
    topic,
    // Bare numbers are usually example inputs. Numbered resources have
    // their own phrase aliases (Module 5, 第六讲, W7.2, ...).
    searchTerms(topic).filter((t) => !STOP_TERMS.has(t) && !/^\d/.test(t)),
    searchAliases(topic),
  );
  if (query.empty) return [];
  const named = numberedHandout(
    question
      .trim()
      .replace(/^(?:请|帮我|请帮我)?(?:概括|总结|讲解|查看|查阅)|^(?:summarize|explain|show) /i, '')
      .replace(/(?:的?内容|讲了什么|讲什么|的?概览)?[。！？?]?$/, ''),
  );
  const ranked = visible
    .filter((n) => !input.privateNotebookIds?.includes(n.id) && (!named || named(n.name)))
    .map((notebook) => ({
      notebook,
      priority: query.priority(
        [notebook.name, ...(notebook.tags ?? []), notebook.description].join(' '),
      ),
    }))
    .sort((a, b) => b.priority - a.priority);
  const { handoutTopics, syncedNotebook } = input;
  const strongTitle = named || ranked[0]?.priority >= 0.65;
  const hint =
    !strongTitle && handoutTopics?.size && syncedNotebook && input.privateNotebookIds
      ? indexedHandout(ranked, handoutTopics, question)
      : undefined;
  if (!strongTitle && !hint && !query.searchBody) return [];
  const batch = ranked.slice(0, MAX_SEARCHED_NOTEBOOKS);
  // Reserve a slot, retaining the same local read limit and ordering.
  const slot = hint ? Math.min(hint.position, batch.length - 1) : -1;
  const chunks = await Promise.all(
    batch.map(({ notebook }, index) => {
      if (index === slot) return [];
      const fetch =
        !index && strongTitle && notebook.kind === 'markdown' ? syncedNotebook : undefined;
      return notebookChunks(input.repository, notebook, fetch).catch(() => []);
    }),
  );
  // A direct request for a numbered lecture concerns the document itself.
  // Its number may appear only in the filename, not in its opening paragraph.
  if (named) return chunks.flat().slice(0, 2);
  if (hint && syncedNotebook) {
    const passages = await notebookChunks(
      input.repository,
      hint.notebook,
      async (id) => {
        // Use the single remote read only if all local sources were empty.
        if (query.rank(chunks.flat()).length) return null;
        const archive = await syncedNotebook(id);
        return archive?.notebook.contentVersion === hint.contentVersion ? archive : null;
      },
      'topic:' + hint.contentVersion,
    ).catch(() => []);
    chunks[slot] = passages.filter((chunk) => handoutAliases(chunk.content).includes(hint.topic));
  }
  const available = chunks.flat();
  const hits = query.rank(available);
  const first = hits[0];
  // A design guide often states the steps at the top and only shows the
  // complete, tested implementation in a separate Examples section. Rank
  // by topic first, then look within that same authorized guide. Never
  // fetch an extra document or expand concept-only questions.
  if (
    first &&
    /\b(?:htdf|function design recipe|how to design functions)\b|函数设计配方/i.test(question) &&
    /完整|全套|写(?:一|个|出)|示范|示例|\b(?:full|complete|write|worked example)\b/i.test(
      question,
    ) &&
    !/只(?:要|给|讲).{0,6}(?:提示|概念)|(?:不要|不用|不写).{0,6}(?:代码|示例)|\b(?:hint only|no code)\b/i.test(
      question,
    ) &&
    /\b(?:htdf|how to design functions|function design recipe)\b|函数设计配方/i.test(first.content)
  ) {
    const example = available.find(
      (part) =>
        part.notebookId === first.notebookId &&
        part.id.replace(/#\d+$/, '') === first.id.replace(/#\d+$/, '') &&
        hasWorkedExample(part.content),
    );
    if (example && example !== first)
      return [first, example, ...hits.slice(1).filter((item) => item !== example)];
  }
  return hits;
}

const FOLLOW_UP =
  /^(?:那|能否|可以|请|能)?(?:再(?:解释|讲|说|来)|继续|没懂|还是不懂|为什么[？?。]?$|这一步|这题|然后呢|展开|换个)|^(?:again|continue|why[?!.]?|explain again|what next)$/i;

const MEMORY_FILLERS = new Set(
  'about are can did does explain for from have last made memory memories please previous remember tell that this using was were with you your'.split(
    ' ',
  ),
);
const GENERAL_MISTAKE_TERMS = new Set('错误 错因 犯错 error errors mistake mistakes'.split(' '));

// Strip conversational filler before splitting Han text into adjacent pairs.
// Otherwise e.g. "我以前在…" can outrank the actual topic of the question.
export function memoryTerms(text: string) {
  const topics = normalized(text)
    .replace(/\b(?:ubc|cpsc|csc|mat|math|stat|econ|eco|phl)(?:[ -]*\d{2,3}[a-z]?)?\b/g, ' ')
    .replace(
      /之前|上次|我的|我在|以前|最近|记忆|记得|记住|记录|问题|学习|个人|帮我|讲解|解释|一个|一些|哪些|这次|这个|这道|题目|详细|为什么|上回|请问|你能|能再|有没有|哪个|的是|是否|能否|这题|哪里|关于|容易|一步|写过|犯过|什么|怎么|如何|一下|可以/g,
      ' ',
    );
  // Keep known phrases intact. Splitting 函数组合 also produces 数组 (array).
  const aliases = handoutAliases(topics);
  const terms = searchTerms(topics).filter(
    (t) => !STOP_TERMS.has(t) && !MEMORY_FILLERS.has(t) && !aliases.some((a) => a.includes(t)),
  );
  const specific = [...aliases, ...terms.filter((t) => !GENERAL_MISTAKE_TERMS.has(t))];
  return specific.length ? specific : terms;
}

export interface BuildNativeChatContextInput {
  repository: LocalRepository;
  workspace: LocalCourseWorkspace;
  surface: NativeChatSurface;
  /** 学习进度之内的笔记本（已按学习顺序排好）。 */
  readableNotebooks: LocalNotebook[];
  /** Personal notes are read on demand through the 笔记 workspace tool. */
  privateNotebookIds?: string[];
  handoutTopics?: ReadonlyMap<string, HandoutTopicIndex>;
  syncedNotebook?: (id: string) => Promise<NativeNotebookArchive | null>;
  learningState: LocalCourseLearningState | null;
  scheduleItems: LocalCourseEvent[];
  history: LocalMessage[];
  resetTimes?: Record<string, number>;
  activeProblemId?: string;
  activeMemoryId?: string;
}

// Apply one turn's source restrictions to excerpts, linked memories, progress
// and references returned by other workspace tools.
export function notebookAccess(
  question: string,
  privateIds: string[] = [],
  flags: { skipPersonalNotes?: boolean; skipHandouts?: boolean } = {},
) {
  const skipPersonalNotes = flags.skipPersonalNotes || skipsPersonalNotes(question);
  const skipHandouts = flags.skipHandouts || skipsHandouts(question);
  const allows = (notebook: LocalNotebook) =>
    !(privateIds.includes(notebook.id) ? skipPersonalNotes : skipHandouts);
  return { skipPersonalNotes, skipHandouts, allows };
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
  if (skipsWorkspace(question))
    return { notes: [], memories: [], attempts: [], problems: [], calendar: [] };
  const earlier = history
    .slice(-5, -1)
    .map((message) => message.text.slice(0, 600))
    .join('\n');

  // Previous model answers can mention many unrelated topics. Only carry terms
  // from the previous user question for short follow-ups in this conversation.
  const conversationId = history.at(-1)?.conversationId;
  const previousQuestion = FOLLOW_UP.test(question.trim())
    ? history
        .slice(-5, -1)
        .reverse()
        .find((m) => m.role === 'user' && m.conversationId === conversationId)?.text
    : undefined;
  const primary = searchTerms(question);
  const secondary = searchTerms(earlier);
  // A hidden completed lecture can leave zero readable entries. That is
  // different from a learner who has not set any checkpoint yet.
  const progressUnset = readableNotebooks.length === 0 && !learningState?.completedNotebookCount;
  const completed = new Set(readableNotebooks.map((notebook) => notebook.id));
  const access = notebookAccess(question, input.privateNotebookIds);
  const catalog = workspace.notebooks.filter(
    (n) => n.courseId === workspace.course.id && access.allows(n),
  );
  const readable = catalog.filter((n) => progressUnset || completed.has(n.id));
  const picked = access.skipHandouts
    ? []
    : await relevantHandouts(
        input,
        readable,
        previousQuestion ? question + '\n' + previousQuestion : question,
      );
  const notes: NativeChatContext['notes'] = [];
  let budget = MAX_NOTES_TOTAL_CHARS;
  for (const chunk of picked) {
    if (notes.length >= MAX_NOTES || budget <= 0) break;
    const content = chunk.content.slice(0, Math.min(MAX_NOTE_CHARS, budget));
    budget -= content.length;
    notes.push({
      id: chunk.id,
      notebookId: chunk.notebookId,
      // Only label excerpts after checking the course's private notebook IDs.
      folder: input.privateNotebookIds ? '讲义' : undefined,
      notebook: chunk.notebook,
      title: chunk.title,
      content,
    });
  }

  const readableIds = new Set(readable.map((notebook) => notebook.id));
  // A solution may have been revealed while the chat workspace stayed mounted.
  // Read local help memories again so the very next AI turn sees that snapshot.
  let memoryCandidates: LocalStudyMemory[] = [];
  if (!skipsMemory(question)) {
    try {
      const fresh = await repository.loadCourseWorkspace(workspace.course.id);
      if (fresh?.course.id === workspace.course.id) memoryCandidates = fresh.memories;
    } catch {
      // Keep the last readable workspace available if a refresh cannot be read.
      memoryCandidates = workspace.memories;
    }
  }
  const currentProblem =
    surface === 'phone'
      ? undefined
      : (findFocusedProblem(workspace.problems, question) ??
        workspace.problems.find((p) => p.id === input.activeProblemId));
  const focused =
    currentProblem ??
    (surface === 'phone' ? undefined : findFocusedProblem(workspace.problems, question, earlier));
  const memories = recallMemories(
    memoryCandidates
      .filter((memory) => memory.courseId === workspace.course.id && memory.status === 'active')
      .filter((memory) => !memory.notebookId || readableIds.has(memory.notebookId)),
    notes,
    memoryTerms(previousQuestion ? question + '\n' + previousQuestion : question),
    {
      memoryId: input.activeMemoryId,
      problem: (previousQuestion ? focused : currentProblem) ?? undefined,
      conversationId,
      question,
      followUp: Boolean(previousQuestion),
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

  const currentNotebook = catalog.find(
    (notebook) => notebook.id === learningState?.currentNotebookId,
  );
  const context: NativeChatContext = {
    today,
    progress: {
      completedNotebooks: progressUnset ? 0 : groupNotebookTranslations(readable).length,
      totalNotebooks: groupNotebookTranslations(catalog).length,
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
