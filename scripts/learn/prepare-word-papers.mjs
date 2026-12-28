/** Offline, version-bound merge. This module has no database or publishing client. */
import { createJiti } from 'jiti';
import { isDeepStrictEqual } from 'node:util';
import { readFileSync, realpathSync, writeFileSync, renameSync, chmodSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reviewedWordPaper } from './reviewed-word-paper.mjs';

const { notebookProblemPublicContentSchema, notebookProblemGradingSchema } = createJiti(
  import.meta.url,
)('../../lib/problem-bank/schema.ts');

function index(rows, name) {
  const map = new Map();
  for (const row of rows) {
    if (!row.id || map.has(row.id)) throw new Error('Duplicate or missing ID in ' + name);
    map.set(row.id, row);
  }
  return map;
}

function layout(content) {
  return [
    content.type,
    content.options?.map((o) => o.id),
    content.blanks?.map((b) => b.id),
    content.type === 'fill_blank' ? content.stemTemplate?.match(/\{\{[\w-]+\}\}/g) : undefined,
    content.rows?.map((r) => r.id),
    content.columns?.map((c) => [c.id, c.role]),
    content.parts?.map((p) => [p.label, layout(p.content)]),
  ];
}

function check(record, overrides, allowed) {
  for (const key of Object.keys(overrides ?? {})) {
    if (!allowed.includes(key)) throw new Error('Unexpected override on ' + record.id + ' ' + key);
  }
}

function applyReview(record, edit) {
  if (!edit.evidence?.trim()) throw new Error('Missing review evidence');
  check(record, edit.publicContent, [
    'translations',
    'options',
    'stem',
    'stemTemplate',
    'assets',
    'explanation',
    'parts',
  ]);
  check(record, edit.grading, [
    'referenceAnswer',
    'analysis',
    'presentation',
    'correctOptionIds',
    'blanks',
    'rubricCriteria',
    'rubric',
  ]);
  if (
    record.type === 'code' &&
    (edit.grading || Object.keys(edit.publicContent ?? {}).some((k) => k !== 'translations'))
  )
    throw new Error('Code contract cannot be changed');
  if (edit.grading?.blanks) {
    const criteria = (rows) => rows.map(({ acceptedAnswers: _accepted, ...blank }) => blank);
    if (
      record.type !== 'fill_blank' ||
      !edit.publicContent?.stemTemplate ||
      !edit.grading.analysis?.trim() ||
      !isDeepStrictEqual(criteria(edit.grading.blanks), criteria(record.grading.blanks))
    )
      throw new Error('Incomplete blank key correction');
  }
  if (edit.publicContent?.stemTemplate !== undefined && record.type !== 'fill_blank')
    throw new Error('Unexpected fill template');
  if (edit.publicContent?.parts) {
    const protectedParts = (parts) =>
      parts?.map(({ content, ...part }) => {
        const { translations: _translations, ...immutable } = content;
        return { ...part, content: immutable };
      });
    if (
      !isDeepStrictEqual(
        protectedParts(record.publicContent.parts),
        protectedParts(edit.publicContent.parts),
      )
    )
      throw new Error('Only part translations may change');
  }
  const publicContent = { ...record.publicContent, ...edit.publicContent };
  const grading = { ...record.grading, ...edit.grading };
  if (!isDeepStrictEqual(layout(publicContent), layout(record.publicContent)))
    throw new Error('Cannot modify answer controls');
  if (
    edit.grading?.correctOptionIds &&
    (!edit.publicContent?.stem ||
      !edit.grading?.analysis ||
      !edit.grading.correctOptionIds.length ||
      edit.grading.correctOptionIds.some((id) => !publicContent.options?.some((o) => o.id === id)))
  )
    throw new Error('Incomplete key correction');
  return { ...record, title: edit.title ?? record.title, publicContent, grading };
}

function attachTopic(record, topic, chapterCourses) {
  const chapterId = topic.chapterKey;
  if (
    record.chapterId ||
    !topic.zh?.trim() ||
    !topic.en?.trim() ||
    !(
      chapterId?.startsWith('topic:' + record.courseId + ':') ||
      chapterCourses.get(chapterId) === record.courseId
    )
  )
    throw new Error('Invalid chapter assignment for ' + record.id);
  const translations = { ...record.publicContent.translations };
  for (const [lang, chapterName] of [
    ['zh-CN', topic.zh],
    ['en-US', topic.en],
  ])
    translations[lang] = { ...translations[lang], chapterName };
  return {
    ...record,
    chapterId,
    chapterName: topic.zh,
    publicContent: { ...record.publicContent, translations },
  };
}

export function prepareWordPapers(
  rows,
  { editions = [], originals = [], topics = [], reviews = [] } = {},
) {
  const ids = index(
    rows.map((r) => r.problem),
    'source',
  );
  const chapterCourses = new Map(
    rows.filter((r) => r.problem.chapterId).map(({ problem: p }) => [p.chapterId, p.courseId]),
  );
  const maps = [editions, originals, topics, reviews].map((batch, i) => {
    const map = index(batch, ['editions', 'references', 'topics', 'reviews'][i]);
    for (const e of batch) {
      const p = ids.get(e.id);
      if (
        !p ||
        p.courseId !== e.courseId ||
        !Number.isInteger(e.updatedAt) ||
        p.updatedAt !== e.updatedAt ||
        (e.type && p.type !== e.type)
      )
        throw new Error('Unmatched version ' + e.id);
    }
    return map;
  });
  return rows.map((row) => {
    let p = row.problem;
    if (
      !p.courseId ||
      p.layer !== 'public' ||
      p.status !== 'published' ||
      !row.courseTitle ||
      p.publicContent.type !== p.type ||
      p.grading.type !== p.type
    )
      throw new Error('Invalid source ' + p.id);
    const [edition, solution, topic, review] = maps.map((m) => m.get(p.id));
    if (solution) {
      if (
        p.type !== 'short_answer' ||
        p.grading.referenceAnswer ||
        !solution.referenceAnswer?.trim() ||
        !solution.paper ||
        !solution.page
      )
        throw new Error('Invalid original reference ' + p.id);
      p = { ...p, grading: { ...p.grading, referenceAnswer: solution.referenceAnswer } };
    }
    p = reviewedWordPaper(p, edition);
    if (review) p = applyReview(p, review);
    if (topic) p = attachTopic(p, topic, chapterCourses);
    for (const [data, schema] of [
      [p.publicContent, notebookProblemPublicContentSchema],
      [p.grading, notebookProblemGradingSchema],
    ]) {
      const result = schema.safeParse(data);
      if (!result.success)
        throw new Error(
          p.id +
            ' ' +
            result.error.issues.map((i) => i.path.join('.') + ' ' + i.message).join(', '),
        );
    }
    return { ...row, problem: p };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [snapshot, prior, output] = process.argv.slice(2).map((p) => realpathSync(p));
  const repo = realpathSync(fileURLToPath(new URL('../../', import.meta.url)));
  if (
    !output ||
    output === repo ||
    output.startsWith(repo + sep) ||
    output === prior ||
    output === snapshot
  )
    throw new Error('Select a separate private output directory outside the checkout');
  const read = (dir, name) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'));
  const numbers = read(snapshot, 'numbers');
  const rows = read(snapshot, 'courses')
    .courses.filter((c) => c.organization?.name === 'Speedup')
    .flatMap((c, i) => {
      if (!c.publishedProblemCount) return [];
      const bank = read(snapshot, 'bank' + i);
      if (bank.length !== c.publishedProblemCount || bank.some((p) => p.courseId !== c.id))
        throw new Error('Incomplete course ' + c.name);
      return bank.map((problem, j) => ({
        courseTitle: c.name,
        problem,
        number: numbers[problem.id] || null,
        position: j + 1,
      }));
    });
  const combined = prepareWordPapers(rows, {
    originals: read(prior, 'original-solutions'),
    editions: read(prior, 'english-editions'),
    topics: read(snapshot, 'topics'),
    reviews: [...read(snapshot, 'edge'), ...read(snapshot, 'supplements')],
  });
  const target = join(output, 'prepared-papers.json');
  const temp = target + '.' + process.pid;
  writeFileSync(temp, JSON.stringify(combined), { mode: 0o600, flag: 'wx' });
  chmodSync(temp, 0o600);
  renameSync(temp, target);
  console.log(
    combined.length,
    'papers in',
    new Set(combined.map((r) => r.courseTitle)).size,
    'courses',
  );
}
