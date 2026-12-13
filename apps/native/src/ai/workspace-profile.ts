import type { LocalProblemProgress } from '../domain/models';
import { normalizeConcept, topicTag } from '../lib/memory-links';
import type { ReadContext } from './workspace';
import type { Entry } from './workspace-directory';
import { workspaceIndex, type DocumentIndex, type SearchBody } from './workspace-index';

// Extractive profiles stay on device until the assistant asks for an overview.
// Only cache text features. Progress, links and permissions can change independently.
const features = new WeakMap<DocumentIndex, ReturnType<typeof extract>>();
const unique = (items: string[], limit: number) =>
  [...new Set(items.map((t) => t.trim().slice(0, 48)).filter(Boolean))].slice(0, limit);
const chapterPattern =
  /(?:第\s*[\d一二三四五六七八九十百]+\s*[章讲节周]|(?:chapter|lecture|week|unit)\s*\d+)[^\n]{0,40}/i;
const prereq =
  /^(?:先修(?:要求|知识|课程)?|预备知识|前置知识|prerequisites?|assumed knowledge)\s*[:：]\s*(.+)/i;
const topicLine = /^(?:知识点|关键词|核心概念|topics?|keywords?|concepts?)\s*[:：]\s*(.+)/i;
const split = (line: string) => line.split(/[、，,；;|]/);
function extract(index: DocumentIndex) {
  const headings: string[] = [],
    explicit: string[] = [],
    prerequisites: string[] = [],
    sentences: string[] = [];
  const counts = new Map<string, number>();
  const segmenter =
    typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;
  let lastPage: number | undefined,
    chapter: string | undefined,
    size = 0;
  for (const passage of index.passages) {
    if (size >= 24000) break;
    const text = passage.text.slice(passage.offset && lastPage === passage.page ? 160 : 0);
    size += text.length;
    lastPage = passage.page;
    for (const raw of text.split('\n')) {
      const line = raw
        .replace(/^[\s#>*-]+/, '')
        .replace(/[*\x60]/g, '')
        .trim();
      if (!line || /^(?:第\s*\d+\s*页|(?:page|slide)\s+\d+)$/i.test(line)) continue;
      chapter ??= line.match(chapterPattern)?.[0];
      if (
        /^(?:第\s*[\d一二三四五六七八九十百]+\s*[章讲节周]|(?:chapter|lecture|week|unit)\s*\d+)$/i.test(
          line,
        )
      )
        continue;
      const required = line.match(prereq)?.[1];
      if (required) {
        prerequisites.push(...split(required));
        continue;
      }
      const terms = line.match(topicLine)?.[1];
      if (terms) {
        explicit.push(...split(terms));
        continue;
      }
      if (/^\s*#{1,6}\s/.test(raw) && line.length <= 48) {
        headings.push(line);
        continue;
      }
      for (const sentence of line.split(/(?<=[。！？]|[.!?]\s)/u)) {
        if (sentence.length >= 5) sentences.push(sentence.trim().slice(0, 160));
      }
      if (segmenter)
        for (const { segment, isWordLike } of segmenter.segment(line)) {
          const term = normalizeConcept(segment);
          if (
            !isWordLike ||
            term.length < 2 ||
            term.length > 24 ||
            /^(?:\d+|page|slide|chapter|lecture|the|and|that|with|this|from|for|可以|一个|我们|进行|需要|如果|通过|这个|然后|其中|使用|什么|以及)$/.test(
              term,
            )
          )
            continue;
          counts.set(term, (counts.get(term) ?? 0) + 1);
        }
    }
  }
  const repeated = [...counts]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([term]) => term);
  const concepts = unique([...explicit, ...headings, ...repeated], 5);
  const score = (s: string) =>
    concepts.filter((term) => normalizeConcept(s).includes(normalizeConcept(term))).length;
  const best = sentences.slice(1).sort((a, b) => score(b) - score(a))[0];
  const summary = [...new Set([sentences[0], best].filter(Boolean))].join(' ').slice(0, 160);
  return {
    chapter,
    concepts,
    summary,
    prerequisites: unique(prerequisites, 4),
    partial: index.partial || size >= 24000,
  };
}

export async function fileProfiles(
  ctx: ReadContext,
  entries: Entry[],
  catalog: Entry[],
  load: (entry: Entry) => Promise<SearchBody>,
) {
  const deadline = Date.now() + 5000;
  const profiles = new Map<Entry, unknown>();
  const progress = new Map<string, LocalProblemProgress>();
  if (!ctx.phone && entries.some((item) => item.kind !== 'directory')) {
    const rows = await ctx.repository.listProblemProgress(ctx.workspace.course.id).catch(() => []);
    for (const row of rows) {
      if (
        row.attemptedCount &&
        (!ctx.resetTimes[row.problemId] || (row.lastAttemptAt ?? 0) > ctx.resetTimes[row.problemId])
      )
        progress.set(row.problemId, row);
    }
  }
  const problems = ctx.phone ? [] : ctx.workspace.problems;
  const tags = unique(
    [
      ...ctx.workspace.notebooks.flatMap((n) => n.tags ?? []),
      ...problems.flatMap((p) => p.tags ?? []),
    ].filter(topicTag),
    300,
  );
  for (const entry of entries) {
    if (entry.kind === 'directory') {
      profiles.set(entry, undefined);
      continue;
    }
    let body: ReturnType<typeof extract> | undefined;
    const visual = entry.row.kind === 'image' || entry.row.kind === 'ink';
    if (!visual) {
      try {
        const index = await workspaceIndex(ctx.repository).document(
          ctx.scope,
          entry,
          load,
          deadline,
        );
        body = features.get(index) ?? extract(index);
        features.set(index, body);
      } catch {
        /* Keep the catalog entry even if this file is offline. */
      }
    }
    const note = entry.kind === 'notebook' ? entry.row : undefined;
    const summary = body?.summary || note?.description?.slice(0, 160);
    const label = normalizeConcept([entry.row.name, summary, ...(body?.concepts ?? [])].join(' '));
    const concepts = unique(
      [
        ...(note?.tags ?? []).filter(topicTag),
        ...tags.filter((t) => t.length >= 2 && label.includes(normalizeConcept(t))),
        ...(body?.concepts ?? []),
      ],
      5,
    );
    const matches = (s: string) =>
      concepts.some((t) => t.length >= 2 && normalizeConcept(s).includes(normalizeConcept(t)));
    const relatedFiles = catalog
      .filter(
        (other) =>
          other.kind !== 'directory' &&
          !(other.kind === entry.kind && other.row.id === entry.row.id) &&
          matches(
            [other.row.name, ...(other.kind === 'notebook' ? (other.row.tags ?? []) : [])].join(
              ' ',
            ),
          ),
      )
      .slice(0, 3)
      .map((e) => e.path.slice(0, 100));
    const exercises = problems.filter(
      (p) => (note && p.notebookId === note.id) || matches([p.title, ...p.tags].join(' ')),
    );
    const latest = exercises.map((p) => progress.get(p.id)?.status);
    const correct = latest.filter((s) => s === 'passed').length;
    const review = latest.filter((s) => s === 'failed' || s === 'partial').length;
    profiles.set(entry, {
      chapter: entry.path.match(chapterPattern)?.[0] ?? body?.chapter,
      summary: summary || (visual ? '需按页看图' : '暂无可提取的文字摘要'),
      partial: body?.partial || undefined,
      concepts,
      prerequisites: body?.prerequisites?.length ? body.prerequisites : undefined,
      relatedFiles: relatedFiles.length ? relatedFiles : undefined,
      exercises: exercises.length
        ? exercises.slice(0, 4).map((p) => p.title.slice(0, 60))
        : undefined,
      practice: ctx.phone
        ? undefined
        : correct + review
          ? '关联题最近一次本机判题：' + correct + ' 道正确，' + review + ' 道需复习'
          : '暂无关联判题依据',
    });
  }
  return profiles;
}
