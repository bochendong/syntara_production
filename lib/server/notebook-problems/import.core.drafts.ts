import { problemContentReadinessErrors } from '@/lib/problem-bank/content-readiness';
import { readAnswerSize } from '@/lib/word-answer-size';
import { missingExamExplanation, withExamAnswerSizes } from '@/lib/problem-bank/exam-answer-size';
import { tableRowCode } from '@/lib/problem-bank/table-problem';
import { assembleCodeFromSlots } from '@/lib/problem-bank/code-slots';
import { cs103TestsFromReference, isCs103Problem } from '@/lib/problem-bank/cs103-tests';
import type { NotebookCodeSlot } from '@/lib/problem-bank/schema';
import { randomUUID } from 'node:crypto';
import { jsonrepair } from 'jsonrepair';
import { ZodError } from 'zod';
import {
  problemStatementText,
  notebookProblemImportDraftSchema,
  type NotebookProblemImportDraft,
  type NotebookProblemSource,
} from '@/lib/problem-bank';
import { contextBlocksFromStem } from './import.structure-utils';
import type { ProblemSourcePackage, ProblemStructurePlan } from './import.core.types';
import { problemStructurePlanSchema } from './import.core.types';
import {
  normalizeMathMarkdown,
  normalizeWhitespace,
  stripCodeFences,
  stripTopLevelQuestionLabel,
  TOP_LEVEL_QUESTION_START_RE,
} from './import.core.text';
import {
  heuristicExtractProblemDrafts,
  inferDifficulty,
  normalizeRubricValue,
  normalizeTitle,
} from './import.core.heuristic';

export function hasMarkdownTable(text: string): boolean {
  return /(?:^|\n)\s*\|.+\|\s*\n\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?/m.test(text);
}

export function hasStructuredContextBlock(text: string): boolean {
  return hasMarkdownTable(text) || /\n\s*(?:[-*]|\d+[\.)])\s+\S/.test(text);
}

function fencedCodeLanguage(text: string): string | null {
  return text.match(/(?:^|\n)```([A-Za-z0-9_+-]*)\s*\n/)?.[1]?.toLowerCase() || null;
}

function markdownFenceValidationErrors(text: string): string[] {
  const fenceLines = text.match(/^(?:```|~~~)/gm) ?? [];
  const errors: string[] = [];
  if (fenceLines.length % 2 !== 0) errors.push('题面包含未闭合的 Markdown 代码块');
  if (/```(?:python|py)\s*\n[\s\S]*?\$[A-Za-z_]\w*[\s\S]*?```/i.test(text)) {
    errors.push('Python 代码块疑似被数学定界符污染');
  }
  return errors;
}

function deliveryContractValidationErrors(draft: NotebookProblemImportDraft): string[] {
  const content = draft.publicContent;
  const grading = draft.grading;
  const stem = 'stem' in content ? content.stem : content.stemTemplate;
  const errors = markdownFenceValidationErrors(stem);
  if (content.type === 'multipart' && grading.type === 'multipart') {
    if (content.responseKind && content.responseKind !== 'multipart') {
      errors.push('题型 multipart 的 responseKind 必须是 multipart');
    }
    for (const part of content.parts) {
      const partGrading = grading.parts.find((item) => item.label === part.label)?.grading;
      if (!partGrading || partGrading.type !== part.content.type) {
        errors.push(`小问 (${part.label}) 缺少与题型一致的评分数据`);
        continue;
      }
      const rubricTotal =
        partGrading.type === 'short_answer' || partGrading.type === 'proof'
          ? partGrading.rubricCriteria?.reduce((sum, criterion) => sum + criterion.points, 0)
          : undefined;
      for (const error of deliveryContractValidationErrors({
        ...draft,
        // Structured imports use a 100-point rubric per part; retain legacy weighted rubrics.
        points: rubricTotal === 100 ? 100 : part.points,
        type: part.content.type,
        publicContent: part.content,
        grading: partGrading,
      })) {
        errors.push(`小问 (${part.label})：${error}`);
      }
    }
    return errors;
  }
  const usesDeliveryContract = content.contractVersion === 'syntara.problem.v1';

  if (usesDeliveryContract && content.statementFormat !== 'syntara-markdown-v1') {
    errors.push('题目交付协议要求使用 syntara-markdown-v1 题面');
  }

  if (usesDeliveryContract) {
    const expectedResponseKind = {
      short_answer: 'short_text',
      choice: 'choice',
      proof: 'long_text',
      calculation: 'math_expression',
      fill_blank: 'fill_blank',
      code: 'code_submission',
      multipart: 'multipart',
      table: 'table_cells',
    }[content.type];
    const expectedGraderKind = {
      short_answer: 'rubric',
      choice: 'exact_choice',
      proof: 'rubric',
      calculation: 'numeric_or_exact',
      fill_blank: 'blank_match',
      code: 'code_runner',
      multipart: 'per_part',
      table: 'table_match',
    }[grading.type];
    if (content.responseKind !== expectedResponseKind) {
      errors.push(`题型 ${content.type} 的 responseKind 必须是 ${expectedResponseKind}`);
    }
    if (grading.graderKind !== expectedGraderKind) {
      errors.push(`题型 ${grading.type} 的 graderKind 必须是 ${expectedGraderKind}`);
    }
  }

  // The table renders its own read-only code cells. Requiring a second copy
  // in the stem makes long, continued traces unusable on the answer sheet.
  const hasTraceCode =
    content.type === 'table' &&
    (content.setupCode?.trim() || content.rows.every((row) => tableRowCode(content, row.id)));
  if (content.taskKind === 'code_reading' && !hasTraceCode && !fencedCodeLanguage(stem)) {
    errors.push('代码阅读题必须使用带语言标记的 fenced code block');
  }
  if (content.type !== 'code' && content.taskKind === 'implementation') {
    errors.push('函数实现任务必须使用 code_submission 作答控件');
  }
  if (content.type === 'calculation' && content.showWork) {
    errors.push(
      '需要按过程给分的计算任务必须使用 short_answer + taskKind=calculation + rubricCriteria',
    );
  }

  if (content.type === 'choice' && grading.type === 'choice') {
    const optionIds = new Set(content.options.map((option) => option.id));
    if (optionIds.size !== content.options.length) errors.push('选择题选项编号不能重复');
    if (new Set(grading.correctOptionIds).size !== grading.correctOptionIds.length) {
      errors.push('选择题正确答案编号不能重复');
    }
    if (content.options.some((option) => option.label.trim() === option.id.trim())) {
      errors.push('选择题选项必须包含完整内容，不能只写选项编号');
    }
    if (grading.correctOptionIds.some((id) => !optionIds.has(id))) {
      errors.push('选择题正确答案引用了不存在的选项');
    }
    if (grading.correctOptionIds.length === 0) {
      errors.push('选择题缺少可评分的正确答案');
    }
    if (content.selectionMode === 'single' && grading.correctOptionIds.length !== 1) {
      errors.push('单选题必须且只能有一个正确选项');
    }
  }

  if (content.type === 'fill_blank' && grading.type === 'fill_blank') {
    const publicIds = content.blanks.map((blank) => blank.id);
    const gradingIds = grading.blanks.map((blank) => blank.id);
    const markerIds = [...content.stemTemplate.matchAll(/\{\{([A-Za-z0-9_-]+)\}\}/g)].map(
      (match) => match[1],
    );
    if (
      new Set(publicIds).size !== publicIds.length ||
      new Set(gradingIds).size !== gradingIds.length ||
      new Set(markerIds).size !== markerIds.length
    ) {
      errors.push('填空题的 blank id 和题面标记必须唯一');
    }
    if (
      publicIds.length !== gradingIds.length ||
      publicIds.length !== markerIds.length ||
      publicIds.some((id) => !gradingIds.includes(id) || !markerIds.includes(id))
    ) {
      errors.push('填空题题面、作答框和评分规则的 blank id 必须一一对应');
    }
  }

  if (grading.type === 'short_answer' || grading.type === 'proof') {
    if (usesDeliveryContract && !grading.rubricCriteria?.length) {
      errors.push('开放题必须提供结构化 rubricCriteria，不能只给一段笼统评分说明');
      return errors;
    }
    if (!grading.rubricCriteria?.length) return errors;
    const criterionIds = grading.rubricCriteria.map((criterion) => criterion.id);
    const rubricPoints = grading.rubricCriteria.reduce(
      (total, criterion) => total + criterion.points,
      0,
    );
    if (new Set(criterionIds).size !== criterionIds.length) {
      errors.push('评分量表 criterion id 必须唯一');
    }
    if (Math.abs(rubricPoints - draft.points) > 0.0001) {
      errors.push(`评分量表总分 ${rubricPoints} 必须等于题目分值 ${draft.points}`);
    }
  }

  return errors;
}

export function selfContainmentValidationErrors(draft: NotebookProblemImportDraft): string[] {
  const content = draft.publicContent;
  const stem = 'stem' in content ? content.stem : content.stemTemplate;
  const errors: string[] = [];

  const hasQuestionFigure = content.assets?.images.some(
    ({ role, src }) =>
      (role === 'question' || role === 'context') &&
      /^(?:data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/]{16}|https?:\/\/[^/\s]+\/\S|\/(?!\/)\S)/i.test(
        src.trim(),
      ),
  );
  if (
    /\bTable\s+[IVX]+\b|\btruth table\b/i.test(stem) &&
    !hasMarkdownTable(stem) &&
    !hasQuestionFigure &&
    content.type !== 'table'
  ) {
    errors.push('缺少被引用的表格上下文');
  }
  if (
    /\bDiagram\s+[IVX]+\b|\bdiagram\b/i.test(stem) &&
    !hasQuestionFigure &&
    !content.memoryDiagram &&
    !/(?:\n\s*(?:[-*]|\d+[\.)])\s+|->|→|↦|\barrow\b|\bedge\b|\bloop\b|\bself-loop\b|\badjacency\b|\b关系对\b|\b箭头\b)/i.test(
      stem,
    )
  ) {
    errors.push('缺少图表上下文');
  }
  if (
    /\b(?:front page|statements above|above statements|definitions above|following steps)\b/i.test(
      stem,
    ) &&
    !hasStructuredContextBlock(stem)
  ) {
    errors.push('题干仍引用外部上下文');
  }

  return errors;
}

export function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x;
}

export function equationConsistencyValidationErrors(draft: NotebookProblemImportDraft): string[] {
  if (draft.type !== 'choice' || draft.publicContent.type !== 'choice') return [];
  const stem = draft.publicContent.stem;
  const optionText = draft.publicContent.options.map((option) => option.label).join('\n');
  const errors: string[] = [];

  if (
    /\bsolution to\b/i.test(stem) &&
    /\bx\s*=/.test(optionText) &&
    /\by\s*=/.test(optionText) &&
    !/\b\d+\s*x\b|\bx\s*\+|\bx\s*-|\b\d+\s*y\b|\by\s*\+|\by\s*-/i.test(stem)
  ) {
    errors.push('题干方程疑似缺少变量 x/y');
  }

  const numbersMatch = stem.match(/\bnumbers\s+(\d+)\s+and\s+(\d+)\b/i);
  const equationMatch = stem.match(/solution\s+to\s+\$\$(\d+)\s*\+\s*(\d+)\s*=\s*(\d+)\$\$/i);
  if (numbersMatch && equationMatch) {
    const first = Number(numbersMatch[1]);
    const second = Number(numbersMatch[2]);
    const rhs = Number(equationMatch[3]);
    const divisor = gcd(first, second);
    if (divisor > 0 && rhs % divisor !== 0) {
      errors.push(`题干方程右端 ${rhs} 不能被 gcd(${first}, ${second})=${divisor} 整除`);
    }
  }

  return errors;
}

export function normalizeDraftMathFields(
  draft: NotebookProblemImportDraft,
): NotebookProblemImportDraft {
  const publicContent = { ...draft.publicContent } as NotebookProblemImportDraft['publicContent'];
  if ('stem' in publicContent && typeof publicContent.stem === 'string') {
    publicContent.stem = stripTopLevelQuestionLabel(normalizeMathMarkdown(publicContent.stem));
  }
  if ('stemTemplate' in publicContent && typeof publicContent.stemTemplate === 'string') {
    publicContent.stemTemplate = stripTopLevelQuestionLabel(
      normalizeFillBlankStemTemplate(publicContent.stemTemplate),
    );
  }
  if (typeof publicContent.explanation === 'string') {
    publicContent.explanation = normalizeMathMarkdown(publicContent.explanation);
  }
  if (publicContent.type === 'choice') {
    publicContent.options = publicContent.options.map((option) => ({
      ...option,
      label: normalizeMathMarkdown(option.label),
    }));
  }

  const grading = { ...draft.grading } as NotebookProblemImportDraft['grading'];
  if ('referenceAnswer' in grading && typeof grading.referenceAnswer === 'string') {
    grading.referenceAnswer = normalizeMathMarkdown(grading.referenceAnswer);
  }
  if ('referenceProof' in grading && typeof grading.referenceProof === 'string') {
    grading.referenceProof = normalizeMathMarkdown(grading.referenceProof);
  }
  if ('rubric' in grading && typeof grading.rubric === 'string') {
    grading.rubric = normalizeMathMarkdown(grading.rubric);
  }
  if ('analysis' in grading && typeof grading.analysis === 'string') {
    grading.analysis = normalizeMathMarkdown(grading.analysis);
  }
  if ('acceptedForms' in grading && Array.isArray(grading.acceptedForms)) {
    grading.acceptedForms = grading.acceptedForms.map((item) =>
      typeof item === 'string' ? normalizeMathMarkdown(item) : item,
    );
  }

  const explanationWarning = '原题给解释过程计分，请保留简答作答区和对应的评分依据。';
  return {
    ...draft,
    publicContent,
    grading,
    validationErrors: Array.from(
      new Set([
        ...draft.validationErrors.filter(
          (error) => !error.startsWith('题面结构：') && error !== explanationWarning,
        ),
        ...(draft.source === 'pdf' && missingExamExplanation(publicContent)
          ? [explanationWarning]
          : []),
        ...problemContentReadinessErrors({ ...draft, publicContent, grading }),
        ...selfContainmentValidationErrors({
          ...draft,
          publicContent,
          grading,
        }),
        ...equationConsistencyValidationErrors({
          ...draft,
          publicContent,
          grading,
        }),
        ...deliveryContractValidationErrors({
          ...draft,
          publicContent,
          grading,
        }),
      ]),
    ),
  };
}

/**
 * Fill-blank markers are UI syntax, not mathematical set-builder notation.
 * Shield them while normalizing surrounding prose and code so `{{blank_id}}`
 * survives the import pipeline byte-for-byte.
 */
export function normalizeFillBlankStemTemplate(text: string): string {
  const markers: string[] = [];
  const protectedText = text.replace(/\{\{[A-Za-z0-9_-]+\}\}/g, (marker) => {
    const index = markers.push(marker) - 1;
    return `SyntaraFillBlankPlaceholder${index}Token`;
  });
  const normalized = normalizeMathMarkdown(protectedText);
  return normalized.replace(/SyntaraFillBlankPlaceholder(\d+)Token/g, (placeholder, indexText) => {
    const marker = markers[Number(indexText)];
    return marker ?? placeholder;
  });
}

export function problemStemText(draft: NotebookProblemImportDraft): string {
  return problemStatementText(draft.publicContent);
}

export type SubpartSection = {
  label: string;
  text: string;
};

export const STANDALONE_SUBPART_MARKER_RE = /\((i|ii|iii|iv|v|vi|vii|viii|ix|[a-h])\)\s*/gi;

export function isStandaloneSubpartMarker(text: string, markerStart: number): boolean {
  const previousNonWhitespace = text.slice(0, markerStart).match(/\S(?=\s*$)/)?.[0] || '';
  return !previousNonWhitespace || !/[A-Za-z0-9_$]/.test(previousNonWhitespace);
}

export function breakStandaloneSubpartMarkers(text: string): string {
  return text.replace(STANDALONE_SUBPART_MARKER_RE, (match, _label: string, offset: number) => {
    if (!isStandaloneSubpartMarker(text, offset)) return match;
    const prefix = text.slice(0, offset);
    if (/(^|\n\s*)$/.test(prefix)) return match;
    return `\n\n${match}`;
  });
}

export function extractSubpartSections(text: string): SubpartSection[] {
  const matches = [...text.matchAll(STANDALONE_SUBPART_MARKER_RE)].filter((match) =>
    isStandaloneSubpartMarker(text, match.index ?? 0),
  );
  return matches
    .map((match, index) => {
      const start = match.index ?? 0;
      const end = matches[index + 1]?.index ?? text.length;
      return {
        label: String(match[1] ?? '').toLowerCase(),
        text: text.slice(start, end).trim(),
      };
    })
    .filter((section) => section.label && section.text.length > 0);
}

export function stemHasSubpartLabel(text: string, label: string): boolean {
  return new RegExp(`\\(${label}\\)`, 'i').test(text);
}

export function contentWords(text: string): string[] {
  const ignored = new Set([
    'the',
    'and',
    'that',
    'with',
    'for',
    'all',
    'points',
    'point',
    'prove',
    'show',
    'find',
    'determine',
    'let',
    'such',
    'when',
    'then',
  ]);
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(
    (word) => word.length > 2 && !ignored.has(word),
  );
}

export function subpartContentAlreadyCovered(stem: string, section: string): boolean {
  const sectionWords = Array.from(new Set(contentWords(section)));
  if (sectionWords.length === 0) return false;
  const stemWordSet = new Set(contentWords(stem));
  const matched = sectionWords.filter((word) => stemWordSet.has(word)).length;
  return matched / sectionWords.length >= 0.55;
}

export function withScaffoldSubpartCoverage(args: {
  scaffoldDrafts: NotebookProblemImportDraft[];
  llmDrafts: NotebookProblemImportDraft[];
}): NotebookProblemImportDraft[] {
  if (args.scaffoldDrafts.length === 0 || args.llmDrafts.length === 0) return args.llmDrafts;
  const scaffoldByIndex = new Map<number, NotebookProblemImportDraft>();
  args.scaffoldDrafts.forEach((draft, index) => {
    scaffoldByIndex.set(scaffoldIndexOf(draft) ?? index + 1, draft);
  });

  return args.llmDrafts.map((draft) => {
    if (
      draft.publicContent.type !== 'short_answer' &&
      draft.publicContent.type !== 'proof' &&
      draft.publicContent.type !== 'calculation'
    ) {
      return draft;
    }

    const index = scaffoldIndexOf(draft);
    const scaffold = index == null ? null : scaffoldByIndex.get(index);
    if (!scaffold) return draft;

    const stem = problemStemText(draft);
    const missingSections = extractSubpartSections(problemStemText(scaffold))
      .filter(
        (section) =>
          !stemHasSubpartLabel(stem, section.label) &&
          !subpartContentAlreadyCovered(stem, section.text),
      )
      .map((section) => section.text);
    if (missingSections.length === 0) {
      return draft.points >= scaffold.points
        ? draft
        : {
            ...draft,
            points: scaffold.points,
          };
    }

    return normalizeDraftMathFields(
      notebookProblemImportDraftSchema.parse({
        ...draft,
        points: Math.max(draft.points, scaffold.points),
        publicContent: {
          ...draft.publicContent,
          stem: `${stem}\n\n${missingSections.join('\n\n')}`,
        },
        sourceMeta: {
          ...draft.sourceMeta,
          subpartCoverageFallback: 'text-layer-scaffold',
          subpartCoverageLabels: missingSections.map((section) =>
            section.match(/^\(([ivx]+|[a-h])\)/i)?.[1]?.toLowerCase(),
          ),
        },
        validationErrors: [
          ...draft.validationErrors,
          '部分小问来自文本层骨架补齐，需人工核对 PDF 视觉内容',
        ],
      }),
    );
  });
}

export function isLikelyPdfInstructionDraft(draft: NotebookProblemImportDraft): boolean {
  const title = draft.title.toLowerCase();
  const stem = problemStemText(draft).toLowerCase();
  const text = `${title}\n${stem}`;
  const instructionSignals = [
    'short answer of exam instructions',
    'scantron',
    'multiple choice exam instructions',
    'exam instructions',
    'this exam contains',
    'duration -',
    'aids:',
    'student number',
    'signature:',
    'corresponding multiple choice booklet',
    'your solutions to questions',
    'write your solutions in the space provided',
    'show all of your work',
    'full points are awarded',
    'dark pencil',
    'erasable ink',
    'bubbles are completely filled',
    'academic integrity',
    'additional work',
    'will not be marked',
    'cover page',
    'page intentionally left blank',
    'intentionally left blank',
    'extra space is needed for solutions',
  ];
  const hasProblemAction = /\b(?:prove|show|find|determine|compute|define|calculate|solve)\b/i.test(
    stem,
  );
  const hasTopLevelQuestionStart = TOP_LEVEL_QUESTION_START_RE.test(problemStemText(draft).trim());
  if (
    /\binstructions?\b/i.test(text) &&
    /\b(?:write your solutions in the space provided|show all of your work|full points are awarded)\b/i.test(
      text,
    ) &&
    !hasTopLevelQuestionStart
  ) {
    return true;
  }
  if (/\bexam instructions?\b/i.test(title) && !hasTopLevelQuestionStart) return true;
  return instructionSignals.some((signal) => text.includes(signal)) && !hasProblemAction;
}

export function scaffoldIndexOf(draft: NotebookProblemImportDraft): number | null {
  const value = draft.sourceMeta.scaffoldIndex;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

export function difficultyRank(difficulty: NotebookProblemImportDraft['difficulty']): number {
  if (difficulty === 'hard') return 3;
  if (difficulty === 'medium') return 2;
  return 1;
}

export function hardestDifficulty(
  drafts: NotebookProblemImportDraft[],
): NotebookProblemImportDraft['difficulty'] {
  return drafts.reduce(
    (current, draft) =>
      difficultyRank(draft.difficulty) > difficultyRank(current) ? draft.difficulty : current,
    'easy' as NotebookProblemImportDraft['difficulty'],
  );
}

export function mergeableDuplicateScaffoldGroup(drafts: NotebookProblemImportDraft[]): boolean {
  return (
    drafts.length > 1 &&
    drafts.every(
      (draft) =>
        draft.publicContent.type === 'short_answer' ||
        draft.publicContent.type === 'proof' ||
        draft.publicContent.type === 'calculation',
    )
  );
}

export function mergedOpenResponseType(
  drafts: NotebookProblemImportDraft[],
): 'short_answer' | 'proof' | 'calculation' {
  if (drafts.some((draft) => draft.type === 'proof')) return 'proof';
  if (drafts.some((draft) => draft.type === 'calculation')) return 'calculation';
  return 'short_answer';
}

export function openResponsePublicContent(
  type: 'short_answer' | 'proof' | 'calculation',
  stem: string,
): NotebookProblemImportDraft['publicContent'] {
  if (type === 'proof') return { type, stem };
  if (type === 'calculation') return { type, stem };
  return { type, stem };
}

export function mergeOpenResponseGrading(
  type: 'short_answer' | 'proof' | 'calculation',
): NotebookProblemImportDraft['grading'] {
  if (type === 'proof') return { type };
  if (type === 'calculation') return { type, acceptedForms: [] };
  return { type };
}

export function mergeDuplicateScaffoldGroup(
  drafts: NotebookProblemImportDraft[],
): NotebookProblemImportDraft {
  const first = drafts[0]!;
  const type = mergedOpenResponseType(drafts);
  const subpartLabels = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii'];
  const stem = drafts
    .map((draft, index) => {
      const label = subpartLabels[index] ?? String(index + 1);
      const stem = problemStemText(draft).trim();
      return stemHasSubpartLabel(stem, label) ? stem : `(${label}) ${stem}`;
    })
    .join('\n\n');
  const scaffoldIndex = scaffoldIndexOf(first);
  return normalizeDraftMathFields(
    notebookProblemImportDraftSchema.parse({
      ...first,
      title: scaffoldIndex ? `Question ${scaffoldIndex}` : first.title,
      type,
      points: drafts.reduce((sum, draft) => sum + draft.points, 0),
      tags: [],
      difficulty: hardestDifficulty(drafts),
      publicContent: openResponsePublicContent(type, stem),
      grading: mergeOpenResponseGrading(type),
      sourceMeta: {
        ...first.sourceMeta,
        mergedDuplicateScaffoldIndex: scaffoldIndex,
        mergedDraftIds: drafts.map((draft) => draft.draftId),
        mergedTitles: drafts.map((draft) => draft.title),
      },
      validationErrors: Array.from(new Set(drafts.flatMap((draft) => draft.validationErrors))),
    }),
  );
}

export function postProcessPdfFileDrafts(
  drafts: NotebookProblemImportDraft[],
): NotebookProblemImportDraft[] {
  const filtered = drafts.filter((draft) => !isLikelyPdfInstructionDraft(draft));
  const merged: NotebookProblemImportDraft[] = [];
  for (let index = 0; index < filtered.length; index += 1) {
    const draft = filtered[index];
    const scaffoldIndex = scaffoldIndexOf(draft);
    if (scaffoldIndex == null) {
      merged.push(draft);
      continue;
    }

    const group = [draft];
    let cursor = index + 1;
    while (cursor < filtered.length && scaffoldIndexOf(filtered[cursor]) === scaffoldIndex) {
      group.push(filtered[cursor]);
      cursor += 1;
    }

    if (mergeableDuplicateScaffoldGroup(group)) {
      merged.push(mergeDuplicateScaffoldGroup(group));
      index = cursor - 1;
    } else {
      merged.push(...group);
      index = cursor - 1;
    }
  }

  return merged.map((draft, index) => ({
    ...draft,
    sourceMeta: {
      ...draft.sourceMeta,
      draftIndex: index,
    },
  }));
}

export function pickFirstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

export function expandChoiceOptions(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return null;
  return Object.entries(value as Record<string, unknown>).map(([id, label]) => {
    if (label && typeof label === 'object' && !Array.isArray(label)) {
      return { id, ...(label as Record<string, unknown>) };
    }
    return { id, label };
  });
}

export function looksLikeSingleProblemInput(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  return heuristicExtractProblemDrafts(trimmed, 'manual').length === 1;
}

// Some extracted answers arrive in explanation instead of grading.analysis.
// Move them before the multipart return so both shared and individual prompts
// are clean. Example explanations nested under sampleIO still belong in the prompt.
function movePdfExplanations(content: Record<string, unknown>, grading: Record<string, unknown>) {
  const explanation = pickFirstString(content.explanation);
  if (explanation && !pickFirstString(grading.analysis)) grading.analysis = explanation;
  delete content.explanation;

  const isRecord = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value);
  if (!isRecord(content.translations)) return;
  const translations = { ...content.translations };
  const presentation = isRecord(grading.presentation) ? { ...grading.presentation } : {};
  for (const locale of ['zh-CN', 'en-US']) {
    const original = translations[locale];
    if (!isRecord(original) || !('explanation' in original)) continue;
    const { explanation, ...prompt } = original;
    translations[locale] = prompt;
    const analysis = pickFirstString(explanation);
    const existing = presentation[locale];
    if (analysis && !(isRecord(existing) && pickFirstString(existing.analysis))) {
      presentation[locale] = { ...(isRecord(existing) ? existing : {}), analysis };
      grading.presentation = presentation;
    }
  }
  content.translations = translations;
}

export function normalizeRawCandidate(
  raw: unknown,
  source: NotebookProblemSource,
): Record<string, unknown> {
  const base =
    typeof raw === 'object' && raw
      ? ({ ...raw } as Record<string, unknown>)
      : ({ title: String(raw ?? '') } as Record<string, unknown>);
  const type = typeof base.type === 'string' ? base.type : 'short_answer';

  const publicContent =
    typeof base.publicContent === 'object' && base.publicContent
      ? ({ ...(base.publicContent as Record<string, unknown>) } as Record<string, unknown>)
      : {};
  publicContent.type = type;
  // Invalid layout advice must not turn an otherwise usable PDF question
  // into a generic fallback. The importer will infer a supported size.
  if (!readAnswerSize(publicContent.handoutAnswerSize)) {
    const size = source === 'pdf' && readAnswerSize(publicContent.answerSize);
    if (size) publicContent.handoutAnswerSize = size;
    else delete publicContent.handoutAnswerSize;
  }
  publicContent.contractVersion = 'syntara.problem.v1';
  publicContent.statementFormat = 'syntara-markdown-v1';

  const grading =
    typeof base.grading === 'object' && base.grading
      ? ({ ...(base.grading as Record<string, unknown>) } as Record<string, unknown>)
      : {};
  grading.type = type;
  if (source === 'pdf') movePdfExplanations(publicContent, grading);
  const validationErrors = Array.isArray(base.validationErrors)
    ? base.validationErrors.map((error) => String(error ?? '').trim()).filter(Boolean)
    : [];
  const expandedPublicOptions = expandChoiceOptions(publicContent.options);
  if (expandedPublicOptions) {
    publicContent.options = expandedPublicOptions;
  }

  if (type === 'multipart') {
    // 每个小问按普通题规范化一遍，再放回 parts / grading.parts
    const rawParts = Array.isArray(publicContent.parts) ? publicContent.parts : [];
    const rawGradingParts = Array.isArray(grading.parts) ? grading.parts : [];
    const parts: Record<string, unknown>[] = [];
    const gradingParts: Record<string, unknown>[] = [];
    rawParts.forEach((item, index) => {
      const part = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      const label = String(part.label ?? String.fromCharCode(97 + index)).trim();
      const content =
        part.content && typeof part.content === 'object'
          ? (part.content as Record<string, unknown>)
          : {};
      const matched = rawGradingParts.find(
        (row) => row && typeof row === 'object' && (row as Record<string, unknown>).label === label,
      ) as Record<string, unknown> | undefined;
      const partType = typeof content.type === 'string' ? content.type : 'short_answer';
      const normalized = normalizeRawCandidate(
        { type: partType, title: label, publicContent: content, grading: matched?.grading ?? {} },
        source,
      );
      const normalizedContent = { ...(normalized.publicContent as Record<string, unknown>) };
      delete normalizedContent.contractVersion;
      delete normalizedContent.statementFormat;
      parts.push({
        label,
        points: typeof part.points === 'number' && part.points >= 0 ? part.points : 1,
        ...(Array.isArray(part.dependsOn) ? { dependsOn: part.dependsOn } : {}),
        content: normalizedContent,
      });
      gradingParts.push({ label, grading: normalized.grading });
      for (const error of normalized.validationErrors as string[]) {
        validationErrors.push(`小问 (${label})：${error}`);
      }
    });
    publicContent.parts = parts;
    publicContent.responseKind = 'multipart';
    if (typeof publicContent.stem === 'string') {
      publicContent.stem = normalizeMathMarkdown(publicContent.stem);
    }
    grading.parts = gradingParts;
    grading.graderKind = 'per_part';
    return {
      source,
      draftId: randomUUID(),
      status: 'draft',
      points: 1,
      difficulty: 'medium',
      sourceMeta: {},
      ...base,
      tags: [],
      validationErrors,
      title: normalizeTitle(
        typeof base.title === 'string'
          ? base.title
          : pickFirstString(publicContent.stem, String(base.title ?? '')) || 'Untitled problem',
        'multipart',
      ),
      publicContent,
      grading,
    };
  }

  if (
    publicContent.stem == null &&
    pickFirstString(
      publicContent.stem,
      publicContent.statement,
      publicContent.question,
      publicContent.prompt,
      publicContent.description,
      base.stem,
      base.statement,
      base.question,
      base.prompt,
      base.description,
    ) &&
    (type === 'short_answer' ||
      type === 'choice' ||
      type === 'proof' ||
      type === 'calculation' ||
      type === 'code' ||
      type === 'table')
  ) {
    publicContent.stem = pickFirstString(
      publicContent.stem,
      publicContent.statement,
      publicContent.question,
      publicContent.prompt,
      publicContent.description,
      base.stem,
      base.statement,
      base.question,
      base.prompt,
      base.description,
    );
  }

  if (typeof publicContent.stem === 'string') {
    publicContent.stem = normalizeMathMarkdown(publicContent.stem);
  }

  if (
    publicContent.stemTemplate == null &&
    type === 'fill_blank' &&
    pickFirstString(
      publicContent.stem,
      publicContent.statement,
      publicContent.question,
      base.stemTemplate,
      base.statement,
      base.question,
    )
  ) {
    publicContent.stemTemplate = pickFirstString(
      publicContent.stem,
      publicContent.statement,
      publicContent.question,
      base.stemTemplate,
      base.statement,
      base.question,
    );
  }

  if (typeof publicContent.stemTemplate === 'string') {
    publicContent.stemTemplate = normalizeFillBlankStemTemplate(publicContent.stemTemplate);
  }

  if (
    type === 'choice' &&
    (!Array.isArray(publicContent.options) || publicContent.options.length === 0) &&
    expandChoiceOptions(base.options)
  ) {
    publicContent.options = expandChoiceOptions(base.options)?.map((option, index) => {
      if (typeof option === 'string') {
        return { id: String.fromCharCode(65 + index), label: option.trim() };
      }
      if (option && typeof option === 'object') {
        const row = option as Record<string, unknown>;
        const singleEntry =
          !pickFirstString(row.id, row.value, row.key, row.label, row.text) &&
          Object.keys(row).length === 1
            ? Object.entries(row)[0]
            : null;
        const id =
          pickFirstString(row.id, row.value, row.key, singleEntry?.[0]) ||
          String.fromCharCode(65 + index);
        const label = pickFirstString(row.label, row.text, singleEntry?.[1], row.value) || id;
        return { id, label };
      }
      return { id: String.fromCharCode(65 + index), label: String(option ?? '').trim() };
    });
  }

  if (Array.isArray(publicContent.options)) {
    publicContent.options = publicContent.options.map((option, index) => {
      if (typeof option === 'string') {
        return {
          id: String.fromCharCode(65 + index),
          label: normalizeMathMarkdown(option),
        };
      }
      if (!option || typeof option !== 'object') return option;
      const row = option as Record<string, unknown>;
      const singleEntry =
        !pickFirstString(row.id, row.value, row.key, row.label, row.text) &&
        Object.keys(row).length === 1
          ? Object.entries(row)[0]
          : null;
      return {
        id:
          pickFirstString(row.id, row.value, row.key, singleEntry?.[0]) ||
          String.fromCharCode(65 + index),
        label: normalizeMathMarkdown(
          pickFirstString(row.label, row.text, singleEntry?.[1], row.value) ||
            String.fromCharCode(65 + index),
        ),
        format: 'syntara-markdown-inline-v1',
      };
    });
  }

  const deliveryStem = pickFirstString(publicContent.stem, publicContent.stemTemplate) || '';
  const hasCodeBlock = /```(?:[A-Za-z0-9_+-]+)?\s*\n[\s\S]*?```/.test(deliveryStem);
  const suppliedTaskKind =
    typeof publicContent.taskKind === 'string' &&
    ['concept', 'code_reading', 'calculation', 'proof'].includes(publicContent.taskKind)
      ? publicContent.taskKind
      : null;
  publicContent.taskKind =
    type === 'code'
      ? 'implementation'
      : type === 'proof'
        ? 'proof'
        : type === 'calculation'
          ? 'calculation'
          : (suppliedTaskKind ?? (hasCodeBlock ? 'code_reading' : 'concept'));
  publicContent.responseKind =
    type === 'code'
      ? 'code_submission'
      : type === 'table'
        ? 'table_cells'
        : type === 'choice'
          ? 'choice'
          : type === 'fill_blank'
            ? 'fill_blank'
            : type === 'calculation'
              ? 'math_expression'
              : type === 'proof'
                ? 'long_text'
                : 'short_text';

  grading.graderKind =
    type === 'code'
      ? 'code_runner'
      : type === 'table'
        ? 'table_match'
        : type === 'choice'
          ? 'exact_choice'
          : type === 'fill_blank'
            ? 'blank_match'
            : type === 'calculation'
              ? 'numeric_or_exact'
              : 'rubric';

  if (type === 'code') {
    // 只给了带空位的 template 时，初始代码就是空位全空的版本
    if (
      typeof publicContent.template === 'string' &&
      Array.isArray(publicContent.slots) &&
      typeof publicContent.starterCode !== 'string'
    ) {
      publicContent.starterCode = assembleCodeFromSlots(
        publicContent.template,
        publicContent.slots as NotebookCodeSlot[],
        {},
      );
    }
    const codeLanguage =
      typeof publicContent.language === 'string' ? publicContent.language.toLowerCase() : 'python';
    publicContent.runnerAdapter =
      typeof publicContent.runnerAdapter === 'string'
        ? publicContent.runnerAdapter
        : codeLanguage === 'java'
          ? 'java-junit5'
          : codeLanguage === 'racket'
            ? 'racket-check-expect'
            : 'python-unittest';

    if (base.secretJudge && typeof base.secretJudge === 'object') {
      const secretJudge = { ...(base.secretJudge as Record<string, unknown>) };
      secretJudge.language =
        typeof secretJudge.language === 'string' ? secretJudge.language : codeLanguage;
      secretJudge.runnerAdapter =
        typeof secretJudge.runnerAdapter === 'string'
          ? secretJudge.runnerAdapter
          : publicContent.runnerAdapter;
      base.secretJudge = secretJudge;
    }

    // CPSC 103 references carry their own expect() examples: without tests, judge with those.
    const solutionCode = pickFirstString(grading.solutionCode);
    const starterCode = pickFirstString(publicContent.starterCode);
    const secretJudge = (base.secretJudge ?? {}) as Record<string, unknown>;
    const hasTests = [
      publicContent.publicTestCode,
      publicContent.publicTests,
      secretJudge.secretTestCode,
      secretJudge.secretTests,
    ].some((tests) => (Array.isArray(tests) ? tests.length > 0 : typeof tests === 'string'));
    const derived =
      !hasTests && solutionCode && isCs103Problem(codeLanguage, solutionCode, starterCode)
        ? cs103TestsFromReference({ solutionCode, starterCode })
        : null;
    if (derived) {
      publicContent.publicTestCode = derived.publicTestCode;
      if (!Array.isArray(publicContent.sampleIO) || publicContent.sampleIO.length < 2) {
        publicContent.sampleIO = derived.sampleIO;
      }
      base.secretJudge = {
        language: 'python',
        runnerAdapter: publicContent.runnerAdapter,
        ...secretJudge,
        secretTestCode: derived.secretTestCode,
      };
    }
  }

  if (type === 'fill_blank') {
    const answerKindById = new Map<string, string>();
    if (Array.isArray(publicContent.blanks)) {
      publicContent.blanks = publicContent.blanks.map((blank) => {
        if (!blank || typeof blank !== 'object') return blank;
        const row = blank as Record<string, unknown>;
        const id = typeof row.id === 'string' ? row.id : '';
        const answerKind =
          typeof row.answerKind === 'string' &&
          ['text', 'number', 'math_expression', 'code_token'].includes(row.answerKind)
            ? row.answerKind
            : 'text';
        if (id) answerKindById.set(id, answerKind);
        return { ...row, answerKind };
      });
    }
    if (Array.isArray(grading.blanks)) {
      grading.blanks = grading.blanks.map((blank) => {
        if (!blank || typeof blank !== 'object') return blank;
        const row = blank as Record<string, unknown>;
        const answerKind = answerKindById.get(String(row.id ?? ''));
        const matcher =
          typeof row.matcher === 'string'
            ? row.matcher
            : answerKind === 'number'
              ? 'numeric_tolerance'
              : 'normalized_exact';
        return { ...row, matcher };
      });
    }
  }

  if (Array.isArray(grading.rubric)) {
    grading.rubric = normalizeRubricValue(grading.rubric);
  }

  if (typeof publicContent.explanation === 'string') {
    publicContent.explanation = normalizeMathMarkdown(publicContent.explanation);
  }
  if (typeof grading.referenceAnswer === 'string') {
    grading.referenceAnswer = normalizeMathMarkdown(grading.referenceAnswer);
  }
  if (typeof grading.referenceProof === 'string') {
    grading.referenceProof = normalizeMathMarkdown(grading.referenceProof);
  }
  if (typeof grading.rubric === 'string') {
    grading.rubric = normalizeMathMarkdown(grading.rubric);
  }
  if (typeof grading.analysis === 'string') {
    grading.analysis = normalizeMathMarkdown(grading.analysis);
  }
  if (Array.isArray(grading.acceptedForms)) {
    grading.acceptedForms = grading.acceptedForms.map((item) =>
      typeof item === 'string' ? normalizeMathMarkdown(item) : item,
    );
  }

  if (type === 'short_answer' || type === 'calculation') {
    if (
      grading.referenceAnswer == null &&
      pickFirstString(
        grading.referenceAnswer,
        (grading as { sampleAnswer?: unknown }).sampleAnswer,
        (grading as { answer?: unknown }).answer,
        (base as { referenceAnswer?: unknown }).referenceAnswer,
        (base as { sampleAnswer?: unknown }).sampleAnswer,
      )
    ) {
      grading.referenceAnswer = pickFirstString(
        grading.referenceAnswer,
        (grading as { sampleAnswer?: unknown }).sampleAnswer,
        (grading as { answer?: unknown }).answer,
        (base as { referenceAnswer?: unknown }).referenceAnswer,
        (base as { sampleAnswer?: unknown }).sampleAnswer,
      );
    }
  }

  if (type === 'proof') {
    if (
      grading.referenceProof == null &&
      pickFirstString(
        grading.referenceProof,
        (grading as { sampleAnswer?: unknown }).sampleAnswer,
        (grading as { proof?: unknown }).proof,
        (base as { referenceProof?: unknown }).referenceProof,
        (base as { sampleAnswer?: unknown }).sampleAnswer,
      )
    ) {
      grading.referenceProof = pickFirstString(
        grading.referenceProof,
        (grading as { sampleAnswer?: unknown }).sampleAnswer,
        (grading as { proof?: unknown }).proof,
        (base as { referenceProof?: unknown }).referenceProof,
        (base as { sampleAnswer?: unknown }).sampleAnswer,
      );
    }
  }

  if (
    type === 'choice' &&
    (!Array.isArray(grading.correctOptionIds) || grading.correctOptionIds.length === 0)
  ) {
    const baseAnswers = Array.isArray((grading as { answer?: unknown[] }).answer)
      ? (grading as { answer: unknown[] }).answer
      : Array.isArray((base as { answer?: unknown[] }).answer)
        ? (base as { answer: unknown[] }).answer
        : [];
    const correctOptionIds = baseAnswers.map((value) => String(value ?? '').trim()).filter(Boolean);
    grading.correctOptionIds = correctOptionIds;
    if (correctOptionIds.length === 0) {
      grading.correctOptionIds = [];
      if (!validationErrors.some((error) => error.includes('未识别到正确答案'))) {
        validationErrors.push('未识别到正确答案');
      }
    }
  }

  // PDF solutions belong to grading, never duplicate them in student prompts.
  if (source !== 'pdf' && (type === 'short_answer' || type === 'proof')) {
    if (
      publicContent.explanation == null &&
      typeof grading.analysis === 'string' &&
      grading.analysis.trim()
    ) {
      publicContent.explanation = grading.analysis;
    }
  }

  return {
    source,
    draftId: randomUUID(),
    status: 'draft',
    points: 1,
    difficulty: 'medium',
    sourceMeta: {},
    ...base,
    tags: [],
    validationErrors,
    title: normalizeTitle(
      typeof base.title === 'string'
        ? base.title
        : pickFirstString(
            publicContent.stem,
            publicContent.stemTemplate,
            String(base.title ?? ''),
          ) || 'Untitled problem',
      type as NotebookProblemImportDraft['type'],
    ),
    publicContent,
    grading,
  };
}

export function formatImportValidationIssues(error: ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join('.') : 'draft';
    if (issue.message === 'Invalid input') {
      return `字段 ${path} 结构不符合当前题型 schema`;
    }
    return `字段 ${path}: ${issue.message}`;
  });
}

export function normalizeCandidateDraft(
  raw: unknown,
  source: NotebookProblemSource,
): NotebookProblemImportDraft {
  const candidate = normalizeRawCandidate(raw, source);
  const parsed = notebookProblemImportDraftSchema.safeParse(candidate);
  if (parsed.success) {
    const draft = normalizeDraftMathFields(parsed.data);
    return source === 'pdf'
      ? { ...draft, publicContent: withExamAnswerSizes(draft.publicContent) }
      : draft;
  }

  // The extracted object can contain answers and hidden tests. Even a failed
  // PDF import must never render it as the question or retain it as metadata.
  const content = candidate.publicContent as Record<string, unknown>;
  const fallbackText =
    source === 'pdf'
      ? (pickFirstString(content.stem, content.stemTemplate, candidate.title)?.slice(0, 12000) ??
        'Imported problem')
      : typeof raw === 'string'
        ? raw
        : typeof raw === 'object' && raw && 'title' in raw
          ? String((raw as { title?: unknown }).title || '')
          : JSON.stringify(raw);

  return normalizeDraftMathFields(
    notebookProblemImportDraftSchema.parse({
      draftId: randomUUID(),
      title: normalizeTitle(fallbackText || 'Imported problem', 'short_answer'),
      type: 'short_answer',
      status: 'draft',
      source,
      points: 1,
      tags: [],
      difficulty: inferDifficulty(fallbackText),
      publicContent: {
        type: 'short_answer',
        stem: normalizeMathMarkdown(fallbackText || 'Imported problem'),
      },
      grading: {
        type: 'short_answer',
      },
      sourceMeta: {
        importMode: 'fallback',
        ...(source === 'pdf' ? {} : { raw }),
      },
      validationErrors: formatImportValidationIssues(parsed.error),
    }),
  );
}

export function parseProblemDraftArrayFromLLMText(text: string): unknown[] {
  const raw = stripCodeFences(text);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    parsed = JSON.parse(jsonrepair(raw)) as unknown;
  }
  if (Array.isArray(parsed)) return parsed;
  if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as { drafts?: unknown }).drafts)
  ) {
    return (parsed as { drafts: unknown[] }).drafts;
  }
  throw new Error('LLM import output is not an array');
}

export function directProblemImportJsonPayload(text: string): string {
  const raw = stripCodeFences(text).trim();
  const objectStart = raw.indexOf('{');
  const objectEnd = raw.lastIndexOf('}');
  if (objectStart >= 0 && objectEnd > objectStart) {
    return raw.slice(objectStart, objectEnd + 1);
  }

  const arrayStart = raw.indexOf('[');
  const arrayEnd = raw.lastIndexOf(']');
  if (arrayStart >= 0 && arrayEnd > arrayStart) {
    return raw.slice(arrayStart, arrayEnd + 1);
  }

  return raw;
}

export function parseDirectProblemImportResultFromLLMText(text: string): {
  structurePlan: ProblemStructurePlan | null;
  drafts: unknown[];
} {
  const raw = directProblemImportJsonPayload(text);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    parsed = JSON.parse(jsonrepair(raw)) as unknown;
  }

  if (Array.isArray(parsed)) {
    return { structurePlan: null, drafts: parsed };
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Direct LLM import output is not an object');
  }

  const record = parsed as { structurePlan?: unknown; plan?: unknown; drafts?: unknown };
  const rawDrafts = Array.isArray(record.drafts) ? record.drafts : [];
  if (rawDrafts.length === 0) {
    throw new Error('Direct LLM import output has no drafts array');
  }

  let structurePlan: ProblemStructurePlan | null = null;
  const rawPlan = record.structurePlan ?? record.plan;
  if (rawPlan && typeof rawPlan === 'object') {
    try {
      structurePlan = problemStructurePlanSchema.parse({
        generatedBy: 'llm',
        ...rawPlan,
      });
    } catch {
      structurePlan = null;
    }
  }

  return { structurePlan, drafts: rawDrafts };
}

export function withPdfFileSourceMeta(
  draft: NotebookProblemImportDraft,
): NotebookProblemImportDraft {
  return {
    ...draft,
    sourceMeta: {
      ...draft.sourceMeta,
      importMode: 'llm-file',
      fileInput: true,
    },
  };
}

export function withDirectLlmSourceMeta(
  draft: NotebookProblemImportDraft,
): NotebookProblemImportDraft {
  return {
    ...draft,
    sourceMeta: {
      ...draft.sourceMeta,
      importMode: 'direct-llm',
      fileInput: true,
      pipelineStage: 'direct-llm-import',
    },
  };
}

export function directLlmStructurePlanFromDrafts(
  sourcePackage: ProblemSourcePackage,
  drafts: NotebookProblemImportDraft[],
): ProblemStructurePlan {
  const nonProblemRegions = sourcePackage.sourcePages
    .filter(
      (page) =>
        page.roleHint === 'cover' ||
        page.roleHint === 'instructions' ||
        page.roleHint === 'additional_work' ||
        page.roleHint === 'blank',
    )
    .map((page) => ({
      kind:
        page.roleHint === 'instructions'
          ? ('instructions' as const)
          : page.roleHint === 'additional_work'
            ? ('additional_work' as const)
            : page.roleHint === 'blank'
              ? ('blank' as const)
              : ('cover' as const),
      pageNumbers: [page.pageNumber],
      reason: `${page.sourceLabel} detected by direct LLM import fallback metadata.`,
    }));

  return {
    sourceSummary: `${sourcePackage.fileName}: direct LLM import generated ${drafts.length} candidate problems.`,
    nonProblemRegions,
    sharedContexts: [],
    topLevelProblems: drafts.map((draft, index) => {
      const stem = problemStemText(draft);
      const scaffoldIndex = scaffoldIndexOf(draft) ?? index + 1;
      return {
        index: scaffoldIndex,
        topLevelLabel: String(scaffoldIndex),
        title: draft.title,
        problemTypeHint: draft.type,
        sourceAnchors: [
          {
            textQuote: normalizeWhitespace(stem).slice(0, 800),
            role: 'problem',
          },
        ],
        subparts: extractSubpartSections(stem).map((section) => ({
          label: section.label,
          prompt: normalizeWhitespace(section.text).slice(0, 1000),
          points: section.text.match(/\((\d+)\s+points?\)/i)?.[1]
            ? Number(section.text.match(/\((\d+)\s+points?\)/i)?.[1])
            : undefined,
        })),
        contextBlocks: contextBlocksFromStem(stem),
        visualRefs: [
          ...stem.matchAll(/\b(?:Table|Diagram|Figure)\s+[A-Za-z0-9]+|图\s*\d+|表\s*\d+/gi),
        ].map((match) => match[0]),
        confidence: 0.72,
      };
    }),
    warnings: ['Direct LLM output did not include a valid structurePlan; synthesized from drafts.'],
    generatedBy: 'llm',
  };
}

export function withCoverageFallbackDrafts(args: {
  scaffoldDrafts: NotebookProblemImportDraft[];
  llmDrafts: NotebookProblemImportDraft[];
}): NotebookProblemImportDraft[] {
  if (args.scaffoldDrafts.length === 0) return args.llmDrafts;
  if (args.llmDrafts.length >= args.scaffoldDrafts.length) return args.llmDrafts;

  const existingScaffoldIndexes = new Set(
    args.llmDrafts
      .map(scaffoldIndexOf)
      .filter((index): index is number => typeof index === 'number'),
  );
  const fallbackSourceDrafts =
    existingScaffoldIndexes.size > 0
      ? args.scaffoldDrafts.filter(
          (draft, index) => !existingScaffoldIndexes.has(scaffoldIndexOf(draft) ?? index + 1),
        )
      : args.scaffoldDrafts.slice(args.llmDrafts.length);
  const neededCount = args.scaffoldDrafts.length - args.llmDrafts.length;
  const fallbackDrafts = fallbackSourceDrafts.slice(0, neededCount).map((draft) =>
    normalizeDraftMathFields({
      ...draft,
      sourceMeta: {
        ...draft.sourceMeta,
        importMode: 'llm-file',
        fileInput: true,
        coverageFallback: 'text-layer-scaffold',
        coverageFallbackReason: `PDF 模型只返回 ${args.llmDrafts.length}/${args.scaffoldDrafts.length} 道题，仅用文本层题块骨架补齐缺失题。`,
      },
      validationErrors: [
        ...draft.validationErrors,
        '模型未直接生成此题，已用文本层骨架补齐，需人工核对 PDF 视觉内容',
      ],
    }),
  );

  return [...args.llmDrafts, ...fallbackDrafts].sort((left, right) => {
    const leftIndex = scaffoldIndexOf(left) ?? Number.MAX_SAFE_INTEGER;
    const rightIndex = scaffoldIndexOf(right) ?? Number.MAX_SAFE_INTEGER;
    return leftIndex - rightIndex;
  });
}
