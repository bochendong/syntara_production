import {
  combineSketch,
  drawingBase,
  hasDrawing,
  type MemoryDrawing,
} from '../components/memory-sketch';
import { memorySubmission, compareMemory } from '../../../../lib/problem-bank/memory-grading';
import {
  readProblemMemoryDiagram,
  memoryDiagramBlankIds,
} from '../../../../lib/problem-bank/memory-diagram';
import { handwritingHasContent, type HandwritingAnswer } from './handwriting-draft';
import { parseNumericScalar } from '../../../../lib/problem-bank/numeric-answer';
import { calculationNumericMatches } from '../../../../lib/problem-bank/calculation-numeric-match';
import {
  scoreBlankAnswers,
  samePythonFragment,
} from '../../../../lib/problem-bank/blank-answer-variants';
import type { NotebookProblemGradingFillBlank } from '../../../../lib/problem-bank/schema';
import type { LocalProblem } from '../domain/models';
import { defaultCodeAnswerFor } from '../../../../lib/problem-bank/code-slots';
import type { NotebookCodeSlot } from '../../../../lib/problem-bank/schema';

export type PhotoAnswerImage = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
};

export type LocalProblemAnswer =
  | { kind: 'choice'; selectedOptionIds: string[] }
  | {
      kind: 'text';
      text: string;
      wordDocx?: string;
      images?: PhotoAnswerImage[];
      handwriting?: HandwritingAnswer;
    }
  | { kind: 'code'; code: string }
  | {
      kind: 'table';
      cells: Record<string, string>;
      sourceCode?: string;
      wordDocx?: string;
      images?: PhotoAnswerImage[];
    }
  | {
      kind: 'blanks';
      blanks: Record<string, string>;
      drawing?: MemoryDrawing;
      wordDocx?: string;
      images?: PhotoAnswerImage[];
    }
  | {
      kind: 'parts';
      parts: Record<
        string,
        {
          selectedOptionIds?: string[];
          text?: string;
          wordDocx?: string;
          images?: PhotoAnswerImage[];
          handwriting?: HandwritingAnswer;
          blanks?: Record<string, string>;
          cells?: Record<string, string>;
        }
      >;
    };

export type LocalGradeResult = {
  status: 'passed' | 'partial' | 'failed' | 'pending';
  score: number | null;
  feedback: string;
  autoGraded: boolean;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function normalizeComparableText(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/\$/g, '')
    .replace(/\s+/g, '')
    .replace(/[，。；：、“”‘’]/g, (char) => {
      const map: Record<string, string> = {
        '，': ',',
        '。': '.',
        '；': ';',
        '：': ':',
        '“': '"',
        '”': '"',
        '‘': "'",
        '’': "'",
      };
      return map[char] || char;
    })
    .toLowerCase();
}

function textMatchesAccepted(answer: string, accepted: string[], caseSensitive = false): boolean {
  const needle = caseSensitive ? answer.trim() : normalizeComparableText(answer);
  return accepted.some((item) => {
    const hay = caseSensitive ? item.trim() : normalizeComparableText(item);
    return hay.length > 0 && hay === needle;
  });
}

export function problemStem(problem: LocalProblem): string {
  const content = asRecord(problem.publicContent);
  if (typeof content.stem === 'string' && content.stem.trim()) return content.stem;
  if (typeof content.stemTemplate === 'string' && content.stemTemplate.trim())
    return content.stemTemplate;
  return problem.title;
}

export function problemOptions(problem: LocalProblem): Array<{ id: string; label: string }> {
  const content = asRecord(problem.publicContent);
  const options = Array.isArray(content.options) ? content.options : [];
  return options.flatMap((option) => {
    if (!option || typeof option !== 'object') return [];
    const record = option as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id : '';
    const label =
      typeof record.label === 'string'
        ? record.label
        : typeof record.text === 'string'
          ? record.text
          : '';
    return id && label ? [{ id, label }] : [];
  });
}

export function problemSelectionMode(problem: LocalProblem): 'single' | 'multiple' {
  const content = asRecord(problem.publicContent);
  return content.selectionMode === 'multiple' ? 'multiple' : 'single';
}

export function problemStarterCode(problem: LocalProblem): string {
  const content = asRecord(problem.publicContent);
  return typeof content.starterCode === 'string' ? content.starterCode : '';
}

export function problemPublicContent(problem: LocalProblem): Record<string, unknown> {
  return asRecord(problem.publicContent);
}

export function problemIsCode(problem: LocalProblem): boolean {
  return problem.type === 'code' || asRecord(problem.publicContent).type === 'code';
}

export function problemPublicTests(
  problem: LocalProblem,
): Array<{ id: string; expression: string; expected: string; description?: string }> {
  const content = asRecord(problem.publicContent);
  const tests = Array.isArray(content.publicTests) ? content.publicTests : [];
  return tests.flatMap((test, index) => {
    if (!test || typeof test !== 'object') return [];
    const record = test as Record<string, unknown>;
    const expression = typeof record.expression === 'string' ? record.expression : '';
    const expected =
      typeof record.expected === 'string'
        ? record.expected
        : record.expected != null
          ? String(record.expected)
          : '';
    if (!expression) return [];
    return [
      {
        id: typeof record.id === 'string' ? record.id : `t${index + 1}`,
        expression,
        expected,
        description: typeof record.description === 'string' ? record.description : undefined,
      },
    ];
  });
}

export function buildPublicTestsPython(problem: LocalProblem): string {
  const tests = problemPublicTests(problem);
  if (!tests.length) {
    return '# 本题尚未配置公开测试用例\n';
  }
  const lines = ['import unittest', '', 'class PublicTests(unittest.TestCase):'];
  for (const [index, test] of tests.entries()) {
    const method = `test_${index + 1}_${test.id.replace(/[^a-zA-Z0-9_]/g, '_')}`;
    lines.push(`    def ${method}(self):`);
    if (test.description) {
      lines.push(`        """${test.description.replace(/"""/g, "'''")}"""`);
    }
    lines.push(`        self.assertEqual(${test.expression}, ${JSON.stringify(test.expected)})`);
    lines.push('');
  }
  lines.push("if __name__ == '__main__':");
  lines.push('    unittest.main()');
  lines.push('');
  return lines.join('\n');
}

export function problemTypeLabel(type: string): string {
  switch (type) {
    case 'choice':
      return '选择题';
    case 'short_answer':
      return '简答题';
    case 'calculation':
      return '计算题';
    case 'proof':
      return '证明题';
    case 'code':
      return '编程题';
    case 'fill_blank':
      return '填空题';
    case 'multipart':
      return '分小问';
    case 'table':
      return '表格题';
    default:
      return type || '题目';
  }
}

export function difficultyLabel(difficulty: LocalProblem['difficulty']): string {
  if (difficulty === 'easy') return '基础';
  if (difficulty === 'medium') return '进阶';
  return '挑战';
}

export function emptyAnswerForProblem(problem: LocalProblem): LocalProblemAnswer {
  if (problem.type === 'choice') {
    return { kind: 'choice', selectedOptionIds: [] };
  }
  if (problem.type === 'code') {
    const content = asRecord(problem.publicContent);
    return {
      kind: 'code',
      code: defaultCodeAnswerFor({
        starterCode: problemStarterCode(problem),
        template: typeof content.template === 'string' ? content.template : undefined,
        slots: Array.isArray(content.slots) ? (content.slots as NotebookCodeSlot[]) : undefined,
      }),
    };
  }
  if (problem.type === 'multipart') return { kind: 'parts', parts: {} };
  if (problem.type === 'table') return { kind: 'table', cells: {} };
  if (problem.type === 'fill_blank') return { kind: 'blanks', blanks: {} };
  return { kind: 'text', text: '' };
}

/** Restore a draft for the current editor. Previously submitted answers stay in history when a question changes type. */
export function restoreProblemAnswer(problem: LocalProblem, saved: unknown): LocalProblemAnswer {
  const empty = emptyAnswerForProblem(problem);
  const record = asRecord(saved);
  // Early fill-in-the-blank attempts have a blanks map but no kind discriminant.
  if (record.kind !== empty.kind && !(empty.kind === 'blanks' && record.kind === undefined))
    return empty;
  switch (empty.kind) {
    case 'choice':
      return { kind: 'choice', selectedOptionIds: asStringArray(record.selectedOptionIds) };
    case 'parts':
      return { kind: 'parts', parts: asRecord(record.parts) as typeof empty.parts };
    case 'blanks':
      return {
        kind: 'blanks',
        blanks: asRecord(record.blanks) as typeof empty.blanks,
        ...(asRecord(record.drawing).sketch &&
        readProblemMemoryDiagram(problem.publicContent)?.editable
          ? { drawing: record.drawing as MemoryDrawing }
          : {}),
      };
    case 'table':
      return {
        kind: 'table',
        cells: asRecord(record.cells) as typeof empty.cells,
        ...(typeof record.wordDocx === 'string' && record.wordDocx
          ? { wordDocx: record.wordDocx }
          : {}),
        ...(typeof record.sourceCode === 'string' ? { sourceCode: record.sourceCode } : {}),
      };
    case 'code':
      return typeof record.code === 'string' ? { kind: 'code', code: record.code } : empty;
    case 'text':
      // Submitted images remain in history; photo answers are submitted directly.
      return typeof record.text === 'string'
        ? {
            kind: 'text',
            text: record.text,
            images: [],
            ...(typeof record.wordDocx === 'string' && record.wordDocx
              ? { wordDocx: record.wordDocx }
              : {}),
          }
        : empty;
  }
}

export function answerHasContent(answer: LocalProblemAnswer | null | undefined): boolean {
  if (!answer) return false;
  if (answer.kind === 'choice') return answer.selectedOptionIds.length > 0;
  if (answer.kind === 'code') return answer.code.trim().length > 0;
  if (answer.kind === 'table') return Object.values(answer.cells).some((value) => value.trim());
  if (answer.kind === 'blanks')
    return (
      !!(answer.drawing && hasDrawing(answer.drawing.sketch)) ||
      Object.values(answer.blanks).some((value) => value.trim())
    );
  if (answer.kind === 'parts')
    return Object.values(answer.parts).some((p) =>
      Boolean(
        p.text?.trim() ||
        p.images?.length ||
        handwritingHasContent(p.handwriting) ||
        p.selectedOptionIds?.length ||
        Object.values(p.blanks ?? {}).some((v) => v.trim()) ||
        Object.values(p.cells ?? {}).some((v) => v.trim()),
      ),
    );
  return (
    answer.text.trim().length > 0 ||
    Boolean(answer.images?.length) ||
    Boolean(handwritingHasContent(answer.handwriting))
  );
}

// Free drawings have no stable blank IDs. Use the same reference graph
// comparison as the handout and leave ordinary fill-in partial credit intact.
export function gradeBankDrawing(
  content: Record<string, unknown>,
  spec: NotebookProblemGradingFillBlank,
  values: Record<string, string>,
  drawing?: MemoryDrawing,
): LocalGradeResult | undefined {
  if (!drawing || (!drawing.free && !hasDrawing(drawing.sketch))) return;
  const memory = readProblemMemoryDiagram(content);
  if (!memory?.editable) return;
  const { diagram } = memory;
  const ids = memoryDiagramBlankIds(diagram);
  const variants = spec.answerVariants?.length
    ? spec.answerVariants
    : [Object.fromEntries((spec.blanks ?? []).map((b) => [b.id, b.acceptedAnswers?.[0]]))];
  const submitted = memorySubmission(
    combineSketch(drawingBase(diagram, drawing.free), drawing.sketch),
    { ...values, ...drawing.sketch.values },
  );
  let issue: string | undefined;
  for (const expected of variants) {
    if (!ids.every((id) => expected[id]?.trim())) continue;
    const matches = (cell: string | { blankId: string }, value: string) =>
      typeof cell === 'string'
        ? cell.trim() === value.trim()
        : spec.answerVariants?.length
          ? expected[cell.blankId].trim() === value.trim()
          : !!spec.blanks
              .find((b) => b.id === cell.blankId)
              ?.acceptedAnswers?.some((v) => v.trim() === value.trim());
    issue = compareMemory(diagram, memorySubmission(diagram, expected), submitted, matches);
    if (!issue && diagram.listCount && !matches(diagram.listCount, submitted.listCount ?? ''))
      issue = '请检查 list 对象数量。';
    if (!issue) return { status: 'passed', score: 1, feedback: '内存图正确。', autoGraded: true };
  }
  return issue
    ? { status: 'failed', score: 0, feedback: issue, autoGraded: true }
    : {
        status: 'pending',
        score: null,
        feedback: '没有完整参考图，已保存作答。',
        autoGraded: false,
      };
}

export function gradeLocalProblem(
  problem: LocalProblem,
  answer: LocalProblemAnswer,
): LocalGradeResult {
  const grading = asRecord(problem.grading);

  if (problem.type === 'fill_blank' && answer.kind === 'blanks') {
    const spec = problem.grading as unknown as NotebookProblemGradingFillBlank;
    const graph = gradeBankDrawing(problem.publicContent, spec, answer.blanks, answer.drawing);
    if (graph) return graph;
    if (!spec.blanks?.length)
      return {
        status: 'pending',
        score: null,
        feedback: '没有参考答案，已保存作答。',
        autoGraded: false,
      };
    const { correct: right, fraction: score } = scoreBlankAnswers(
      spec,
      answer.blanks,
      (blank, actual, expected) => {
        if (blank.matcher === 'python_tokens') return samePythonFragment(actual, expected);
        if (blank.matcher === 'numeric_tolerance') {
          const a = parseNumericScalar(actual),
            b = parseNumericScalar(expected);
          return a !== null && b !== null && Math.abs(a - b) <= (blank.tolerance ?? 0);
        }
        if (blank.caseSensitive || blank.matcher === 'exact')
          return actual.trim() === expected.trim();
        return (
          actual.trim().replace(/\s+/g, ' ').toLowerCase() ===
          expected.trim().replace(/\s+/g, ' ').toLowerCase()
        );
      },
    );
    return {
      status: right === spec.blanks.length ? 'passed' : right ? 'partial' : 'failed',
      score,
      feedback: `答对 ${right}/${spec.blanks.length} 个空。`,
      autoGraded: true,
    };
  }

  if (problem.type === 'choice' && answer.kind === 'choice') {
    const correct = new Set(asStringArray(grading.correctOptionIds));
    const selected = new Set(answer.selectedOptionIds);
    if (!selected.size) {
      return {
        status: 'failed',
        score: 0,
        feedback: '还没有选择选项。',
        autoGraded: true,
      };
    }
    const exact = correct.size === selected.size && [...correct].every((id) => selected.has(id));
    if (exact) {
      return {
        status: 'passed',
        score: 1,
        feedback: '选项正确。',
        autoGraded: true,
      };
    }
    const overlap = [...selected].filter((id) => correct.has(id)).length;
    // Published exam keys require an exact set, just like the server evaluator.
    const exactExam =
      grading.graderKind === 'exact_choice' &&
      problem.tags?.includes('考试原题') &&
      problem.tags.some((tag) => /^(?:MAT102|MAT13[56]|CSC108)$/.test(tag));
    if (overlap > 0 && !exactExam) {
      return {
        status: 'partial',
        score: Math.max(0.25, overlap / Math.max(correct.size, 1)),
        feedback: '部分选项正确。',
        autoGraded: true,
      };
    }
    return {
      status: 'failed',
      score: 0,
      feedback: '选项不正确。',
      autoGraded: true,
    };
  }

  if (answer.kind === 'text' && answer.images?.length)
    return {
      status: 'pending',
      score: null,
      feedback: '图片作答已保存，等待批改。',
      autoGraded: false,
    };

  if (problem.type === 'calculation' && answer.kind === 'text') {
    const accepted = [
      ...asStringArray(grading.acceptedForms),
      typeof grading.referenceAnswer === 'string' ? grading.referenceAnswer : '',
    ].filter(Boolean);
    if (!accepted.length) {
      return {
        status: 'pending',
        score: null,
        feedback: '没有本地可核对答案，已保存作答。',
        autoGraded: false,
      };
    }
    if (
      textMatchesAccepted(answer.text, accepted) ||
      (grading.numericEquivalenceVersion === 'scalar-v1' &&
        calculationNumericMatches(answer.text, accepted, {
          tolerance: typeof grading.tolerance === 'number' ? grading.tolerance : undefined,
          relativeTolerance:
            typeof grading.relativeTolerance === 'number' ? grading.relativeTolerance : undefined,
        }))
    ) {
      return {
        status: 'passed',
        score: 1,
        feedback: '计算结果匹配参考答案。',
        autoGraded: true,
      };
    }
    return {
      status: 'failed',
      score: 0,
      feedback: '计算结果与参考答案不一致。',
      autoGraded: true,
    };
  }

  return {
    status: 'pending',
    score: null,
    feedback:
      problem.type === 'code'
        ? '编程题已保存作答；本机暂不运行公开测试。'
        : '已保存作答；这道题需要人工核对或后续自动批改。',
    autoGraded: false,
  };
}
