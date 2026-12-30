import type { PrismaClient } from '@/lib/server/generated-prisma';
import type { NotebookProblemImportDraft } from '@/lib/problem-bank';
import type { SourceMemoryArtifact } from '@/features/memory/server/source-ingestion';
import type { SourcePacket, SourceUploadKind } from '@/features/memory/server/source-packet';
import { routeLayeredMemoryWriteCandidates } from '@/features/memory/server/write-routing';
import type { SourceUploadNotebookCoverResult, SourceProblemReuseOnlyContract } from './types';
import { sha256, cleanTitle } from './text';

const KNOWLEDGE_GRAPH_MAX_CONCEPTS = 32;

const KNOWLEDGE_GRAPH_CONCEPT_STOPWORDS = new Set([
  'of',
  'to',
  'in',
  'on',
  'as',
  'by',
  'for',
  'and',
  'the',
  'pdf',
  'article',
  'doi',
  'https',
]);

function conceptCandidates(args: {
  topic: string;
  text: string;
  artifacts: SourceMemoryArtifact[];
  drafts: NotebookProblemImportDraft[];
}): string[] {
  const headings = Array.from(args.text.matchAll(/^\s{0,3}#{1,3}\s+(.+)$/gm)).map((match) =>
    cleanTitle(match[1]),
  );
  const tags = args.drafts.flatMap((draft) => draft.tags);
  const artifactTags = args.artifacts
    .filter((artifact) => artifact.artifactKind !== 'discarded_generic_concept')
    .flatMap((artifact) => artifact.tags);
  const codeSignals = Array.from(args.text.matchAll(/\b(?:class|def)\s+([A-Za-z_]\w*)/g)).map(
    (match) => match[1],
  );
  return Array.from(
    new Set(
      [args.topic, ...headings, ...tags, ...artifactTags, ...codeSignals]
        .map((item) => cleanTitle(item))
        .filter((item) => item.length >= 2),
    ),
  ).slice(0, KNOWLEDGE_GRAPH_MAX_CONCEPTS);
}

function normalizeKnowledgeConcepts(concepts: string[]): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const concept of concepts) {
    const item = cleanTitle(concept);
    const key = item.toLowerCase();
    if (item.length < 2 || KNOWLEDGE_GRAPH_CONCEPT_STOPWORDS.has(key) || seen.has(key)) {
      continue;
    }
    seen.add(key);
    normalized.push(item);
  }
  return normalized.slice(0, KNOWLEDGE_GRAPH_MAX_CONCEPTS);
}

export function buildKnowledgeGraphValue(args: {
  courseId: string;
  courseCode: string | null;
  sourceTitle: string;
  sourceKind: SourceUploadKind;
  sourceHash: string;
  sourcePacket: SourcePacket;
  topic: string;
  text: string;
  artifacts: SourceMemoryArtifact[];
  drafts: NotebookProblemImportDraft[];
  insertedProblemCount: number;
  duplicateProblemCount: number;
  problemIds: string[];
  reusedProblemIds: string[];
  problemReuseOnlyContract?: SourceProblemReuseOnlyContract | null;
  allQuestionUpload: boolean;
  notebookId?: string | null;
  sections?: Array<{ id: string; title: string; summary: string | null }>;
  notebookCover?: SourceUploadNotebookCoverResult | null;
}) {
  const concepts = normalizeKnowledgeConcepts([
    ...conceptCandidates(args),
    ...args.sourcePacket.graph.concepts,
  ]);
  const methods = args.sourcePacket.graph.methods.slice(0, 18);
  const sourceNodeId = `source:${args.sourceHash.slice(0, 16)}`;
  const topicNodeId = `topic:${sha256(args.topic).slice(0, 16)}`;
  const notebookNodeId = args.notebookId ? `notebook:${args.notebookId}` : null;
  const nodes = [
    {
      id: sourceNodeId,
      label: args.sourceTitle,
      type: 'source',
      documentType: args.sourcePacket.classification.documentType,
      usageProfile: args.sourcePacket.classification.usageProfile,
      weight: 1,
    },
    { id: topicNodeId, label: args.topic, type: 'topic', weight: 1 },
    ...(notebookNodeId
      ? [{ id: notebookNodeId, label: 'Notebook', type: 'notebook', weight: 1 }]
      : []),
    ...(args.sections || []).map((section) => ({
      id: `section:${section.id}`,
      label: section.title,
      type: 'notebook_section',
      weight: 1,
    })),
    ...concepts.map((concept) => ({
      id: `concept:${sha256(concept).slice(0, 16)}`,
      label: concept,
      type: 'concept',
      weight: 1,
    })),
    ...methods.map((method) => ({
      id: `method:${sha256(method).slice(0, 16)}`,
      label: method,
      type: 'method',
      weight: 1,
    })),
    ...args.artifacts
      .filter((artifact) => artifact.staticInjectionCandidate)
      .map((artifact) => ({
        id: `template:${artifact.id}`,
        label: artifact.title,
        type: 'template',
        weight: 1,
      })),
  ];
  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges = [
    { from: sourceNodeId, to: topicNodeId, kind: 'covers', weight: 1 },
    ...(notebookNodeId
      ? [{ from: sourceNodeId, to: notebookNodeId, kind: 'organized_as', weight: 1 }]
      : []),
    ...(args.sections || []).map((section) => ({
      from: notebookNodeId || sourceNodeId,
      to: `section:${section.id}`,
      kind: notebookNodeId ? 'contains_section' : 'derived_section',
      weight: 1,
    })),
    ...concepts.map((concept) => ({
      from: topicNodeId,
      to: `concept:${sha256(concept).slice(0, 16)}`,
      kind: 'includes',
      weight: 1,
    })),
    ...methods.map((method) => ({
      from: sourceNodeId,
      to: `method:${sha256(method).slice(0, 16)}`,
      kind: 'uses_method',
      weight: 1,
    })),
    ...args.artifacts
      .filter((artifact) => artifact.staticInjectionCandidate)
      .map((artifact) => ({
        from: sourceNodeId,
        to: `template:${artifact.id}`,
        kind: 'defines_template',
        weight: 1,
      })),
  ].filter((edge) => nodeIds.has(edge.from) && nodeIds.has(edge.to));

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    courseId: args.courseId,
    courseCode: args.courseCode,
    source: {
      title: args.sourceTitle,
      kind: args.sourceKind,
      hash: args.sourceHash,
      rawFileHash: args.sourcePacket.source.rawFileHash,
      openaiFileId: args.sourcePacket.source.openaiFileId,
      parser: args.sourcePacket.source.parser,
    },
    topic: args.topic,
    documentType: args.sourcePacket.classification.documentType,
    usageProfile: args.sourcePacket.classification.usageProfile,
    usageProfileConfidence: args.sourcePacket.classification.usageProfileConfidence,
    usageProfileReasons: args.sourcePacket.classification.usageProfileReasons,
    classificationConfidence: args.sourcePacket.classification.confidence,
    classificationReasons: args.sourcePacket.classification.reasons,
    structuredNotes: args.sourcePacket.structuredNotes ?? null,
    cover: args.notebookCover
      ? {
          status: args.notebookCover.status,
          imagePath: args.notebookCover.imagePath,
          providerId: args.notebookCover.providerId,
          model: args.notebookCover.model,
          reason: args.notebookCover.reason,
        }
      : null,
    allQuestionUpload: args.allQuestionUpload,
    notebookId: args.notebookId ?? null,
    sectionIds: (args.sections || []).map((section) => section.id),
    problemIds: args.problemIds,
    reusedProblemIds: args.reusedProblemIds,
    problemReuseOnlyContract: args.problemReuseOnlyContract ?? null,
    stats: {
      extractedProblemCount: args.drafts.length,
      insertedProblemCount: args.insertedProblemCount,
      associatedProblemCount: args.problemIds.length,
      reusedProblemCount: args.reusedProblemIds.length,
      duplicateProblemCount: args.duplicateProblemCount,
      templateArtifactCount: args.artifacts.filter((artifact) => artifact.staticInjectionCandidate)
        .length,
    },
    nodes,
    edges,
  };
}

export async function writeKnowledgeGraphFact(args: {
  prisma: PrismaClient;
  userId: string;
  courseId: string;
  sourceHash: string;
  value: unknown;
}): Promise<string | null> {
  const [result] = await routeLayeredMemoryWriteCandidates({
    prisma: args.prisma,
    userId: args.userId,
    candidates: [
      {
        trigger: 'source_import',
        contentType: 'current_fact',
        scopeType: 'course',
        scopeId: args.courseId,
        source: 'source-upload-ingestion',
        fact: {
          namespace: 'knowledge_graph',
          key: `source:${args.sourceHash}`,
          valueJson: args.value,
          confidence: 0.86,
        },
      },
    ],
  });
  return result?.fact?.id ?? null;
}
