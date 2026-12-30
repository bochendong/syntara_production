import type { NotebookProblemImportDraft } from '@/lib/problem-bank';
import type {
  SourceIngestionInput,
  SourceMemoryArtifact,
} from '@/features/memory/server/source-ingestion';
import type { SourceUsageProfile, SourceUploadKind } from '@/features/memory/server/source-packet';
import { cleanTitle, inferDocumentTitle } from './text';

type ProblemEvidenceProfile = {
  blockCount: number;
  problemLikeBlockCount: number;
  problemDensity: number;
  explicitProblemHeadingCount: number;
  numberedProblemLineCount: number;
  assessmentSignalCount: number;
};

export function sourceKindForProblemImport(kind: SourceUploadKind): 'pdf' | 'manual' {
  return kind === 'pdf' ? 'pdf' : 'manual';
}

export function sourceKindForMemory(
  kind: SourceUploadKind,
): NonNullable<SourceIngestionInput['sourceKind']> {
  return kind;
}

export function problemSignalCount(text: string): number {
  const profile = problemEvidenceProfile(text);
  return (
    profile.explicitProblemHeadingCount +
    profile.numberedProblemLineCount +
    profile.problemLikeBlockCount +
    profile.assessmentSignalCount
  );
}

function looksLikeBibliographyLine(line: string): boolean {
  return (
    /^\s*\d{1,3}\.\s+[A-Z][A-Za-z'’.-]+,\s+[A-Z]/.test(line) ||
    /\b(?:et al\.|doi|https?:\/\/|journal|conference|preprint|nature|science|proc\.)\b/i.test(line)
  );
}

function looksLikeNumberedProblemLine(line: string): boolean {
  const trimmed = line.trim();
  if (looksLikeBibliographyLine(trimmed)) return false;
  if (/^\d{1,3}[).]\s+(?:[A-Z][A-Za-z'’.-]+,\s+[A-Z]|https?:\/\/)/.test(trimmed)) return false;
  return /^\d{1,3}[).]\s+\S/.test(trimmed) || /^[（(]?\d{1,3}[）)]\s+\S/.test(trimmed);
}

function hasPromptVerbSignal(text: string): boolean {
  return /\b(?:prove|calculate|solve|show that|write a function|what is)\b/i.test(text);
}

function hasCodeTaskSignal(text: string): boolean {
  return /\b(?:implement|write)\s+(?:a|the|this)?\s*(?:function|method|class|program|procedure|algorithm)\b/i.test(
    text,
  );
}

function problemEvidenceProfile(text: string): ProblemEvidenceProfile {
  const lines = text.split('\n');
  const explicitProblemHeadingCount = Array.from(
    text.matchAll(/^\s*(?:problem|question|exercise|q)\s*\d+[\).:\s]/gim),
  ).length;
  const numberedProblemLineCount = lines.filter(looksLikeNumberedProblemLine).length;
  const assessmentSignalCount = Array.from(
    text.matchAll(
      /答案|answer key|points?|marks?|rubric|multiple choice|选择题|简答题|证明题|计算题|编程题|题目|练习|public tests|secret tests/gi,
    ),
  ).length;
  const blocks = text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter((block) => block.length >= 12);
  const problemLikeBlockCount = blocks.filter((block) => {
    const firstLine = block.split('\n').find((line) => line.trim()) || block;
    if (/^\s*(?:problem|question|exercise|q)\s*\d+[\).:\s]/i.test(firstLine)) return true;
    if (looksLikeNumberedProblemLine(firstLine)) return true;
    if (/^(?:选择题|简答题|证明题|计算题|编程题|题目|练习)/.test(block)) return true;
    return hasPromptVerbSignal(block) || hasCodeTaskSignal(block);
  }).length;
  const blockCount = Math.max(blocks.length, 1);
  return {
    blockCount,
    problemLikeBlockCount,
    problemDensity: problemLikeBlockCount / blockCount,
    explicitProblemHeadingCount,
    numberedProblemLineCount,
    assessmentSignalCount,
  };
}

export function templateSignalCount(text: string, artifacts: SourceMemoryArtifact[]): number {
  const textSignals = [
    /@template-origin|@signature|@htdf|@htdd|check-expect/gi,
    /\bdocstring\b|\bdoctest\b|starter code/gi,
    /representation invariants?|\bRI\b|instance attributes/gi,
  ].reduce((count, pattern) => count + Array.from(text.matchAll(pattern)).length, 0);
  return textSignals + artifacts.filter((artifact) => artifact.staticInjectionCandidate).length;
}

export function looksWorthProblemExtraction(text: string, sourceKind: SourceUploadKind): boolean {
  if (sourceKind === 'problem_bank') return true;
  const profile = problemEvidenceProfile(text);
  if (profile.explicitProblemHeadingCount >= 2) return true;
  if (profile.numberedProblemLineCount >= 3 && profile.problemDensity >= 0.12) return true;
  if (profile.problemLikeBlockCount >= 3 && profile.problemDensity >= 0.12) return true;
  return profile.assessmentSignalCount >= 2 && profile.problemLikeBlockCount >= 2;
}

export function classifyAllQuestionUpload(args: {
  text: string;
  sourceKind: SourceUploadKind;
  extractedCount: number;
}): boolean {
  if (args.extractedCount === 0) return false;
  if (args.sourceKind === 'problem_bank') return true;

  const profile = problemEvidenceProfile(args.text);
  return (
    args.extractedCount >= 3 &&
    (profile.problemDensity >= 0.45 ||
      (profile.assessmentSignalCount >= 2 &&
        profile.problemLikeBlockCount >= Math.max(3, Math.floor(profile.blockCount * 0.4))))
  );
}

export function extractTopic(args: {
  sourceTitle: string;
  text: string;
  artifacts: SourceMemoryArtifact[];
  drafts: NotebookProblemImportDraft[];
}): string {
  const heading =
    args.text.match(/^\s{0,3}#{1,3}\s+(.+)$/m)?.[1] ||
    args.text.match(/^\s*(?:Topic|Unit|Chapter|Lecture|Module)\s*[:\-]\s*(.+)$/im)?.[1] ||
    args.text.match(/^\s*(?:主题|章节|单元|讲义)\s*[:：]\s*(.+)$/m)?.[1];
  const artifactTitle = args.artifacts.find(
    (artifact) =>
      artifact.artifactKind !== 'knowledge_source' &&
      artifact.artifactKind !== 'discarded_generic_concept',
  )?.title;
  const draftTag = args.drafts.flatMap((draft) => draft.tags)[0];
  return cleanTitle(
    heading || inferDocumentTitle(args.text) || args.sourceTitle || artifactTitle || draftTag,
  );
}

export function usageProfileLabel(profile: SourceUsageProfile): string {
  if (profile === 'research') return '科研资料链路';
  if (profile === 'university_course') return '大学课程链路';
  return '日常使用链路';
}
