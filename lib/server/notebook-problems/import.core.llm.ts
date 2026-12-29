import { verifyImportedTableDrafts } from './table-verify';
import { tableAnswerKeys, tableCellKey } from '@/lib/problem-bank/table-problem';
import { printedQuestionLabel } from '@/lib/problem-bank/paper-marks';
import { readAnswerSize } from '@/lib/word-answer-size';
import type { LanguageModel } from 'ai';
import { jsonrepair } from 'jsonrepair';
import { callLLM } from '@/lib/ai/llm';
import {
  codeReferenceSolution,
  withoutCodeReadinessErrors,
  type NotebookProblemImportDraft,
  type NotebookProblemPublicContent,
  type NotebookProblemSource,
} from '@/lib/problem-bank';
import { verifyCodeBlankDraft, verifyNotebookCodeDraftReferenceAnswer } from './judge';
import {
  problemStructurePlanSchema,
  type ImportUsageSummary,
  type ProblemStructureItem,
  type ProblemStructurePlan,
} from './import.core.types';
import { normalizeMathMarkdown, stripCodeFences } from './import.core.text';
import {
  normalizeCandidateDraft,
  normalizeDraftMathFields,
  parseProblemDraftArrayFromLLMText,
} from './import.core.drafts';
import { buildProblemImportSystemPrompt } from './import.core.prompts';
import { restructureMultipartDrafts } from './import.multipart';
import {
  isMissingChoiceAnswerDraft,
  llmUsageFromResult,
  mergeImportUsage,
  parseChoiceAnswerResults,
  removeMissingAnswerValidationErrors,
} from './import.core.usage';

const OPENAI_FILE_PROBLEM_BATCH_SIZE = 8;
const OPENAI_FILE_BATCH_CONCURRENCY = 4;

function usageFromLLMResult(
  model: LanguageModel,
  result: Awaited<ReturnType<typeof callLLM>>,
): ImportUsageSummary | null {
  return llmUsageFromResult({
    model,
    inputTokens: result.usage.inputTokens ?? 0,
    outputTokens: result.usage.outputTokens ?? 0,
    cachedInputTokens: result.usage.cachedInputTokens ?? 0,
  });
}

function parseOpenAIFileStructurePlan(text: string): ProblemStructurePlan | null {
  const stripped = stripCodeFences(text);
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const raw = JSON.parse(jsonrepair(stripped.slice(start, end + 1))) as Record<string, unknown>;
    const parsed =
      raw.structurePlan && typeof raw.structurePlan === 'object'
        ? (raw.structurePlan as Record<string, unknown>)
        : raw;
    const sharedContexts = Array.isArray(parsed.sharedContexts) ? parsed.sharedContexts : [];
    const sharedContextById = new Map(
      sharedContexts.flatMap((context) => {
        if (!context || typeof context !== 'object') return [];
        const record = context as Record<string, unknown>;
        return typeof record.id === 'string' ? [[record.id, record] as const] : [];
      }),
    );
    const topLevelProblems = Array.isArray(parsed.topLevelProblems)
      ? parsed.topLevelProblems.map((problem) => {
          if (!problem || typeof problem !== 'object') return problem;
          const record = problem as Record<string, unknown>;
          const contextBlocks = Array.isArray(record.contextBlocks)
            ? record.contextBlocks.flatMap((context) => {
                if (context && typeof context === 'object') return [context];
                if (typeof context !== 'string') return [];
                const shared = sharedContextById.get(context);
                return [
                  {
                    kind: 'other',
                    title:
                      typeof shared?.title === 'string'
                        ? shared.title
                        : `Shared context ${context}`,
                    summary:
                      typeof shared?.summary === 'string'
                        ? shared.summary
                        : `See shared context ${context}.`,
                  },
                ];
              })
            : [];
          const subparts = Array.isArray(record.subparts)
            ? record.subparts.flatMap((subpart) => {
                if (!subpart || typeof subpart !== 'object') return [];
                const subpartRecord = subpart as Record<string, unknown>;
                const label = String(subpartRecord.label ?? '').trim();
                const prompt = String(
                  subpartRecord.prompt ?? subpartRecord.title ?? `Subpart ${label}`,
                ).trim();
                if (!label || !prompt) return [];
                return [
                  {
                    label,
                    prompt,
                    ...(typeof subpartRecord.points === 'number'
                      ? { points: subpartRecord.points }
                      : {}),
                  },
                ];
              })
            : [];
          return { ...record, contextBlocks, subparts };
        })
      : [];
    return {
      ...problemStructurePlanSchema.parse({ ...parsed, topLevelProblems }),
      generatedBy: 'llm',
    };
  } catch {
    return null;
  }
}

export function draftHasCompleteAnswer(draft: NotebookProblemImportDraft): boolean {
  if (draft.validationErrors.some((error) => error.includes('未识别到正确答案'))) return false;
  if (draft.publicContent.type === 'multipart' && draft.grading.type === 'multipart') {
    const gradingParts = draft.grading.parts;
    return draft.publicContent.parts.every((part) => {
      const grading = gradingParts.find((item) => item.label === part.label)?.grading;
      return Boolean(
        grading &&
        grading.type === part.content.type &&
        draftHasCompleteAnswer({
          ...draft,
          type: part.content.type,
          publicContent: part.content,
          grading,
          validationErrors: [],
        }),
      );
    });
  }
  if (draft.grading.type === 'choice') return draft.grading.correctOptionIds.length > 0;
  if (draft.grading.type === 'calculation') {
    return Boolean(draft.grading.referenceAnswer?.trim() || draft.grading.acceptedForms.length > 0);
  }
  if (draft.grading.type === 'short_answer') {
    return Boolean(
      draft.grading.referenceAnswer?.trim() &&
      (draft.publicContent.contractVersion !== 'syntara.problem.v1' ||
        draft.grading.rubricCriteria?.length),
    );
  }
  if (draft.grading.type === 'proof') {
    return Boolean(
      draft.grading.referenceProof?.trim() &&
      (draft.publicContent.contractVersion !== 'syntara.problem.v1' ||
        draft.grading.rubricCriteria?.length),
    );
  }
  if (draft.grading.type === 'fill_blank') {
    return (
      draft.grading.blanks.length > 0 &&
      draft.grading.blanks.every(
        (blank) =>
          blank.acceptedAnswers.some((answer) => answer.trim()) &&
          blank.acceptedAnswers.every(
            (answer) =>
              !/^(?:canonicalAnswer|acceptedAnswers|answer|[:,\]\[{}])$/i.test(answer.trim()) &&
              !/\.replace\s*\($/.test(answer.trim()),
          ),
      )
    );
  }
  if (draft.grading.type === 'table') {
    if (draft.publicContent.type !== 'table') return false;
    const keys = tableAnswerKeys(draft.publicContent);
    const cells = new Map(
      draft.grading.cells.map((cell) => [tableCellKey(cell.rowId, cell.colId), cell] as const),
    );
    return (
      keys.length > 0 &&
      keys.every((key) => {
        const cell = cells.get(key);
        return Boolean(
          cell &&
          (cell.acceptedAnswers.some((answer) => answer.trim()) ||
            (cell.matcher === 'run_check' && cell.check?.trim())),
        );
      })
    );
  }
  // Batch completeness only establishes that the model solved the problem.
  // Test count, interface shape, and actual execution are enforced by the
  // dedicated code verification/repair pass after all batches are assembled.
  return Boolean(codeReferenceSolution(draft));
}

// Answer and validation repairs do not see the source PDF. Retain its layout
// only for the same task, including parts reordered by a repair.
function repairContent(
  original: NotebookProblemPublicContent,
  repaired: NotebookProblemPublicContent,
): NotebookProblemPublicContent {
  if (original.type !== repaired.type) return repaired;
  const parent = readAnswerSize(original.handoutAnswerSize);
  if (original.type !== 'multipart' || repaired.type !== 'multipart') {
    return parent ? { ...repaired, handoutAnswerSize: parent } : repaired;
  }
  const key = (label: string) =>
    label
      .trim()
      .replace(/^\((.*)\)$/, '$1')
      .trim();
  let sameParts = original.parts.length === repaired.parts.length;
  const parts = repaired.parts.map((part) => {
    const label = key(part.label);
    const matches = original.parts.filter((old) => key(old.label) === label);
    if (
      !label ||
      matches.length !== 1 ||
      repaired.parts.filter((p) => key(p.label) === label).length !== 1 ||
      matches[0].content.type !== part.content.type
    ) {
      sameParts = false;
      return part;
    }
    const size = readAnswerSize(matches[0].content.handoutAnswerSize) ?? parent;
    return size ? { ...part, content: { ...part.content, handoutAnswerSize: size } } : part;
  });
  return { ...repaired, ...(sameParts && parent ? { handoutAnswerSize: parent } : {}), parts };
}

function repairIdentity(meta?: NotebookProblemImportDraft['sourceMeta']) {
  const raw = meta?.scaffoldIndex;
  const index = typeof raw === 'string' && raw.trim() ? Number(raw) : raw;
  const label = printedQuestionLabel(meta?.topLevelLabel);
  const structure = meta?.structure as { topLevelLabel?: unknown } | undefined;
  const nested = printedQuestionLabel(structure?.topLevelLabel);
  const conflict =
    (index != null && !Number.isFinite(index)) || (label && nested && label !== nested);
  return { index, label: label ?? nested, conflict };
}

// A repair batch can omit or reorder rows. Never use array position to
// associate an answer, size or code patch with a different question.
function matchRepairs(drafts: NotebookProblemImportDraft[], rows: unknown[]) {
  const matches = new Map<NotebookProblemImportDraft, Record<string, unknown> | null>();
  const originals = drafts.map((draft) => ({ draft, ...repairIdentity(draft.sourceMeta) }));
  for (const raw of rows) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const row = raw as Record<string, unknown>;
    if (row.draftId != null && typeof row.draftId !== 'string') continue;
    const id = row.draftId?.trim();
    const { index, label, conflict } = repairIdentity(
      row.sourceMeta as NotebookProblemImportDraft['sourceMeta'],
    );
    if (conflict) continue;
    const content = row.publicContent as Record<string, unknown> | undefined;
    const stem = content?.stem ?? content?.stemTemplate;
    const samePrompt = new Set(
      drafts.filter((draft) => {
        const old = draft.publicContent;
        return (
          typeof stem === 'string' &&
          stem.trim() &&
          (row.type ?? content?.type) === old.type &&
          stem === (old.type === 'fill_blank' ? old.stemTemplate : old.stem)
        );
      }),
    );
    const knownIndex = index != null && originals.some((old) => old.index === index);
    const knownLabel = label && originals.some((old) => old.label === label);
    if (!id && !knownIndex && !knownLabel && !samePrompt.size) continue;
    const candidates = originals.filter((old) => {
      if (old.conflict || (id && id !== old.draft.draftId)) return false;
      if (index != null && (knownIndex || old.index != null) && index !== old.index) return false;
      if (label && (knownLabel || old.label) && label !== old.label) return false;
      return !samePrompt.size || samePrompt.has(old.draft);
    });
    if (candidates.length !== 1) continue;
    const [{ draft }] = candidates;
    matches.set(draft, matches.has(draft) ? null : row);
  }
  return matches;
}

function promoteFunctionImplementationDraft(
  draft: NotebookProblemImportDraft,
): NotebookProblemImportDraft {
  if (
    draft.type !== 'short_answer' ||
    draft.publicContent.type !== 'short_answer' ||
    draft.grading.type !== 'short_answer'
  ) {
    return draft;
  }
  const solutionCode = draft.grading.referenceAnswer?.trim() || '';
  const asksForFunction =
    /(?:实现|完成|编写|implement|complete|write)\s*(?:一个|the|a)?\s*(?:Python\s*)?(?:函数|function)\b/i.test(
      draft.publicContent.stem,
    ) || /(?:实现|完成|编写)函数/.test(draft.publicContent.stem);
  const signature = solutionCode.match(
    /^\s*(def\s+[A-Za-z_]\w*\s*\([^\n]*?\)(?:\s*->\s*[^:\n]+)?\s*:)/m,
  )?.[1];
  if (!asksForFunction || !signature) return draft;

  return {
    ...draft,
    type: 'code',
    publicContent: {
      type: 'code',
      stem: draft.publicContent.stem,
      ...(readAnswerSize(draft.publicContent.handoutAnswerSize)
        ? { handoutAnswerSize: draft.publicContent.handoutAnswerSize }
        : {}),
      assets: draft.publicContent.assets,
      language: 'python',
      functionSignature: signature,
      starterCode: `${signature}\n    pass`,
      constraints: ['输入来自函数参数', '结果通过 return 返回', '不得使用 input、print 或文件读写'],
      publicTests: [],
      sampleIO: [],
      secretConfigPresent: true,
    },
    grading: {
      type: 'code',
      solutionCode,
      analysis: draft.grading.analysis || draft.grading.rubric,
      publishRequirementsMet: false,
    },
    secretJudge: {
      language: 'python',
      secretTests: [],
      timeoutMs: 5000,
    },
    sourceMeta: {
      ...draft.sourceMeta,
      promotedToCode: true,
      promotedFromType: 'short_answer',
    },
  };
}

export function promoteFunctionImplementationDrafts(
  drafts: NotebookProblemImportDraft[],
): NotebookProblemImportDraft[] {
  return drafts.map(promoteFunctionImplementationDraft);
}

export function mergeAnswerRepairDraft(
  original: NotebookProblemImportDraft,
  repaired: NotebookProblemImportDraft,
): NotebookProblemImportDraft {
  return {
    ...repaired,
    publicContent:
      original.draftId === repaired.draftId
        ? repairContent(original.publicContent, repaired.publicContent)
        : repaired.publicContent,
    draftId: original.draftId,
    notebookId: original.notebookId,
    title: original.title,
    status: original.status,
    source: original.source,
    points: original.points,
    tags: original.tags,
    difficulty: original.difficulty,
    sourceMeta: {
      ...repaired.sourceMeta,
      ...original.sourceMeta,
      answerSource: 'llm-solved',
      answerRepairAttempted: true,
    },
    validationErrors: removeMissingAnswerValidationErrors(repaired.validationErrors),
  };
}

function codeRepairDraftFromRaw(
  raw: unknown,
  original: NotebookProblemImportDraft,
): NotebookProblemImportDraft | null {
  if (
    original.type !== 'code' ||
    original.publicContent.type !== 'code' ||
    original.grading.type !== 'code'
  ) {
    return null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const publicPatch =
    record.publicContent && typeof record.publicContent === 'object'
      ? (record.publicContent as Record<string, unknown>)
      : {};
  const gradingPatch =
    record.grading && typeof record.grading === 'object'
      ? (record.grading as Record<string, unknown>)
      : {};
  const secretPatch =
    record.secretJudge && typeof record.secretJudge === 'object'
      ? (record.secretJudge as Record<string, unknown>)
      : {};
  const testsPatch =
    record.tests && typeof record.tests === 'object'
      ? (record.tests as Record<string, unknown>)
      : {};
  const publicTests = Array.isArray(publicPatch.publicTests)
    ? publicPatch.publicTests
    : Array.isArray(record.publicTests)
      ? record.publicTests
      : Array.isArray(testsPatch.public)
        ? testsPatch.public
        : original.publicContent.publicTests;
  const secretTests = Array.isArray(secretPatch.secretTests)
    ? secretPatch.secretTests
    : Array.isArray(record.secretTests)
      ? record.secretTests
      : Array.isArray(testsPatch.secret)
        ? testsPatch.secret
        : (original.secretJudge?.secretTests ?? []);
  const solutionCode =
    (typeof gradingPatch.solutionCode === 'string' && gradingPatch.solutionCode) ||
    (typeof gradingPatch.referenceAnswer === 'string' && gradingPatch.referenceAnswer) ||
    (typeof record.solutionCode === 'string' && record.solutionCode) ||
    (typeof record.referenceAnswer === 'string' && record.referenceAnswer) ||
    codeReferenceSolution(original);
  const functionSignature =
    (typeof publicPatch.functionSignature === 'string' && publicPatch.functionSignature) ||
    (typeof record.functionSignature === 'string' && record.functionSignature) ||
    original.publicContent.functionSignature;
  const starterCode =
    (typeof publicPatch.starterCode === 'string' && publicPatch.starterCode) ||
    (typeof record.starterCode === 'string' && record.starterCode) ||
    original.publicContent.starterCode;
  const statementSections = Array.isArray(publicPatch.statementSections)
    ? publicPatch.statementSections
    : Array.isArray(record.statementSections)
      ? record.statementSections
      : original.publicContent.statementSections;

  const merged = normalizeCandidateDraft(
    {
      ...original,
      publicContent: {
        ...original.publicContent,
        ...publicPatch,
        type: 'code',
        functionSignature,
        starterCode,
        statementSections,
        sampleIO: publicPatch.sampleIO ?? record.sampleIO ?? original.publicContent.sampleIO,
        contractVersion: 'syntara.problem.v1',
        statementFormat: 'syntara-markdown-v1',
        taskKind: 'implementation',
        responseKind: 'code_submission',
        runnerAdapter: 'python-unittest',
        publicTests,
        publicTestCode:
          publicPatch.publicTestCode ??
          record.publicTestCode ??
          original.publicContent.publicTestCode,
        secretConfigPresent: true,
      },
      grading: {
        ...original.grading,
        ...gradingPatch,
        type: 'code',
        graderKind: 'code_runner',
        solutionCode,
        publishRequirementsMet: false,
      },
      secretJudge: {
        ...original.secretJudge,
        ...secretPatch,
        language: 'python',
        runnerAdapter: 'python-unittest',
        secretTests,
        secretTestCode:
          secretPatch.secretTestCode ??
          record.secretTestCode ??
          original.secretJudge?.secretTestCode,
        timeoutMs: original.secretJudge?.timeoutMs ?? 5000,
      },
      validationErrors: withoutCodeReadinessErrors(original.validationErrors),
    },
    original.source,
  );
  return merged.type === 'code'
    ? { ...merged, publicContent: repairContent(original.publicContent, merged.publicContent) }
    : null;
}

export async function ensureImportedDraftAnswers(args: {
  drafts: NotebookProblemImportDraft[];
  model?: LanguageModel;
  language: 'zh-CN' | 'en-US';
}): Promise<{ drafts: NotebookProblemImportDraft[]; usage: ImportUsageSummary | null }> {
  // 先把拆散/挤在一起的小问整理成大题，切出来的小问答案由下面一起补
  const restructured = restructureMultipartDrafts(args.drafts);
  const choiceResult = await solveMissingChoiceAnswersWithLLM({
    ...args,
    drafts: restructured.drafts,
  });
  let drafts = choiceResult.drafts;
  const candidates = drafts.filter(
    (draft) => draft.type !== 'code' && !draftHasCompleteAnswer(draft),
  );
  if (!args.model || candidates.length === 0) {
    return { drafts, usage: choiceResult.usage };
  }

  const prompt =
    args.language === 'zh-CN'
      ? `补全下面这些题目的标准答案。只返回与输入顺序一致的完整题目 draft JSON 数组，不要 markdown。

要求：
- 独立解题，不得使用学生手写、圈选、得分或阅卷批注作为答案来源。
- 保持原题考点和大致难度；若当前题型不能稳定判分，可改成等价的受支持题型。
- 保持原题的作答方式与认知要求；只有原交互无法稳定展示或评分时才改成其他题型。
- 每题必须给出对应 grading：choice 给 correctOptionIds；calculation 给 referenceAnswer 和 acceptedForms；short_answer 给 referenceAnswer；proof 给 referenceProof；fill_blank 的每个 blank 给 acceptedAnswers。
- short_answer 和 proof 必须给 rubricCriteria=[{id,description,points}]，每项是可独立核验的得分点，points 总和必须等于题目 points；不能只给一段笼统 rubric。
- fill_blank 必须为每个空格选择 answerKind 与 matcher；数值空格使用 numeric_tolerance，并在需要时给 tolerance。
- fill_blank 的 acceptedAnswers 只能包含可直接接受的学生答案，不能混入 JSON 字段名、标点碎片、序列化辅助表达式或解释文字。
- multipart 大题：保留共享题干和每个小问的 label/题型，在 grading.parts 里按 label 为每一问分别给出上面对应题型的答案；不要把小问合并成一段，也不要拆成多道题。
- 保留 draftId、完整题干、选项、sourceMeta 和来源定位。不要要求老师确认。

待补全题目：
${JSON.stringify(candidates)}`
      : `Complete the reference answers for these problems. Return a strict JSON array of complete problem drafts in the same order, without markdown.

Requirements:
- Solve independently. Student handwriting, marked choices, scores, and grader comments are not answer sources.
- Preserve the assessed objective and approximate difficulty. You may choose an equivalent supported type when the current type cannot be graded reliably.
- Preserve the original response demand and cognitive load; change the delivery type only when the original interaction cannot be rendered or graded reliably.
- Every grading object must contain its gradable answer: correctOptionIds for choice, referenceAnswer and acceptedForms for calculation, referenceAnswer for short_answer, referenceProof for proof, and acceptedAnswers for every fill_blank blank.
- short_answer and proof require rubricCriteria=[{id,description,points}] with independently verifiable criteria whose points sum exactly to the problem points; a single vague rubric paragraph is insufficient.
- Every fill_blank blank requires an answerKind and matcher. Use numeric_tolerance for numeric blanks and include tolerance when needed.
- fill_blank acceptedAnswers must contain only answers a student may enter, never JSON keys, punctuation fragments, serialization helper expressions, or explanations.
- multipart: keep the shared stem and each part's label/type, and give every part its own type-appropriate answer in grading.parts (matched by label). Never merge parts into one text or split them into separate problems.
- Preserve draftId, complete prompt, options, sourceMeta, and source location. Do not request teacher confirmation.

Drafts:
${JSON.stringify(candidates)}`;

  let result: Awaited<ReturnType<typeof callLLM>>;
  try {
    result = await callLLM(
      {
        model: args.model,
        system:
          args.language === 'zh-CN'
            ? '你是运行在 Syntara 题库中的科目无关评测编译器，不是聊天助手。独立解题，并只输出机器可解析 JSON。'
            : 'You are the subject-agnostic assessment compiler inside Syntara, not a chat assistant. Solve independently and output machine-readable JSON only.',
        prompt: prompt.slice(0, 30000),
        maxOutputTokens: 16000,
      },
      'problem-bank-import-answer-repair',
    );
  } catch {
    return { drafts, usage: choiceResult.usage };
  }

  let repairedRaw: unknown[] = [];
  try {
    repairedRaw = parseProblemDraftArrayFromLLMText(result.text);
  } catch {
    repairedRaw = [];
  }
  const repairs = matchRepairs(candidates, repairedRaw);
  drafts = drafts.map((draft) => {
    const patch = repairs.get(draft);
    if (!patch) return draft;
    const repaired = normalizeCandidateDraft({ ...patch, draftId: draft.draftId }, draft.source);
    if (!draftHasCompleteAnswer(repaired)) return draft;
    return mergeAnswerRepairDraft(draft, repaired);
  });

  return {
    drafts,
    usage: mergeImportUsage(choiceResult.usage, usageFromLLMResult(args.model, result)),
  };
}

async function annotateCodeDraftVerification(
  drafts: NotebookProblemImportDraft[],
): Promise<NotebookProblemImportDraft[]> {
  return Promise.all(
    drafts.map(async (draft) => {
      if (draft.type !== 'code') return draft;
      const verification = await verifyNotebookCodeDraftReferenceAnswer(draft);
      return {
        ...draft,
        status: verification.passed ? draft.status : 'draft',
        grading:
          draft.grading.type === 'code'
            ? { ...draft.grading, publishRequirementsMet: verification.passed }
            : draft.grading,
        sourceMeta: {
          ...draft.sourceMeta,
          codeVerification: {
            passed: verification.passed,
            publicTestCount: verification.publicTestCount,
            secretTestCount: verification.secretTestCount,
            checkedBy: 'python-runner',
            exampleCount:
              draft.publicContent.type === 'code' ? draft.publicContent.sampleIO.length : 0,
          },
        },
        validationErrors: Array.from(
          new Set([...withoutCodeReadinessErrors(draft.validationErrors), ...verification.errors]),
        ),
      } as NotebookProblemImportDraft;
    }),
  );
}

async function repairGeneratedStructure(args: {
  drafts: NotebookProblemImportDraft[];
  model?: LanguageModel;
  language: 'zh-CN' | 'en-US';
}): Promise<{ drafts: NotebookProblemImportDraft[]; usage: ImportUsageSummary | null }> {
  const drafts = await Promise.all(
    args.drafts.map((draft) => verifyCodeBlankDraft(normalizeDraftMathFields(draft))),
  );
  const isStructureError = (error: string) =>
    /^(题面结构：|代码填空校验：|填空题.*blank|题面包含未闭合)/.test(error);
  const failed = drafts.filter((draft) => draft.validationErrors.some(isStructureError));
  if (!args.model || !failed.length) return { drafts, usage: null };
  try {
    const result = await callLLM(
      {
        model: args.model,
        system:
          'Repair assessment document structure. Return a strict JSON array of {draftId, publicContent, grading}. Preserve the problem, language, identifiers, difficulty and intended answers. Never change the task to make validation pass.',
        prompt: `Fix every reported structural error. Keep entire tables in one Markdown table with matching column counts. Put each {{blank_id}} inside its original cell or complete language-tagged code fence. Preserve all newlines and Python indentation. Code completion blanks use code_token; every public blank and grading blank must match exactly. Substituting accepted answers into Python code must produce syntactically valid complete code. Preserve unrelated fields.\n${JSON.stringify(failed.map((draft) => ({ draftId: draft.draftId, publicContent: draft.publicContent, grading: draft.grading, errors: draft.validationErrors.filter(isStructureError) })))}`,
        maxOutputTokens: 16000,
      },
      'problem-bank-structure-repair',
    );
    const patches = matchRepairs(failed, parseProblemDraftArrayFromLLMText(result.text));
    const repaired = drafts.map((draft): NotebookProblemImportDraft => {
      const patch = patches.get(draft);
      if (!patch) return draft;
      const candidate = normalizeCandidateDraft(
        {
          ...draft,
          publicContent: patch.publicContent ?? draft.publicContent,
          grading: patch.grading ?? draft.grading,
          validationErrors: draft.validationErrors.filter((error) => !isStructureError(error)),
        },
        draft.source,
      );
      return candidate.type === draft.type && candidate.draftId === draft.draftId
        ? {
            ...candidate,
            publicContent: repairContent(draft.publicContent, candidate.publicContent),
            draftId: draft.draftId,
            sourceMeta: { ...draft.sourceMeta, structureRepairAttempted: true },
          }
        : draft;
    });
    return {
      drafts: await Promise.all(repaired.map(verifyCodeBlankDraft)),
      usage: usageFromLLMResult(args.model, result),
    };
  } catch {
    return { drafts, usage: null };
  }
}

export async function ensureImportedCodeDraftsJudgeReady(args: {
  drafts: NotebookProblemImportDraft[];
  model?: LanguageModel;
  language: 'zh-CN' | 'en-US';
  repairAttempt?: number;
}): Promise<{ drafts: NotebookProblemImportDraft[]; usage: ImportUsageSummary | null }> {
  const structure = await repairGeneratedStructure(args);
  let drafts = await annotateCodeDraftVerification(
    await verifyImportedTableDrafts(promoteFunctionImplementationDrafts(structure.drafts)),
  );
  const failedCodeDrafts = drafts.filter(
    (draft) =>
      draft.type === 'code' &&
      (draft.sourceMeta.codeVerification as { passed?: unknown } | undefined)?.passed !== true,
  );
  if (!args.model || failedCodeDrafts.length === 0) return { drafts, usage: structure.usage };

  const prompt =
    args.language === 'zh-CN'
      ? `修复下面这些代码题，使它们符合平台判题契约。只返回严格 JSON 数组，不要 markdown。

返回最小补丁格式：
[{"draftId":"original draftId","starterCode":"complete student scaffold with imports","solutionCode":"complete reference module","publicTestCode":"import unittest ... complete test source importing from submission","secretTestCode":"import unittest ... complete hidden test source importing from submission","statementSections":[...],"sampleIO":[{"input":"target_function(argument)","output":"Python repr of result","explanation":"why"}]}]

平台契约：
- code 支持函数和 class 实现，包括在函数内部使用 regex。AI 必须一起生成完整的 publicContent.starterCode（必要 imports、接口和 docstring）、grading.solutionCode、publicContent.publicTestCode 和 secretJudge.secretTestCode。后两项是完整 Python unittest 文件字符串；公开至少 2 个 test_ 方法，隐藏至少 3 个，覆盖正常、边界和错误实现。平台将完整提交保存为 submission.py；AI 在测试中写 import unittest 和 from submission import 题目接口名，接口名必须与初始代码及参考实现一致。需要 re/typing 时 AI 在使用它们的文件中导入。不要生成 expression/expected 测试数组，不要生成 pytest，不依赖第三方包。测试可实例化对象、检查状态、异常和返回值；禁止空测试、skip 或 expectedFailure。参考实现必须通过所有测试，初始空实现必须被测试拒绝。
- 读文件、写文件和 input() 用 publicContent.files / secretJudge.files / publicContent.stdin 保留原题接口，测试里打开文件或替换 input；只有 print 判分需要改成 return 或在测试里捕获输出。
- starterCode 必须包含参数与返回类型注解、完整 docstring 和 pass；题面必须使用 LeetCode 式 statementSections，覆盖描述、要求、接口、示例和约束。
- 测试覆盖普通情况、边界情况和容易写错的情况；public 与 secret 不重复。
- publicContent.sampleIO 必须有至少 2 个示例：input 是可直接对参考实现执行的单行 Python 表达式（不是自然语言、JSON 参数对象或 >>> 提示符），output 是结果的 Python repr，explanation 解释行为。覆盖正常和边界情况，保留原题示例；不得复制隐藏测试到公开示例。平台会逐个执行示例，结果必须匹配。
- 修复后的 solutionCode 必须能通过你返回的全部测试。
- 如果运行错误显示参考实现符合题意而 expected 写错，应修正 testcase；如果实现不符合题意，应修正 solutionCode。不得为了让测试通过而改变考点。
- 保留 draftId、原语言、核心考点和大致难度；不要要求老师确认。

待修复题目与运行错误：
${JSON.stringify(
  failedCodeDrafts.map((draft) => ({
    draft,
    errors: draft.validationErrors,
  })),
)}`
      : `Repair these code problems so they satisfy the platform judging contract. Return a strict JSON array only.

Return minimal patches:
[{"draftId":"original draftId","starterCode":"complete student scaffold with imports","solutionCode":"complete reference module","publicTestCode":"import unittest ... complete test source importing from submission","secretTestCode":"import unittest ... complete hidden test source importing from submission","statementSections":[...],"sampleIO":[{"input":"target_function(argument)","output":"Python repr of result","explanation":"why"}]}]

Contract:
- Code supports function and class implementations, including regex used inside functions. Generate publicContent.starterCode (imports, interface, docstrings), grading.solutionCode, publicContent.publicTestCode and secretJudge.secretTestCode together. Both test fields are complete Python unittest source strings with at least 2 public and 3 secret test_ methods. The platform saves the complete submission as submission.py. AI writes import unittest and from submission import the_interface_name in tests, matching starter and solution interfaces; AI includes re/typing imports in each file that uses them. Test object state, method sequences, exceptions and return values. Do not generate expression/expected arrays, pytest, third-party dependencies, empty tests, skips or expected failures. The reference must pass all tests; tests must reject the unimplemented starter. Cover valid, invalid and boundary examples.
- Keep file I/O and input() via publicContent.files / secretJudge.files / publicContent.stdin; tests open the files or patch input. Only print-based grading must become a return value or captured output in tests.
- starterCode must contain annotated parameter and return types, a complete docstring, and pass. Use LeetCode-style statementSections for overview, requirements, interface, examples, and constraints.
- Cover normal, boundary, and plausible wrong-answer cases. Public and secret tests must not duplicate each other.
- Provide at least two sampleIO examples: input is a self-contained Python expression evaluated against the reference module (no >>> prefix or prose); output is its expected Python repr; explanation describes the behavior. Include normal and boundary inputs, preserve source examples, and never expose secret tests. All displayed examples are executed and must match.
- The returned solutionCode must pass every returned test.
- If runner evidence shows the implementation matches the prompt but an expected value is wrong, fix the testcase; if the implementation violates the prompt, fix solutionCode. Never change the assessed objective merely to make tests pass.
- Preserve draftId, source language, core objective, and approximate difficulty. No teacher confirmation is required.

Drafts and runner errors:
${JSON.stringify(
  failedCodeDrafts.map((draft) => ({
    draft,
    errors: draft.validationErrors,
  })),
)}`;

  let result: Awaited<ReturnType<typeof callLLM>>;
  try {
    result = await callLLM(
      {
        model: args.model,
        system:
          args.language === 'zh-CN'
            ? '你是运行在 Syntara 题库中的评测编译器和严谨的 Python 出题人，不是聊天助手。只输出机器可解析 JSON。'
            : 'You are the assessment compiler inside Syntara and a rigorous Python problem author, not a chat assistant. Output machine-readable JSON only.',
        prompt: prompt.slice(0, 30000),
        maxOutputTokens: 16000,
      },
      'problem-bank-import-code-repair',
    );
  } catch {
    return { drafts, usage: structure.usage };
  }

  let repairedRaw: unknown[] = [];
  try {
    repairedRaw = parseProblemDraftArrayFromLLMText(result.text);
  } catch {
    repairedRaw = [];
  }
  const repairs = matchRepairs(failedCodeDrafts, repairedRaw);
  drafts = drafts.map((draft) => {
    const patch = repairs.get(draft);
    if (!patch) return draft;
    const repaired = codeRepairDraftFromRaw(patch, draft);
    if (!repaired) return draft;
    return {
      ...repaired,
      draftId: draft.draftId,
      notebookId: draft.notebookId,
      source: draft.source,
      sourceMeta: {
        ...draft.sourceMeta,
        ...repaired.sourceMeta,
        codeRepairAttempted: true,
      },
    };
  });

  const verifiedDrafts = await annotateCodeDraftVerification(drafts);
  const usage = mergeImportUsage(structure.usage, usageFromLLMResult(args.model, result));
  const stillFailing = verifiedDrafts.some(
    (draft) =>
      draft.type === 'code' &&
      (draft.sourceMeta.codeVerification as { passed?: unknown } | undefined)?.passed !== true,
  );
  if (!stillFailing || (args.repairAttempt ?? 0) >= 1) {
    return { drafts: verifiedDrafts, usage };
  }
  const retry = await ensureImportedCodeDraftsJudgeReady({
    drafts: verifiedDrafts,
    model: args.model,
    language: args.language,
    repairAttempt: (args.repairAttempt ?? 0) + 1,
  });
  return {
    drafts: retry.drafts,
    usage: mergeImportUsage(usage, retry.usage),
  };
}

function enrichFileDraftSourceMeta(
  draft: NotebookProblemImportDraft,
  structureItem: ProblemStructureItem | undefined,
): NotebookProblemImportDraft {
  if (!structureItem) return { ...draft, notebookId: null };
  const structurePoints = resolveStructureItemPoints(structureItem);
  return {
    ...draft,
    notebookId: null,
    points: structurePoints ?? draft.points,
    sourceMeta: {
      ...draft.sourceMeta,
      scaffoldIndex: structureItem.index,
      topLevelLabel: structureItem.topLevelLabel,
      marks: structurePoints,
      partMarks: Object.fromEntries(
        structureItem.subparts
          .filter((part) => typeof part.points === 'number')
          .map((part) => [part.label.replace(/^\((.*)\)$/, '$1'), part.points]),
      ),
      visualRefs: structureItem.visualRefs,
      pageStart: structureItem.pageStart,
      pageEnd: structureItem.pageEnd,
      sourceAnchors: structureItem.sourceAnchors,
      structureConfidence: structureItem.confidence,
    },
  };
}

export function resolveStructureItemPoints(
  structureItem: ProblemStructureItem,
): number | undefined {
  if (typeof structureItem.points === 'number') return structureItem.points;
  if (
    structureItem.subparts.length > 0 &&
    structureItem.subparts.every((subpart) => typeof subpart.points === 'number')
  ) {
    return structureItem.subparts.reduce((total, subpart) => total + (subpart.points ?? 0), 0);
  }
  return undefined;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (nextIndex < items.length) {
        const index = nextIndex;
        nextIndex += 1;
        results[index] = await mapper(items[index]!, index);
      }
    }),
  );
  return results;
}

export async function solveMissingChoiceAnswersWithLLM(args: {
  drafts: NotebookProblemImportDraft[];
  model?: LanguageModel;
  language: 'zh-CN' | 'en-US';
}): Promise<{ drafts: NotebookProblemImportDraft[]; usage: ImportUsageSummary | null }> {
  if (!args.model) return { drafts: args.drafts, usage: null };
  const candidates = args.drafts.filter(isMissingChoiceAnswerDraft);
  if (candidates.length === 0) return { drafts: args.drafts, usage: null };

  const prompt =
    args.language === 'zh-CN'
      ? `请解答下面这些选择题，并返回严格 JSON，不要 markdown。
返回格式：
[
  {
    "draftId": "原 draftId",
    "correctOptionIds": ["A"],
    "analysis": "简短说明为什么选择这些选项",
    "confidence": 0.0 到 1.0
  }
]
要求：
- 必须只使用题干和选项中已有的信息作答。
- 如果是多选题，可以返回多个选项 id。
- 如果缺少图、表、front page、Diagram、Table 等关键上下文，无法可靠解答，则不要返回该题的答案。
- 不要为了满足格式而猜测。

题目：
${JSON.stringify(
  candidates.map((draft) => ({
    draftId: draft.draftId,
    title: draft.title,
    stem: draft.publicContent.type === 'choice' ? draft.publicContent.stem : '',
    selectionMode:
      draft.publicContent.type === 'choice' ? draft.publicContent.selectionMode : 'single',
    options:
      draft.publicContent.type === 'choice'
        ? draft.publicContent.options.map((option) => ({
            id: option.id,
            label: option.label,
          }))
        : [],
  })),
)}`.slice(0, 24000)
      : `Solve the following multiple-choice questions and return strict JSON only.
Return shape:
[
  {
    "draftId": "original draftId",
    "correctOptionIds": ["A"],
    "analysis": "brief reason for the selected option ids",
    "confidence": 0.0 to 1.0
  }
]
Rules:
- Use only the information already present in the stem and options.
- Return multiple option ids for multiple-select questions when appropriate.
- If critical context is missing, such as a table, diagram, front page, or referenced visual, do not return an answer for that question.
- Do not guess just to satisfy the schema.

Questions:
${JSON.stringify(
  candidates.map((draft) => ({
    draftId: draft.draftId,
    title: draft.title,
    stem: draft.publicContent.type === 'choice' ? draft.publicContent.stem : '',
    selectionMode:
      draft.publicContent.type === 'choice' ? draft.publicContent.selectionMode : 'single',
    options:
      draft.publicContent.type === 'choice'
        ? draft.publicContent.options.map((option) => ({
            id: option.id,
            label: option.label,
          }))
        : [],
  })),
)}`.slice(0, 24000);

  let result: Awaited<ReturnType<typeof callLLM>>;
  try {
    result = await callLLM(
      {
        model: args.model,
        system:
          args.language === 'zh-CN'
            ? '你是严谨的大学数学/计算机课程 Agent。你的任务是解选择题并返回机器可解析 JSON。'
            : 'You are a rigorous university math/computer-science Agent. Solve multiple-choice questions and return machine-readable JSON.',
        prompt,
      },
      'problem-bank-import-answer-solve',
    );
  } catch {
    return { drafts: args.drafts, usage: null };
  }

  let answers: ReturnType<typeof parseChoiceAnswerResults>;
  try {
    answers = parseChoiceAnswerResults(result.text);
  } catch {
    answers = [];
  }
  if (answers.length === 0) {
    const inputTokens = result.usage.inputTokens ?? 0;
    const outputTokens = result.usage.outputTokens ?? 0;
    const cachedInputTokens = result.usage.cachedInputTokens ?? 0;
    return {
      drafts: args.drafts,
      usage: llmUsageFromResult({
        model: args.model,
        inputTokens,
        outputTokens,
        cachedInputTokens,
      }),
    };
  }

  const answerByDraftId = new Map(answers.map((answer) => [answer.draftId, answer]));
  const solvedDrafts = args.drafts.map((draft) => {
    if (
      draft.type !== 'choice' ||
      draft.publicContent.type !== 'choice' ||
      draft.grading.type !== 'choice'
    ) {
      return draft;
    }
    const answer = answerByDraftId.get(draft.draftId);
    if (!answer) return draft;
    const validOptionIds = new Set(draft.publicContent.options.map((option) => option.id));
    const correctOptionIds = answer.correctOptionIds.filter((optionId) =>
      validOptionIds.has(optionId),
    );
    if (correctOptionIds.length === 0) return draft;
    return normalizeDraftMathFields({
      ...draft,
      publicContent: {
        ...draft.publicContent,
        selectionMode: correctOptionIds.length > 1 ? 'multiple' : draft.publicContent.selectionMode,
      },
      grading: {
        ...draft.grading,
        correctOptionIds,
        analysis: answer.analysis ? normalizeMathMarkdown(answer.analysis) : draft.grading.analysis,
      },
      sourceMeta: {
        ...draft.sourceMeta,
        answerSource: 'llm-solved',
        answerConfidence: answer.confidence ?? null,
      },
      validationErrors: removeMissingAnswerValidationErrors(draft.validationErrors),
    });
  });

  const inputTokens = result.usage.inputTokens ?? 0;
  const outputTokens = result.usage.outputTokens ?? 0;
  const cachedInputTokens = result.usage.cachedInputTokens ?? 0;
  return {
    drafts: solvedDrafts,
    usage: llmUsageFromResult({
      model: args.model,
      inputTokens,
      outputTokens,
      cachedInputTokens,
    }),
  };
}

export async function llmExtractProblemDrafts(args: {
  text: string;
  source: NotebookProblemSource;
  model: LanguageModel;
  language: 'zh-CN' | 'en-US';
}): Promise<{
  drafts: NotebookProblemImportDraft[];
  usage: {
    inputTokens: number;
    outputTokens: number;
    cachedInputTokens: number;
    estimatedCostCredits: number | null;
  } | null;
}> {
  const system = buildProblemImportSystemPrompt(args.language);

  const prompt = `${args.language === 'zh-CN' ? '来源类型' : 'Source'}: ${args.source}

${args.language === 'zh-CN' ? '原始材料' : 'Raw material'}:
${args.text}`.slice(0, 24000);

  const result = await callLLM(
    {
      model: args.model,
      system,
      prompt,
      maxOutputTokens: 16000,
    },
    'problem-bank-import-preview',
  );
  const parsed = parseProblemDraftArrayFromLLMText(result.text);
  const inputTokens = result.usage.inputTokens ?? 0;
  const outputTokens = result.usage.outputTokens ?? 0;
  const cachedInputTokens = result.usage.cachedInputTokens ?? 0;
  const drafts = parsed.map((item) => normalizeCandidateDraft(item, args.source));
  const answerResult = await ensureImportedDraftAnswers({
    drafts,
    model: args.model,
    language: args.language,
  });
  const codeResult = await ensureImportedCodeDraftsJudgeReady({
    drafts: answerResult.drafts,
    model: args.model,
    language: args.language,
  });
  return {
    drafts: codeResult.drafts,
    usage: mergeImportUsage(
      llmUsageFromResult({
        model: args.model,
        inputTokens,
        outputTokens,
        cachedInputTokens,
      }),
      mergeImportUsage(answerResult.usage, codeResult.usage),
    ),
  };
}

/** Match before normalizing. A repeated question can mask a missing one
 * even when the array length is correct. Positional guessing also pairs
 * the wrong page, mark value or figure with a reordered answer. */
export function alignExamBatch(raw: unknown[], outline: ProblemStructureItem[]) {
  if (raw.length !== outline.length)
    throw new Error('Expected ' + outline.length + ' drafts, received ' + raw.length);
  const expected = new Set(outline.map((item) => item.index));
  const byIndex = new Map<number, unknown>();
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('Expected an exam draft object.');
    }
    let id = (item as { sourceMeta?: { scaffoldIndex?: unknown } }).sourceMeta?.scaffoldIndex;
    if (id == null && outline.length === 1) {
      if (!Object.keys(item).some((key) => key !== 'sourceMeta')) {
        throw new Error('Expected a nonempty exam draft.');
      }
      id = outline[0].index;
    }
    if (typeof id !== 'number' || !expected.has(id) || byIndex.has(id))
      throw new Error('Each outline index must occur exactly once in sourceMeta.scaffoldIndex.');
    byIndex.set(id, item);
  }
  return outline.map((item) => {
    const draft = byIndex.get(item.index);
    if (item.subparts.length > 1) {
      const parts = (draft as { publicContent?: { parts?: unknown } } | undefined)?.publicContent
        ?.parts;
      const label = (s: unknown) =>
        String(s ?? '')
          .trim()
          .replace(/^\((.*)\)$/, '$1')
          .trim();
      if (
        !Array.isArray(parts) ||
        parts.length !== item.subparts.length ||
        item.subparts.some((sub, i) => label(sub.label) !== label(parts[i]?.label))
      ) {
        throw new Error(
          'Check the number, order and labels of all subparts at index ' + item.index,
        );
      }
    }
    return draft;
  });
}

export async function llmExtractProblemDraftsFromOpenAIFile(args: {
  fileId: string;
  fileName: string;
  mimeType: string;
  source: NotebookProblemSource;
  model: LanguageModel;
  language: 'zh-CN' | 'en-US';
}): Promise<{
  drafts: NotebookProblemImportDraft[];
  usage: ImportUsageSummary | null;
}> {
  const examVisuals =
    args.language === 'zh-CN'
      ? '按 PDF 的物理页从 1 计数，不用页脚页码。同题的续页、代码、表格续行和图例要合并。分组总分写在对应的题干中，只在原题明确标注小问分值时填写 subparts 的 points，不要把评分权重当作原卷分值。圈选、手写、批注或参考解答不得进入学生题面。选择题以题内单选或多选标记为准，与总说明冲突就在 validationErrors 提醒老师。作图、证明和反思题保留原作答要求。改变对象的代码要测试调用后的对象状态。原题考查学生自行设计 doctest 或输入输出示例时，在该代码题的 publicContent 设置 assessExamples 为 true。保留验证器需要的样例，但题干和初始代码中不得增加可直接照抄的示例或结果。对于必须看到的原图，在目录 visualRefs 中注明，在对应草稿 sourceMeta.figureCrops 填 [{"page":2,"box":[100,200,800,550],"part":"b"}]。box 为相对于整张有向页面从左上起算的左、上、右、下整数千分比。共享图省略 part，独用图须与小问 label 精确一致。只在原卷明确列分时记录小问的 points，评分权重不能替代卷面分数。保留坐标、图例和全部选项，排除答案、邻题、个人信息。不要输出图片或网址，不能安全定位时留空并提醒老师。无原图依赖时两个数组都留空。'
      : 'Count physical PDF pages from 1, ignoring printed footers. Merge continuations, including table rows, code and legends. Keep grouped marks in the corresponding prompt. Only populate subpart points for explicitly printed marks. Never infer printed marks from grading weights. Keep markings, answer keys and personal data out of student prompts. Follow item-level choice instructions and flag conflicts with general instructions in validationErrors. Preserve drawing, derivation and reflection tasks. Test post-call object state when mutation is required. When students must devise their own doctest or examples, set publicContent.assessExamples to true on that code item. Keep the validation samples but do not add worked examples to its prompt or starter. For necessary original figures, list visualRefs in the outline and give sourceMeta.figureCrops on the corresponding draft, e.g. [{"page":2,"box":[100,200,800,550],"part":"b"}]. Use integer left, top, right, bottom coordinates in thousandths of the displayed page from the upper left. Omit part for shared figures or give the exact part label. Only set outline subpart points when the paper prints them. Do not substitute rubric weights. Include axes, legends and all options. Exclude answers, neighbouring tasks and personal information. Never invent image URLs or output image data. Leave the crops empty and flag uncertainty if a safe crop is impossible. Leave both arrays empty for questions without required figures.';
  const system = buildProblemImportSystemPrompt(args.language) + '\n' + examVisuals;
  const structureInstruction =
    args.language === 'zh-CN'
      ? `请通读附件的每一页，但本轮只生成题目结构目录，不要解题。返回严格 JSON 对象，不要 markdown。
必须区分印刷的原始题面与学生手写答案、圈选气泡、阅卷批注、得分和评分反馈。后五者都不是题目。封面、参考页、答题卡和空白页必须放入 nonProblemRegions。
一个顶层题号建立一个条目；(a)(b)/(i)(ii) 等小问全部放进该条目的 subparts，problemTypeHint 写 multipart。只有小问超过 12 个（如长表格逐行作答）才拆成多个 topLevelProblems 条目，并携带原题号与行号。仔细识别原题能力和适合平台交付的题型。
JSON 格式：
{
  "sourceSummary": "...",
  "nonProblemRegions": [{"kind":"cover|instructions|additional_work|blank|header_footer|other","pageNumbers":[1],"reason":"..."}],
  "sharedContexts": [{"id":"...","title":"...","pageNumbers":[1],"summary":"..."}],
  "topLevelProblems": [{"index":1,"topLevelLabel":"1","title":"...","points":3,"problemTypeHint":"choice|proof|calculation|short_answer|code|fill_blank|multipart|table|unknown","pageStart":2,"pageEnd":2,"sourceAnchors":[{"pageNumber":2,"textQuote":"...","role":"problem"}],"subparts":[],"contextBlocks":[],"visualRefs":[],"confidence":0.9}],
  "warnings": [],
  "generatedBy": "llm"
}`
      : `Read every page of the attached file, but in this pass create only a structural problem index; do not solve anything. Return one strict JSON object without markdown.
Separate printed source questions from student handwriting, marked bubbles, grader annotations, scores, and grading feedback. The latter are not problems. Put covers, reference sheets, answer sheets, and blank pages in nonProblemRegions.
Create one item per top-level number; put every (a)(b)/(i)(ii) part into that item's subparts and set problemTypeHint to multipart. Only when there are more than 12 parts (e.g. a long table answered row by row) split into several topLevelProblems items carrying the original number and row label. Identify both the source capability and the best supported delivery type.
Record the printed total points for every problem as points. Return: {"sourceSummary":"...","nonProblemRegions":[{"kind":"cover|instructions|additional_work|blank|header_footer|other","pageNumbers":[1],"reason":"..."}],"sharedContexts":[],"topLevelProblems":[{"index":1,"topLevelLabel":"1","title":"...","points":3,"problemTypeHint":"choice|proof|calculation|short_answer|code|fill_blank|multipart|table|unknown","pageStart":2,"pageEnd":2,"sourceAnchors":[{"pageNumber":2,"textQuote":"...","role":"problem"}],"subparts":[],"contextBlocks":[],"visualRefs":[],"confidence":0.9}],"warnings":[],"generatedBy":"llm"}`;
  const structureResult = await callLLM(
    {
      model: args.model,
      system:
        args.language === 'zh-CN'
          ? '你是严谨的试卷结构分析器，只输出机器可解析的 JSON。'
          : 'You are a rigorous exam structure analyzer. Output machine-readable JSON only.',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: structureInstruction + '\n' + examVisuals },
            {
              type: 'file',
              data: args.fileId,
              mediaType: args.mimeType,
              filename: args.fileName,
            },
          ],
        },
      ],
      maxOutputTokens: 10000,
    },
    'problem-bank-import-openai-file-structure',
  );
  // JSON repair can close a partial array and silently drop the rest of the paper.
  const truncatedMessage =
    args.language === 'zh-CN'
      ? 'PDF 题目识别结果因长度限制被截断，请拆分文件后重试。'
      : 'The PDF extraction was truncated at the output limit. Please split the file and retry.';
  if (structureResult.finishReason === 'length') throw new Error(truncatedMessage);
  let usage = usageFromLLMResult(args.model, structureResult);
  const structurePlan = parseOpenAIFileStructurePlan(structureResult.text);

  // A malformed structure response should not make ordinary, short documents unimportable.
  // Fall back to the former single pass, while retaining the answer-complete contract.
  if (!structurePlan || structurePlan.topLevelProblems.length === 0) {
    const fallbackInstruction =
      args.language === 'zh-CN'
        ? '请直接阅读附加的原始文件，识别全部印刷题目，独立解出每题并为每道题生成可判分的标准答案。忽略学生手写和阅卷批注。返回严格 JSON 数组，题目不归入任何笔记本。'
        : 'Read the original file, extract every printed problem, independently solve each one, and generate a gradable reference answer for every problem. Ignore student handwriting and grader annotations. Return a strict JSON array without notebook assignment.';
    const fallbackResult = await callLLM(
      {
        model: args.model,
        system,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: fallbackInstruction },
              {
                type: 'file',
                data: args.fileId,
                mediaType: args.mimeType,
                filename: args.fileName,
              },
            ],
          },
        ],
        maxOutputTokens: 32000,
      },
      'problem-bank-import-openai-file-fallback',
    );
    if (fallbackResult.finishReason === 'length') throw new Error(truncatedMessage);
    usage = mergeImportUsage(usage, usageFromLLMResult(args.model, fallbackResult));
    const fallbackDrafts = parseProblemDraftArrayFromLLMText(fallbackResult.text).map((item) => ({
      ...normalizeCandidateDraft(item, args.source),
      notebookId: null,
    }));
    const fallbackAnswers = await ensureImportedDraftAnswers({
      drafts: fallbackDrafts,
      model: args.model,
      language: args.language,
    });
    const fallbackCodeResult = await ensureImportedCodeDraftsJudgeReady({
      drafts: fallbackAnswers.drafts,
      model: args.model,
      language: args.language,
    });
    return {
      drafts: fallbackCodeResult.drafts.map((draft) => ({ ...draft, notebookId: null })),
      usage: mergeImportUsage(
        usage,
        mergeImportUsage(fallbackAnswers.usage, fallbackCodeResult.usage),
      ),
    };
  }

  const outline = structurePlan.topLevelProblems;
  if (new Set(outline.map((item) => item.index)).size !== outline.length)
    throw new Error(
      args.language === 'zh-CN' ? '原卷目录题号重复，请重试。' : 'Repeated exam outline indices.',
    );
  const batches: ProblemStructureItem[][] = [];
  for (
    let index = 0;
    index < structurePlan.topLevelProblems.length;
    index += OPENAI_FILE_PROBLEM_BATCH_SIZE
  ) {
    batches.push(
      structurePlan.topLevelProblems.slice(index, index + OPENAI_FILE_PROBLEM_BATCH_SIZE),
    );
  }

  const batchResults = await mapWithConcurrency(
    batches,
    OPENAI_FILE_BATCH_CONCURRENCY,
    async (batch) => {
      const batchOutline = JSON.stringify(
        batch.map((item) => ({
          index: item.index,
          topLevelLabel: item.topLevelLabel,
          title: item.title,
          points: item.points,
          problemTypeHint: item.problemTypeHint,
          pageStart: item.pageStart,
          pageEnd: item.pageEnd,
          subparts: item.subparts,
          contextBlocks: item.contextBlocks,
          visualRefs: item.visualRefs,
        })),
      );
      const baseInstruction =
        args.language === 'zh-CN'
          ? `现在只处理下列 ${batch.length} 道顶层题：${batchOutline}
请回到附件指定页面，完整转写印刷题面，并独立解出每道题。忽略学生手写、勾选、阅卷痕迹、得分和评分反馈；不得把它们当成标准答案。
必须恰好返回 ${batch.length} 个题目草稿，顺序与目录一致；有 subparts 的条目输出一道 type="multipart" 大题（共享题干写在 stem，每个小问是 parts 里一项，各自题型和 grading.parts 答案）。每题 sourceMeta.scaffoldIndex 填对应 index，并保留目录中的原卷分值。
每道题都必须有可判分答案。保持原题的作答方式与认知要求；代码输出预测和报错判断属于 code_reading，不得误做成代码编辑器题。代码题用于函数或 class 实现，AI 负责在初始代码、参考实现和测试文件中生成匹配的 imports 与接口，提供 LeetCode 式题面、带类型注解和 docstring 的 starterCode、完整 solutionCode、publicTestCode 和 secretTestCode 完整 unittest 文件，且参考答案能通过全部 unittest。读写文件和 input() 用 files / stdin 保留原题接口。docstring 题和代码里的填空用 code 的 template 空位；「Code → What is printed」类表格用 type="table"。
只返回严格 JSON 数组。`
          : `Process only these ${batch.length} top-level problems: ${batchOutline}
Return to the cited pages, transcribe the complete printed prompt, and independently solve every problem. Ignore handwriting, marked bubbles, grading marks, scores, and grader feedback; none is an answer source.
Return exactly ${batch.length} drafts in the same order; an item with subparts becomes one type="multipart" problem (shared stem in stem, each subpart one entry in parts with its own type and grading.parts answer). Set sourceMeta.scaffoldIndex to the corresponding index and preserve the printed points from the outline.
Every problem must have a gradable answer. Preserve the original response demand and cognitive load; code-output prediction and error diagnosis are code_reading, not code-editor tasks. Code supports function and class implementations with matching imports and interfaces, a LeetCode-style statement, annotated starterCode with a docstring, complete solutionCode, complete publicTestCode and secretTestCode unittest files, and a solution that passes all unittests. Keep file I/O and input() through files / stdin. Docstring tasks and blanks inside code use code template slots; "Code → What is printed" style tables use type="table". Return a strict JSON array only.`;

      let bestDrafts: NotebookProblemImportDraft[] = [];
      let batchUsage: ImportUsageSummary | null = null;
      let retryReason = '';
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const retrySuffix =
          attempt === 0
            ? ''
            : args.language === 'zh-CN'
              ? `\n上一次输出无法入库：${retryReason || '缺少题目或标准答案'}。请重新检查 JSON 转义和每题 grading，返回修正后的完整数组。`
              : `\nThe previous output could not be imported: ${retryReason || 'missing problems or reference answers'}. Recheck JSON escaping and every grading object, then return the complete corrected array.`;
        const result = await callLLM(
          {
            model: args.model,
            system,
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: `${baseInstruction}${retrySuffix}` },
                  {
                    type: 'file',
                    data: args.fileId,
                    mediaType: args.mimeType,
                    filename: args.fileName,
                  },
                ],
              },
            ],
            maxOutputTokens: 24000,
          },
          attempt === 0
            ? 'problem-bank-import-openai-file-batch'
            : 'problem-bank-import-openai-file-batch-retry',
        );
        batchUsage = mergeImportUsage(batchUsage, usageFromLLMResult(args.model, result));
        if (result.finishReason === 'length') {
          if (attempt > 0) throw new Error(truncatedMessage);
          retryReason =
            args.language === 'zh-CN'
              ? '输出达到长度上限，请精简解析，保留全部题目和小问'
              : 'Output limit reached. Shorten explanations and keep every problem and subpart';
          continue;
        }
        let rawDrafts: unknown[];
        try {
          rawDrafts = alignExamBatch(parseProblemDraftArrayFromLLMText(result.text), batch);
        } catch (error) {
          retryReason =
            error instanceof Error ? `JSON 解析失败：${error.message}` : 'JSON 解析失败';
          if (attempt === 0) continue;
          throw new Error(
            args.language === 'zh-CN'
              ? `PDF 题目批次 ${batch[0]?.index}-${batch.at(-1)?.index} 连续两次返回无效 JSON：${retryReason}`
              : `PDF batch ${batch[0]?.index}-${batch.at(-1)?.index} returned invalid JSON twice: ${retryReason}`,
          );
        }
        const normalized = rawDrafts.map((item, index) =>
          enrichFileDraftSourceMeta(normalizeCandidateDraft(item, args.source), batch[index]),
        );
        if (
          normalized.length > bestDrafts.length ||
          (normalized.length === bestDrafts.length &&
            normalized.filter(draftHasCompleteAnswer).length >
              bestDrafts.filter(draftHasCompleteAnswer).length)
        ) {
          bestDrafts = normalized;
        }
        retryReason = `${normalized.length}/${batch.length} 题，${normalized.filter(draftHasCompleteAnswer).length}/${batch.length} 题答案与代码测试完整`;
        if (normalized.length === batch.length) break;
      }
      if (bestDrafts.length !== batch.length) {
        throw new Error(
          args.language === 'zh-CN'
            ? `PDF 题目批次 ${batch[0]?.index}-${batch.at(-1)?.index} 抽取不完整：期望 ${batch.length} 题，实际 ${bestDrafts.length} 题。`
            : `Incomplete PDF batch ${batch[0]?.index}-${batch.at(-1)?.index}: expected ${batch.length} problems, received ${bestDrafts.length}.`,
        );
      }
      return { drafts: bestDrafts, usage: batchUsage };
    },
  );

  let drafts = batchResults.flatMap((result) => result.drafts);
  for (const result of batchResults) usage = mergeImportUsage(usage, result.usage);
  const answerResult = await ensureImportedDraftAnswers({
    drafts,
    model: args.model,
    language: args.language,
  });
  const codeResult = await ensureImportedCodeDraftsJudgeReady({
    drafts: answerResult.drafts,
    model: args.model,
    language: args.language,
  });
  drafts = codeResult.drafts
    .map((draft) => ({ ...draft, notebookId: null }))
    .sort((left, right) => {
      const leftIndex = Number(left.sourceMeta.scaffoldIndex ?? Number.MAX_SAFE_INTEGER);
      const rightIndex = Number(right.sourceMeta.scaffoldIndex ?? Number.MAX_SAFE_INTEGER);
      return leftIndex - rightIndex;
    });
  return {
    drafts,
    usage: mergeImportUsage(usage, mergeImportUsage(answerResult.usage, codeResult.usage)),
  };
}
