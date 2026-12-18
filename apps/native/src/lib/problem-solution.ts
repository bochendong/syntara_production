import { isCsc108TestDesign } from '../../../../lib/problem-bank/csc108-test-design';
import type { LocalProblem } from '../domain/models';
import { problemOptions } from '../data/local-problem-grading';
import { inlinePythonBlanks } from '../../../../lib/problem-bank/fill-blank-presentation';
import { assembleCodeFromSlots } from '../../../../lib/problem-bank/code-slots';
import type { NotebookProblemPublicFillBlank } from '../../../../lib/problem-bank/schema';

export type ProblemSolution = { answer: string; explanation: string; code: string };
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** Read only stored reference material; never infer an answer from the learner's attempt. */
export function problemSolution(
  problem: LocalProblem,
  locale: 'zh-CN' | 'en-US' = 'en-US',
): ProblemSolution {
  const grading = problem.grading;
  let answer = '';
  let code = '';
  const explanation = text(grading.analysis) || text(problem.publicContent.explanation);
  if (isCsc108TestDesign(problem) && Array.isArray(grading.cells)) {
    const zh = locale === 'zh-CN';
    const reference = grading.cells.flatMap((cell) => {
      const value = text(cell.acceptedAnswers?.[0]);
      if (!value || cell.colId !== 'ans') return [];
      if (cell.rowId === 'given') {
        return [
          (zh ? '**给定用例的返回值**' : '**Result of the given call**') + '\n\n`' + value + '`',
        ];
      }
      if (cell.rowId !== 'pass' && cell.rowId !== 'fail') return [];
      // The published reference stores (nums, low, high, expected, actual).
      const tuple =
        /^\(\s*(\[[\d\s,+-]*\])\s*,\s*([+-]?\d+)\s*,\s*([+-]?\d+)\s*,\s*(\[[\d\s,+-]*\])\s*,\s*\[[\d\s,+-]*\]\s*,?\s*\)$/.exec(
          value,
        );
      if (!tuple) return [];
      const [, nums, low, high, expected] = tuple;
      const title =
        cell.rowId === 'pass'
          ? zh
            ? '**在两种实现上均通过的测试示例**'
            : '**A test that passes on both implementations**'
          : zh
            ? '**能暴露错误的测试示例**'
            : '**A test that exposes the bug**';
      return [
        title +
          '\n\n```python\n' +
          `assert get_in_betweens(${nums}, ${low}, ${high}) == ${expected}` +
          '\n```',
      ];
    });
    return {
      answer: reference.join('\n\n'),
      explanation:
        zh && explanation
          ? '当 `low < high` 时，每个整数都至少满足 `or` 的一个条件。因此有缺陷的实现会把所有输入元素都加入结果。'
          : explanation,
      code: '',
    };
  }
  if (problem.type === 'multipart' && Array.isArray(problem.publicContent.parts)) {
    const grades = Array.isArray(grading.parts)
      ? (grading.parts as Array<{ label: string; grading: Record<string, unknown> }>)
      : [];
    answer = (
      problem.publicContent.parts as Array<{ label: string; content: Record<string, unknown> }>
    )
      .map((part) => {
        const result = problemSolution({
          ...problem,
          type: String(part.content.type),
          publicContent: part.content,
          grading: grades.find((g) => g.label === part.label)?.grading ?? {},
        });
        const codeAnswer = result.code ? `\`\`\`python\n${result.code}\n\`\`\`` : '';
        return `**小问 (${part.label})**\n\n${[result.answer, codeAnswer, result.explanation].filter(Boolean).join('\n\n')}`;
      })
      .join('\n\n');
  } else if (problem.type === 'choice') {
    const correct = Array.isArray(grading.correctOptionIds) ? grading.correctOptionIds : [];
    answer = problemOptions(problem)
      .filter((option) => correct.includes(option.id))
      .map((option) => `**${option.id}.** ${option.label}`)
      .join('\n\n');
  } else if (problem.type === 'code') {
    code = text(grading.solutionCode);
    const reference = text(grading.referenceAnswer);
    answer = reference === code ? '' : reference;
  } else if (problem.type === 'fill_blank' && text(grading.referenceAnswer)) {
    answer = text(grading.referenceAnswer);
  } else if (problem.type === 'table' && Array.isArray(grading.cells)) {
    answer = grading.cells
      .map((cell) => {
        const item = cell as Record<string, unknown>;
        const accepted = Array.isArray(item.acceptedAnswers)
          ? item.acceptedAnswers.map(text).filter(Boolean)
          : [];
        return accepted.length
          ? `**${text(item.rowId)} · ${text(item.colId)}**: ${accepted[0]}`
          : '';
      })
      .filter(Boolean)
      .join('\n\n');
  } else if (problem.type === 'fill_blank' && Array.isArray(grading.blanks)) {
    const content = problem.publicContent;
    const inline = inlinePythonBlanks(content as unknown as NotebookProblemPublicFillBlank);
    if (inline) {
      const values = Object.fromEntries(
        grading.blanks.map(({ id, acceptedAnswers }) => [id, acceptedAnswers?.[0] ?? '']),
      );
      if (inline.template.slots.every(({ id }) => values[id]?.trim())) {
        return {
          answer: '',
          code: assembleCodeFromSlots(inline.template.template, inline.template.slots, values),
          explanation,
        };
      }
    }
    const blanks = Array.isArray(content.blanks) ? content.blanks : [];
    const pythonCodeReading =
      content.taskKind === 'code_reading' &&
      /^[ \t]*(?:`{3,}|~{3,})[ \t]*(?:python|py)[ \t]*$/im.test(text(content.stemTemplate)) &&
      blanks.some((blank) => blank.answerKind === 'code_token');
    answer = grading.blanks
      .map((blank, index) => {
        const row = blank as Record<string, unknown>;
        const accepted = Array.isArray(row.acceptedAnswers)
          ? row.acceptedAnswers.map(text).filter(Boolean)
          : [];
        const publicIndex = pythonCodeReading
          ? blanks.findIndex((blank) => blank.id === row.id)
          : -1;
        if (publicIndex >= 0 && accepted.length) {
          const { placeholder, answerKind } = blanks[publicIndex];
          const label = [String(publicIndex + 1) + '.', text(placeholder)]
            .filter(Boolean)
            .join(' ');
          if (answerKind === 'code_token') {
            const fence = '~'.repeat(
              Math.max(3, ...(accepted[0].match(/~+/g) ?? []).map((run) => run.length + 1)),
            );
            return `**${label}**\n\n${fence}python\n${accepted[0]}\n${fence}`;
          }
          return `**${label}** ${accepted.join(' / ')}`;
        }
        return `${index + 1}. ${accepted.join(' / ')}`;
      })
      .join('\n\n');
  } else {
    answer = text(grading.referenceProof) || text(grading.referenceAnswer);
    if (!answer && Array.isArray(grading.acceptedForms)) {
      answer = grading.acceptedForms.map(text).filter(Boolean).join(' / ');
    }
  }
  return {
    answer: answer || (!code ? explanation : ''),
    code,
    explanation: answer || code ? (explanation === answer ? '' : explanation) : '',
  };
}
