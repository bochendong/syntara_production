import type { LanguageModel } from 'ai';
import type { PrismaClient } from '@/lib/server/generated-prisma';
import type { NotebookProblemImportDraft } from '@/lib/problem-bank';
import {
  claimProblemImportBatchCommit,
  createProblemImportBatch,
  hashProblemImportCommitPayload,
  markProblemImportBatchCommitted,
} from '@/lib/server/notebook-problems/import-batch-store';
import {
  createOwnedNotebook,
  refreshCourseSummaryFields,
} from '@/lib/server/repositories/notebook-repository';
import { toPrismaNullableJson } from '@/lib/server/prisma-json';
import { extractProblemDraftsFromText } from '@/features/problems/server/import';
import {
  contentOnlyProblemFingerprint,
  courseProblemDedupeKey,
  fullProblemFingerprint,
} from '@/features/problems/domain/problem-dedupe';
import { createCourseProblemsFromDraftsWithSummary } from '@/features/problems/server/service';
import {
  planSourceMemoryIngestion,
  type SourceMemoryArtifact,
} from '@/features/memory/server/source-ingestion';
import {
  buildSourcePacket,
  classifySourceDocumentType,
  type SourceUsageProfile,
  type SourceUploadKind,
} from '@/features/memory/server/source-packet';
import { refreshKnowledgeCache } from '@/features/memory/server/knowledge-cache';
import {
  buildRulePackContractFromSource,
  replaceCourseRulePack,
} from '@/features/memory/server/course-rule-pack-store';
import { routeLayeredMemoryWriteCandidates } from '@/features/memory/server/write-routing';
import type {
  SourceUploadNotebookCoverResult,
  SourceProblemReuseOnlyPlan,
  SourceUploadIngestionResult,
  ProblemDuplicateMatch,
} from './source-upload/types';
import {
  MAX_SOURCE_TEXT_CHARS,
  compact,
  computeSourceUploadHash,
  normalizeSpaces,
  tokenize,
  cleanTitle,
} from './source-upload/text';
import {
  sourceKindForProblemImport,
  sourceKindForMemory,
  problemSignalCount,
  templateSignalCount,
  looksWorthProblemExtraction,
  classifyAllQuestionUpload,
  extractTopic,
} from './source-upload/classification';
import { generateNotebookCoverForSource } from './source-upload/notebook-cover';
import { synthesizeSourcePacketWithModel } from './source-upload/notebook-synthesis';
import {
  buildAnswerContractMemoryCandidate,
  buildNotebookSummaryCandidate,
  buildDailyPrivateSourceCandidate,
  buildCourseSummaryCandidate,
  buildLayeredMemoryStatuses,
} from './source-upload/memory-candidates';
import { buildStructuredSourceNotes } from './source-upload/structured-notes';
import { buildKnowledgeGraphValue, writeKnowledgeGraphFact } from './source-upload/knowledge-graph';

export type { SourceUploadKind } from '@/features/memory/server/source-packet';
export type {
  SourceUploadNotebookCoverResult,
  SourceProblemReuseOnlyContract,
  SourceProblemReuseOnlyPlan,
  SourceUploadIngestionResult,
  SourceCoverPromptPreview,
} from './source-upload/types';
export { computeSourceUploadHash } from './source-upload/text';
export { prepareCheatSheetPrompt } from './source-upload/notebook-cover';
export {
  type SourceNotebookRouteDecision,
  type SourceCourseNotebookGuide,
  type SourceResearchNotebookGuide,
  type SourceDailyNotebookGuide,
  type SourceNotebookStudyGuide,
  type SourceMarkdownNotebookPreview,
  prepareSourceMarkdownNotebook,
} from './source-upload/notebook-synthesis';

type ExistingProblemFingerprint = {
  id: string;
  title: string;
  dedupeKey: string;
};

type IngestCourseSourceUploadArgs = {
  prisma: PrismaClient;
  userId: string;
  courseId: string;
  sourceTitle: string;
  sourceKind?: SourceUploadKind;
  sourceFileMime?: string | null;
  text: string;
  rawFileHash?: string | null;
  openaiFileId?: string | null;
  parser?: string | null;
  pageCount?: number | null;
  slideCount?: number | null;
  targetNotebookId?: string | null;
  language?: 'zh-CN' | 'en-US';
  usageProfile?: SourceUsageProfile;
  model?: LanguageModel;
  modelProviderId?: string | null;
  generateNotebookCover?: boolean;
  problemReuseOnlyPlan?: SourceProblemReuseOnlyPlan | null;
  coverTitle?: string | null;
  coverCourseLabel?: string | null;
  coverFocus?: string | null;
  requireNotebookCover?: boolean;
};

const MAX_PROBLEM_EXTRACTION_CHARS = 70_000;

const MAX_MARKDOWN_SECTION_CHARS = 220_000;

const MAX_PROBLEM_DEDUPE_INPUT_KEYS = 5_000;

function notebookScore(
  notebook: { name: string; description: string | null; tags: string[] },
  topic: string,
  text: string,
): number {
  const notebookTokens = new Set(
    tokenize([notebook.name, notebook.description || '', notebook.tags.join(' ')].join('\n')),
  );
  const topicTokens = tokenize(`${topic}\n${text.slice(0, 1600)}`);
  let score = 0;
  for (const token of topicTokens) {
    if (notebookTokens.has(token)) score += token.length >= 4 ? 3 : 1;
  }
  if (normalizeSpaces(topic).includes(normalizeSpaces(notebook.name))) score += 8;
  if (normalizeSpaces(notebook.name).includes(normalizeSpaces(topic))) score += 8;
  return score;
}

async function resolveNotebookForSource(args: {
  prisma: PrismaClient;
  userId: string;
  courseId: string;
  topic: string;
  text: string;
  targetNotebookId?: string | null;
}): Promise<{ id: string; name: string; created: boolean }> {
  if (args.targetNotebookId?.trim()) {
    const explicit = await args.prisma.notebook.findFirst({
      where: { id: args.targetNotebookId.trim(), ownerId: args.userId, courseId: args.courseId },
      select: { id: true, name: true },
    });
    if (explicit) return { ...explicit, created: false };
  }

  const notebooks = await args.prisma.notebook.findMany({
    where: { ownerId: args.userId, courseId: args.courseId },
    select: { id: true, name: true, description: true, tags: true },
    orderBy: [{ updatedAt: 'desc' }],
    take: 80,
  });
  const scored = notebooks
    .map((notebook) => ({
      notebook,
      score: notebookScore(notebook, args.topic, args.text),
    }))
    .sort((a, b) => b.score - a.score);
  if (scored[0] && scored[0].score >= 7) {
    return { id: scored[0].notebook.id, name: scored[0].notebook.name, created: false };
  }

  const created = await createOwnedNotebook(args.prisma, args.userId, {
    courseId: args.courseId,
    name: args.topic,
    description: `由上传资料整理生成：${args.topic}`,
    tags: tokenize(args.topic).slice(0, 8),
    notebookKind: 'markdown',
    language: 'zh-CN',
  });
  return { id: created.id, name: created.name, created: true };
}

function buildSearchableMarkdown(args: {
  sourceTitle: string;
  sourceKind: SourceUploadKind;
  topic: string;
  text: string;
  courseCode: string | null;
  artifacts: SourceMemoryArtifact[];
  drafts: NotebookProblemImportDraft[];
  sourceHash: string;
}): string {
  const templateLines = args.artifacts
    .filter((artifact) => artifact.staticInjectionCandidate)
    .map((artifact) => `- ${artifact.title}: ${artifact.reasons.join(' ')}`);
  const problemLines = args.drafts
    .slice(0, 12)
    .map((draft, index) => `- ${index + 1}. ${draft.title}`);
  return compact(
    [
      `# ${args.topic}`,
      '',
      `来源：${args.sourceTitle}`,
      `类型：${args.sourceKind}`,
      args.courseCode ? `课程：${args.courseCode}` : '',
      `sourceHash：${args.sourceHash}`,
      '',
      '## 可查询摘要',
      `这份资料已作为课程知识来源写入。后续回答应优先检索本笔记本纯文本内容，再结合题库与公共记忆。`,
      '',
      templateLines.length ? '## 识别到的课程要求 / 模板信号' : '',
      ...templateLines,
      '',
      problemLines.length ? '## 同时识别到的题目线索' : '',
      ...problemLines,
      '',
      '## 原文整理',
      compact(args.text, MAX_MARKDOWN_SECTION_CHARS - 4000),
    ]
      .filter((line) => line !== '')
      .join('\n'),
    MAX_MARKDOWN_SECTION_CHARS,
  );
}

async function appendMarkdownSections(args: {
  prisma: PrismaClient;
  courseId: string;
  notebookId: string;
  sourceHash: string;
  sections: Array<{
    title: string;
    markdown: string;
    summary: string;
    sourceMeta: unknown;
  }>;
}): Promise<Array<{ id: string; title: string; summary: string | null }>> {
  if (args.sections.length === 0) return [];
  const sections = await args.prisma.$transaction(async (tx) => {
    await tx.$queryRawUnsafe(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))::text AS "locked"',
      `source-markdown-sections:${args.notebookId}`,
    );
    const existingSourceSections = await tx.markdownNotebookSection.findMany({
      where: {
        notebookId: args.notebookId,
        sourceMeta: {
          path: ['sourceHash'],
          equals: args.sourceHash,
        },
      },
      select: { id: true, title: true, summary: true, order: true },
      orderBy: { order: 'asc' },
    });
    if (existingSourceSections.length > 0) {
      return existingSourceSections.map(({ id, title, summary }) => ({ id, title, summary }));
    }
    const maxOrder = await tx.markdownNotebookSection.aggregate({
      where: { notebookId: args.notebookId },
      _max: { order: true },
    });
    const startOrder = (maxOrder._max.order ?? -1) + 1;
    const created = await tx.markdownNotebookSection.createManyAndReturn({
      data: args.sections.map((section, index) => ({
        notebookId: args.notebookId,
        courseId: args.courseId,
        title: cleanTitle(section.title, '上传资料'),
        order: startOrder + index,
        markdown: section.markdown,
        summary: section.summary,
        sourceMeta: toPrismaNullableJson(section.sourceMeta),
      })),
      select: { id: true, title: true, summary: true, order: true },
    });
    const sectionCount = await tx.markdownNotebookSection.count({
      where: { notebookId: args.notebookId },
    });
    await tx.notebook.update({
      where: { id: args.notebookId },
      data: {
        notebookKind: 'markdown',
        sectionCount,
        contentVersion: { increment: 1 },
        updatedAt: new Date(),
      },
    });
    return created
      .sort((left, right) => left.order - right.order)
      .map(({ id, title, summary }) => ({ id, title, summary }));
  });
  await refreshCourseSummaryFields(args.prisma, args.courseId);
  return sections;
}

async function loadExistingProblemFingerprints(args: {
  prisma: PrismaClient;
  courseId: string;
  drafts: NotebookProblemImportDraft[];
}): Promise<ExistingProblemFingerprint[]> {
  const dedupeKeys = Array.from(new Set(args.drafts.map((draft) => courseProblemDedupeKey(draft))));
  if (dedupeKeys.length > MAX_PROBLEM_DEDUPE_INPUT_KEYS) {
    throw new Error(
      `Source upload contains too many distinct problems (${dedupeKeys.length}); maximum is ${MAX_PROBLEM_DEDUPE_INPUT_KEYS}.`,
    );
  }
  if (dedupeKeys.length === 0) return [];
  const rows = await args.prisma.notebookProblem.findMany({
    where: {
      dedupeKey: { in: dedupeKeys },
      OR: [{ courseId: args.courseId }, { courseId: null, notebook: { courseId: args.courseId } }],
    },
    select: {
      id: true,
      title: true,
      dedupeKey: true,
    },
    take: MAX_PROBLEM_DEDUPE_INPUT_KEYS,
  });
  return rows
    .filter((row): row is typeof row & { dedupeKey: string } => Boolean(row.dedupeKey))
    .map(({ id, title, dedupeKey }) => ({ id, title, dedupeKey }));
}

function dedupeDrafts(args: {
  drafts: NotebookProblemImportDraft[];
  existing: ExistingProblemFingerprint[];
  sourceHash: string;
  sourceTitle: string;
}): {
  uniqueDrafts: NotebookProblemImportDraft[];
  duplicates: ProblemDuplicateMatch[];
  reusedProblemIds: string[];
} {
  const existingByDedupeKey = new Map<string, ExistingProblemFingerprint>();
  for (const existing of args.existing) {
    if (!existingByDedupeKey.has(existing.dedupeKey)) {
      existingByDedupeKey.set(existing.dedupeKey, existing);
    }
  }
  const seenFingerprints = new Set<string>();
  const seenContentFingerprints = new Set<string>();
  const uniqueDrafts: NotebookProblemImportDraft[] = [];
  const duplicates: ProblemDuplicateMatch[] = [];
  const reusedProblemIds = new Set<string>();

  for (const draft of args.drafts) {
    const fingerprint = fullProblemFingerprint(draft);
    const contentFingerprint = contentOnlyProblemFingerprint(draft);
    const dedupeKey = courseProblemDedupeKey(draft);
    const sameUploadMatch =
      seenFingerprints.has(fingerprint) ||
      (contentFingerprint !== null && seenContentFingerprints.has(contentFingerprint));
    if (sameUploadMatch) {
      duplicates.push({
        title: draft.title,
        reason: 'same_upload',
        existingProblemId: null,
        matchedBy: seenFingerprints.has(fingerprint) ? 'title_and_content' : 'content_only',
      });
      continue;
    }
    seenFingerprints.add(fingerprint);
    if (contentFingerprint) seenContentFingerprints.add(contentFingerprint);

    const existingMatch = existingByDedupeKey.get(dedupeKey) ?? null;
    if (existingMatch) {
      reusedProblemIds.add(existingMatch.id);
      duplicates.push({
        title: draft.title,
        reason: 'existing_course',
        existingProblemId: existingMatch.id,
        matchedBy: dedupeKey.includes(':content:') ? 'content_only' : 'title_and_content',
      });
      continue;
    }
    uniqueDrafts.push({
      ...draft,
      sourceMeta: {
        ...draft.sourceMeta,
        uploadSourceHash: args.sourceHash,
        uploadSourceTitle: args.sourceTitle,
        dedupeFingerprint: fingerprint,
        courseDedupeKey: dedupeKey,
      },
    });
  }

  return {
    uniqueDrafts,
    duplicates,
    reusedProblemIds: Array.from(reusedProblemIds).sort(),
  };
}

/**
 * Resolves the exact questions detached by a previous preserve-problems source
 * deletion. This is intentionally a read-only, owner-scoped preflight: the
 * maintenance pilot must prove that every expected question already exists
 * before the route reserves a source row or persists any derived artifact.
 */
export async function prepareCourseSourceProblemReuseOnlyPlan(args: {
  prisma: PrismaClient;
  userId: string;
  courseId: string;
  sourceHash: string;
  expectedProblemCount: number;
}): Promise<SourceProblemReuseOnlyPlan> {
  const sourceHash = args.sourceHash.trim();
  if (!sourceHash) throw new Error('Source hash is required for reuse-only ingestion');
  if (!Number.isInteger(args.expectedProblemCount) || args.expectedProblemCount < 1) {
    throw new Error('Expected reusable problem count must be a positive integer');
  }

  const ownedCourse = await args.prisma.course.findFirst({
    where: { id: args.courseId, ownerId: args.userId },
    select: { id: true },
  });
  if (!ownedCourse) throw new Error('Course not found');

  const matchedProblems = await args.prisma.notebookProblem.findMany({
    where: {
      AND: [
        {
          OR: [
            { courseId: args.courseId },
            {
              courseId: null,
              notebook: { courseId: args.courseId, ownerId: args.userId },
            },
          ],
        },
        {
          sourceMeta: {
            path: ['detachedSourceDigest'],
            equals: sourceHash,
          },
        },
      ],
    },
    select: { id: true, title: true },
    orderBy: { id: 'asc' },
  });
  const matchedProblemIds = matchedProblems.map((problem) => problem.id);
  const matchedProblemCount = matchedProblemIds.length;
  const satisfied = matchedProblemCount === args.expectedProblemCount;

  return {
    contract: {
      mode: 'maintenance_pilot_reuse_only',
      provenanceKey: 'detachedSourceDigest',
      sourceHash,
      expectedProblemCount: args.expectedProblemCount,
      matchedProblemCount,
      matchedProblemIds,
      reusedProblemCount: matchedProblemCount,
      duplicateSkipCount: matchedProblemCount,
      insertedProblemCount: 0,
      satisfied,
    },
    matchedProblems,
  };
}

export async function ingestCourseSourceUpload(
  args: IngestCourseSourceUploadArgs,
): Promise<SourceUploadIngestionResult> {
  const course = await args.prisma.course.findFirst({
    where: { id: args.courseId, ownerId: args.userId },
    select: { id: true, name: true, courseCode: true, language: true },
  });
  if (!course) throw new Error('Course not found');

  const rawText = args.text.trim();
  if (!rawText) throw new Error('Uploaded source text is empty');
  const processedText = compact(rawText, MAX_SOURCE_TEXT_CHARS);
  const sourceKind = args.sourceKind || 'plain_text';
  const sourceHash = computeSourceUploadHash({
    sourceTitle: args.sourceTitle,
    sourceKind,
    text: rawText,
    rawFileHash: args.rawFileHash,
  });
  const problemReuseOnlyPlan = args.problemReuseOnlyPlan ?? null;
  if (problemReuseOnlyPlan) {
    const contract = problemReuseOnlyPlan.contract;
    const uniqueMatchedProblemIds = new Set(contract.matchedProblemIds);
    if (
      contract.mode !== 'maintenance_pilot_reuse_only' ||
      contract.provenanceKey !== 'detachedSourceDigest' ||
      contract.sourceHash !== sourceHash ||
      !contract.satisfied ||
      contract.expectedProblemCount !== contract.matchedProblemCount ||
      contract.matchedProblemCount !== contract.matchedProblemIds.length ||
      contract.matchedProblemCount !== uniqueMatchedProblemIds.size ||
      contract.matchedProblemCount !== problemReuseOnlyPlan.matchedProblems.length ||
      contract.reusedProblemCount !== contract.matchedProblemCount ||
      contract.duplicateSkipCount !== contract.matchedProblemCount ||
      contract.insertedProblemCount !== 0
    ) {
      throw new Error(
        'Invalid maintenance pilot reuse-only plan; refusing source ingestion before persistence.',
      );
    }
  }
  const memoryPlan = planSourceMemoryIngestion({
    targetType: 'course',
    targetId: args.courseId,
    courseCode: course.courseCode || undefined,
    sourceTitle: args.sourceTitle,
    sourceKind: sourceKindForMemory(sourceKind),
    sourceHash,
    text: processedText,
    audience: 'creator',
  });

  const problemSignals = problemSignalCount(processedText);
  const preliminaryDocumentType = classifySourceDocumentType({
    sourceTitle: args.sourceTitle,
    sourceKind,
    text: processedText,
    problemSignalCount: problemSignals,
  });
  const shouldExtractProblems =
    sourceKind === 'problem_bank' ||
    (preliminaryDocumentType !== 'paper' &&
      preliminaryDocumentType !== 'template_policy' &&
      looksWorthProblemExtraction(processedText, sourceKind));
  const problemExtraction = problemReuseOnlyPlan
    ? { drafts: [] as NotebookProblemImportDraft[], usage: null }
    : shouldExtractProblems
      ? await extractProblemDraftsFromText({
          text: compact(processedText, MAX_PROBLEM_EXTRACTION_CHARS),
          source: sourceKindForProblemImport(sourceKind),
          language: args.language || 'zh-CN',
          model: args.model,
        })
      : { drafts: [] as NotebookProblemImportDraft[], usage: null };

  const existingFingerprints =
    !problemReuseOnlyPlan && problemExtraction.drafts.length
      ? await loadExistingProblemFingerprints({
          prisma: args.prisma,
          courseId: args.courseId,
          drafts: problemExtraction.drafts,
        })
      : [];
  const deduped = problemReuseOnlyPlan
    ? {
        uniqueDrafts: [] as NotebookProblemImportDraft[],
        duplicates: problemReuseOnlyPlan.matchedProblems.map((problem) => ({
          title: problem.title,
          reason: 'existing_course' as const,
          existingProblemId: problem.id,
          matchedBy: 'detached_source_digest' as const,
        })),
        reusedProblemIds: [...problemReuseOnlyPlan.contract.matchedProblemIds],
      }
    : dedupeDrafts({
        drafts: problemExtraction.drafts,
        existing: existingFingerprints,
        sourceHash,
        sourceTitle: args.sourceTitle,
      });
  const allQuestionUpload =
    sourceKind === 'problem_bank' ||
    classifyAllQuestionUpload({
      text: processedText,
      sourceKind,
      extractedCount: problemExtraction.drafts.length,
    });
  let topic = extractTopic({
    sourceTitle: args.sourceTitle,
    text: processedText,
    artifacts: memoryPlan.artifacts,
    drafts: problemExtraction.drafts,
  });
  const sourcePacketCourseCode =
    preliminaryDocumentType === 'paper' && args.usageProfile !== 'university_course'
      ? null
      : memoryPlan.courseCode;
  let sourcePacket = buildSourcePacket({
    sourceTitle: args.sourceTitle,
    sourceKind,
    sourceFileMime: args.sourceFileMime,
    sourceHash,
    rawFileHash: args.rawFileHash,
    openaiFileId: args.openaiFileId,
    parser: args.parser,
    pageCount: args.pageCount,
    slideCount: args.slideCount,
    courseCode: sourcePacketCourseCode,
    topic,
    text: processedText,
    allQuestionUpload,
    problemExtractionEligible: shouldExtractProblems,
    problemSignalCount: problemSignals,
    usageProfile: args.usageProfile,
    artifacts: memoryPlan.artifacts,
    drafts: problemExtraction.drafts,
  });
  const synthesis = await synthesizeSourcePacketWithModel({
    model: args.model,
    modelProviderId: args.modelProviderId,
    sourcePacket,
    sourceTitle: args.sourceTitle,
    sourceKind,
    sourceFileMime: args.sourceFileMime,
    openaiFileId: args.openaiFileId,
    sourceHash,
    topic,
    text: processedText,
    language: args.language || 'zh-CN',
    usageProfileOverride: args.usageProfile,
  });
  sourcePacket = synthesis.sourcePacket;
  topic = sourcePacket.classification.topic || topic;

  let importBatchId: string | null = null;
  let insertedProblemCount = 0;
  let insertedProblemIds: string[] = [];
  let atomicDuplicateMatches: ProblemDuplicateMatch[] = [];
  if (problemExtraction.drafts.length > 0) {
    const sourceTaggedDrafts = problemExtraction.drafts.map((draft) => ({
      ...draft,
      notebookId: null,
      sourceMeta: {
        ...draft.sourceMeta,
        uploadSourceHash: sourceHash,
        uploadSourceTitle: args.sourceTitle,
      },
    }));
    const importBatch = await createProblemImportBatch({
      prisma: args.prisma,
      userId: args.userId,
      targetType: 'course',
      courseId: args.courseId,
      notebookId: null,
      source: sourceKindForProblemImport(sourceKind),
      sourceText: processedText,
      sourceFileName: args.sourceTitle,
      sourceFileMime: args.sourceFileMime,
      draftSnapshot: sourceTaggedDrafts,
      draftCount: problemExtraction.drafts.length,
      usage: problemExtraction.usage,
      warnings: deduped.duplicates.map((item) => `Skipped duplicate: ${item.title}`),
    });
    importBatchId = importBatch.id;
    const uniqueSourceTaggedDrafts = deduped.uniqueDrafts.map((draft) => ({
      ...draft,
      notebookId: null,
      sourceMeta: {
        ...draft.sourceMeta,
        uploadSourceHash: sourceHash,
        uploadSourceTitle: args.sourceTitle,
      },
    }));
    const claimedBatch = await claimProblemImportBatchCommit({
      prisma: args.prisma,
      userId: args.userId,
      batchId: importBatch.id,
      commitCount: uniqueSourceTaggedDrafts.length,
      payloadHash: hashProblemImportCommitPayload(uniqueSourceTaggedDrafts),
    });
    const importBatchLeaseToken = claimedBatch?.commitLeaseToken?.trim();
    if (!claimedBatch || !importBatchLeaseToken) {
      throw new Error('Source problem import batch could not acquire its commit lease');
    }

    // Run even for an empty unique set. The writer verifies the lease and
    // records the complete write result in the same transaction, which makes
    // a crash between persistence and the final status flip reconcilable.
    const writeResult = await createCourseProblemsFromDraftsWithSummary({
      userId: args.userId,
      courseId: args.courseId,
      drafts: uniqueSourceTaggedDrafts,
      importBatchId,
      importBatchLeaseToken,
      dedupeReadStrategy: 'indexed_input_keys',
      returnProblems: false,
    });
    insertedProblemIds = [...writeResult.writeSummary.insertedProblemIds].sort();
    insertedProblemCount = insertedProblemIds.length;
    const draftById = new Map(uniqueSourceTaggedDrafts.map((draft) => [draft.draftId, draft]));
    atomicDuplicateMatches = writeResult.writeSummary.reusedDrafts.map((match) => ({
      title: draftById.get(match.draftId)?.title || match.draftId,
      reason: 'existing_course' as const,
      existingProblemId: match.existingProblemId,
      matchedBy: match.dedupeKey.includes(':content:')
        ? ('content_only' as const)
        : ('title_and_content' as const),
    }));
    if (insertedProblemCount + atomicDuplicateMatches.length !== uniqueSourceTaggedDrafts.length) {
      throw new Error(
        `Atomic problem dedupe mismatch: expected ${uniqueSourceTaggedDrafts.length}, classified ${insertedProblemCount + atomicDuplicateMatches.length}`,
      );
    }
    const committedBatch = await markProblemImportBatchCommitted({
      prisma: args.prisma,
      userId: args.userId,
      batchId: importBatch.id,
      committedCount: insertedProblemCount,
      leaseToken: importBatchLeaseToken,
    });
    if (!committedBatch) {
      throw new Error('Source problem import batch lost its commit lease before finalization');
    }
  }
  const duplicateMatches = [...deduped.duplicates, ...atomicDuplicateMatches];
  const reusedProblemIds = Array.from(
    new Set([
      ...deduped.reusedProblemIds,
      ...atomicDuplicateMatches
        .map((match) => match.existingProblemId)
        .filter((id): id is string => Boolean(id)),
    ]),
  ).sort();
  const associatedProblemIds = Array.from(
    new Set([...insertedProblemIds, ...reusedProblemIds]),
  ).sort();

  let notebook: SourceUploadIngestionResult['notebook'] = null;
  let notebookCover: SourceUploadNotebookCoverResult | null = null;
  if (!allQuestionUpload) {
    const resolvedNotebook = await resolveNotebookForSource({
      prisma: args.prisma,
      userId: args.userId,
      courseId: args.courseId,
      topic,
      text: processedText,
      targetNotebookId: args.targetNotebookId,
    });
    const packetSections =
      sourcePacket.notebookSections.length > 0
        ? sourcePacket.notebookSections
        : [
            {
              key: 'source-text',
              title: cleanTitle(args.sourceTitle, '上传资料'),
              summary: compact(`上传资料 ${args.sourceTitle}，主题 ${topic}。`, 900),
              markdown: buildSearchableMarkdown({
                sourceTitle: args.sourceTitle,
                sourceKind,
                topic,
                text: processedText,
                courseCode: memoryPlan.courseCode,
                artifacts: memoryPlan.artifacts,
                drafts: problemExtraction.drafts,
                sourceHash,
              }),
              sourceRefs: [],
            },
          ];
    const sections = await appendMarkdownSections({
      prisma: args.prisma,
      courseId: args.courseId,
      notebookId: resolvedNotebook.id,
      sourceHash,
      sections: packetSections.map((section) => ({
        title: section.title,
        markdown: section.markdown,
        summary: section.summary,
        sourceMeta: {
          sourceTitle: args.sourceTitle,
          sourceKind,
          sourceFileMime: args.sourceFileMime,
          sourceHash,
          rawFileHash: args.rawFileHash ?? null,
          openaiFileId: args.openaiFileId ?? null,
          parser: args.parser ?? null,
          pageCount: args.pageCount ?? null,
          slideCount: args.slideCount ?? null,
          sourcePacketVersion: sourcePacket.version,
          documentType: sourcePacket.classification.documentType,
          usageProfile: sourcePacket.classification.usageProfile,
          usageProfileConfidence: sourcePacket.classification.usageProfileConfidence,
          usageProfileReasons: sourcePacket.classification.usageProfileReasons,
          classificationConfidence: sourcePacket.classification.confidence,
          packetSectionKey: section.key,
          sourceRefs: section.sourceRefs,
          problemDraftCount: problemExtraction.drafts.length,
        },
      })),
    });
    notebook = {
      id: resolvedNotebook.id,
      name: resolvedNotebook.name,
      created: resolvedNotebook.created,
      coverImagePath: null,
      coverStatus: 'skipped',
      sectionId: sections[0]?.id ?? null,
      sectionTitle: sections[0]?.title ?? null,
      sections,
    };
  }

  if (notebook && !allQuestionUpload) {
    const templateTitles = sourcePacket.answerContract?.shouldPersist
      ? [sourcePacket.answerContract.title]
      : memoryPlan.artifacts
          .filter((artifact) => artifact.staticInjectionCandidate)
          .map((artifact) => artifact.title)
          .slice(0, 8);
    sourcePacket = {
      ...sourcePacket,
      structuredNotes: buildStructuredSourceNotes({
        sourceTitle: args.sourceTitle,
        topic,
        sourcePacket,
        sections: notebook.sections,
        templateTitles,
      }),
    };
  }

  if (notebook && !allQuestionUpload && args.generateNotebookCover !== false) {
    notebookCover = await generateNotebookCoverForSource({
      prisma: args.prisma,
      userId: args.userId,
      course,
      notebookId: notebook.id,
      sourceTitle: args.sourceTitle,
      sourceHash,
      topic,
      sourcePacket,
      coverTitle: args.coverTitle,
      coverCourseLabel: args.coverCourseLabel,
      coverFocus: args.coverFocus,
    });
    notebook = {
      ...notebook,
      coverImagePath: notebookCover.imagePath,
      coverStatus: notebookCover.status,
    };
  }

  if (
    args.requireNotebookCover &&
    (!notebookCover || notebookCover.status !== 'generated' || !notebookCover.imagePath)
  ) {
    throw new Error(
      `Strict notebook cover requirement failed: ${notebookCover?.reason || 'no generated notebook cover was produced'}`,
    );
  }

  const synthesizedTemplateCandidate = buildAnswerContractMemoryCandidate({
    courseId: args.courseId,
    currentCourseCode: course.courseCode,
    sourceTitle: args.sourceTitle,
    sourceHash,
    sourcePacket,
  });
  const sourceRulePack =
    sourcePacket.answerContract?.shouldPersist && sourcePacket.answerContract.rules.length > 0
      ? buildRulePackContractFromSource({
          sourceHash,
          fallbackCourseCode: course.courseCode || course.name,
          sourceTitle: args.sourceTitle,
          sourceContract: sourcePacket.answerContract,
        })
      : null;
  const templateCandidates = sourcePacket.answerContract
    ? synthesizedTemplateCandidate
      ? [synthesizedTemplateCandidate]
      : []
    : memoryPlan.writeCandidates.filter(
        (candidate) => candidate.contentType === 'course_requirement',
      );
  const courseSummaryCandidate =
    notebook && !allQuestionUpload && sourcePacket.classification.usageProfile !== 'daily_use'
      ? buildCourseSummaryCandidate({
          courseId: args.courseId,
          sourceTitle: args.sourceTitle,
          topic,
          sections: notebook.sections,
          sourceKind,
          sourceHash,
          sourcePacket,
          artifacts: memoryPlan.artifacts,
          notebookId: notebook.id,
        })
      : null;
  const notebookSummaryCandidate =
    notebook && !allQuestionUpload
      ? buildNotebookSummaryCandidate({
          notebookId: notebook.id,
          sourceTitle: args.sourceTitle,
          topic,
          sections: notebook.sections,
          sourceKind,
          sourceHash,
          sourcePacket,
          artifacts: memoryPlan.artifacts,
        })
      : null;
  const dailyPrivateCandidate =
    notebook && !allQuestionUpload && sourcePacket.classification.usageProfile === 'daily_use'
      ? buildDailyPrivateSourceCandidate({
          notebookId: notebook.id,
          sourceTitle: args.sourceTitle,
          topic,
          sections: notebook.sections,
          sourceKind,
          sourceHash,
          sourcePacket,
        })
      : null;
  const graphValue = buildKnowledgeGraphValue({
    courseId: args.courseId,
    courseCode: course.courseCode,
    sourceTitle: args.sourceTitle,
    sourceKind,
    sourceHash,
    sourcePacket,
    topic,
    text: processedText,
    artifacts: memoryPlan.artifacts,
    drafts: problemExtraction.drafts,
    insertedProblemCount,
    duplicateProblemCount: duplicateMatches.length,
    problemIds: associatedProblemIds,
    reusedProblemIds,
    problemReuseOnlyContract: problemReuseOnlyPlan?.contract ?? null,
    allQuestionUpload,
    notebookId: notebook?.id,
    sections: notebook?.sections,
    notebookCover,
  });
  const memoryCandidates = [
    ...templateCandidates,
    ...(courseSummaryCandidate ? [courseSummaryCandidate] : []),
    ...(notebookSummaryCandidate ? [notebookSummaryCandidate] : []),
    ...(dailyPrivateCandidate ? [dailyPrivateCandidate] : []),
  ];
  const [memoryResults, knowledgeGraphFactId] = await Promise.all([
    routeLayeredMemoryWriteCandidates({
      prisma: args.prisma,
      userId: args.userId,
      candidates: memoryCandidates,
    }),
    writeKnowledgeGraphFact({
      prisma: args.prisma,
      userId: args.userId,
      courseId: args.courseId,
      sourceHash,
      value: graphValue,
    }),
    refreshKnowledgeCache({
      prisma: args.prisma,
      ownerId: args.userId,
      target: {
        targetType: 'course',
        targetId: args.courseId,
        courseId: args.courseId,
        notebookId: null,
        targetOwnerId: args.userId,
        accessRole: 'owner',
      },
      query: topic,
      entries: [
        {
          sourceType: notebook?.sectionId ? 'markdown_section' : 'problem_bank',
          sourceId: notebook?.sectionId || `source:${sourceHash}`,
          title: args.sourceTitle,
          previewText: compact(processedText, 1200),
          metadata: {
            sourceHash,
            rawFileHash: args.rawFileHash ?? null,
            openaiFileId: args.openaiFileId ?? null,
            sourceKind,
            documentType: sourcePacket.classification.documentType,
            usageProfile: sourcePacket.classification.usageProfile,
            usageProfileConfidence: sourcePacket.classification.usageProfileConfidence,
            classificationConfidence: sourcePacket.classification.confidence,
            topic,
            notebookId: notebook?.id ?? null,
            coverImagePath: notebookCover?.imagePath ?? null,
            coverStatus: notebookCover?.status ?? null,
            sectionId: notebook?.sectionId ?? null,
            sectionIds: notebook?.sections.map((section) => section.id) ?? [],
            problemIds: associatedProblemIds,
            reusedProblemIds,
            problemReuseOnlyContract: problemReuseOnlyPlan?.contract ?? null,
          },
          score: 24,
        },
      ],
    }),
    ...(sourceRulePack
      ? [
          replaceCourseRulePack({
            prisma: args.prisma,
            courseId: args.courseId,
            ruleSetKey: `source:${sourceHash}`,
            evaluatorKey: sourceRulePack.evaluatorKey,
            artifactKind: sourceRulePack.artifactKind,
            appliesTo: ['generation', 'code_review', 'grading'],
            contract: sourceRulePack.contract,
            sourceRefs: sourceRulePack.contract.evidence,
          }),
        ]
      : []),
  ]);

  const graph = graphValue as { nodes: unknown[]; edges: unknown[] };
  const writtenMemoryCount = memoryResults.filter(
    (result) => result.executed && result.memory,
  ).length;
  const templateCount = memoryResults.filter(
    (result) => result.executed && result.memory?.kind === 'course_template',
  ).length;
  const publicPlatformMemoryCount = memoryResults.filter(
    (result) =>
      result.executed &&
      result.memory?.targetType === 'platform' &&
      result.memory?.scope === 'public',
  ).length;
  const publicCourseMemoryCount = memoryResults.filter(
    (result) =>
      result.executed &&
      result.memory?.targetType === 'course' &&
      result.memory?.scope === 'public',
  ).length;
  const publicNotebookMemoryCount = memoryResults.filter(
    (result) =>
      result.executed &&
      result.memory?.targetType === 'notebook' &&
      result.memory?.scope === 'public',
  ).length;
  const privateMemoryCount = memoryResults.filter(
    (result) => result.executed && result.memory?.scope === 'private',
  ).length;
  const layeredMemoryStatuses = buildLayeredMemoryStatuses({
    usageProfile: sourcePacket.classification.usageProfile,
    notebookSectionCount: notebook?.sections.length ?? 0,
    notebookCover,
    allQuestionUpload,
    publicPlatformMemoryCount,
    publicCourseMemoryCount,
    publicNotebookMemoryCount,
    privateMemoryCount,
    privateUpdatePolicy: sourcePacket.memory?.privateUpdatePolicy,
    knowledgeGraphFactId,
    insertedProblemCount,
    reusedProblemCount: reusedProblemIds.length,
    extractedProblemCount: problemExtraction.drafts.length,
    templateCount,
  });

  return {
    source: {
      title: args.sourceTitle,
      kind: sourceKind,
      hash: sourceHash,
      rawFileHash: args.rawFileHash ?? null,
      openaiFileId: args.openaiFileId ?? null,
      parser: args.parser ?? 'text',
      textChars: rawText.length,
      processedChars: processedText.length,
      truncated: processedText.length < rawText.length,
      courseCode: memoryPlan.courseCode,
      aiSynthesisInput: synthesis.inputMode,
    },
    classification: {
      documentType: sourcePacket.classification.documentType,
      usageProfile: sourcePacket.classification.usageProfile,
      usageProfileConfidence: sourcePacket.classification.usageProfileConfidence,
      usageProfileReasons: sourcePacket.classification.usageProfileReasons,
      allQuestionUpload,
      problemSignalCount: problemSignals,
      templateSignalCount: templateSignalCount(processedText, memoryPlan.artifacts),
      topic,
      confidence: sourcePacket.classification.confidence,
      reasons: sourcePacket.classification.reasons,
    },
    knowledgeGraph: {
      factId: knowledgeGraphFactId,
      nodeCount: graph.nodes.length,
      edgeCount: graph.edges.length,
    },
    problems: {
      extractedCount: problemExtraction.drafts.length,
      insertedCount: insertedProblemCount,
      associatedCount: associatedProblemIds.length,
      duplicateCount: duplicateMatches.length,
      insertedProblemIds,
      reusedProblemIds,
      associatedProblemIds,
      skippedAsDuplicate: duplicateMatches,
      importBatchId,
      reuseOnlyContract: problemReuseOnlyPlan?.contract ?? null,
      usage: problemExtraction.usage,
    },
    memory: {
      writtenCount: writtenMemoryCount,
      templateCount,
      publicPlatformMemoryCount,
      publicCourseMemoryCount,
      publicNotebookMemoryCount,
      privateMemoryCount,
      skippedPublicNotebookMemory: allQuestionUpload,
      layers: layeredMemoryStatuses,
    },
    notebook,
    notebookCover,
    tokenPolicy: memoryPlan.tokenPolicy,
  };
}
