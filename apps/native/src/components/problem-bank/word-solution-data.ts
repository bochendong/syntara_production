import { readProblemMemoryDiagram } from '../../../../../lib/problem-bank/memory-diagram';
import { isCsc108TestDesign } from '../../../../../lib/problem-bank/csc108-test-design';
import {
  assembleCodeFromSlots,
  codeSlotTemplateFor,
  parseCodeTemplate,
} from '../../../../../lib/problem-bank/code-slots';
import type { LocalizableProblemContent } from '../../../../../lib/problem-bank/i18n';
import type {
  NotebookProblemPublicCode,
  NotebookProblemPublicTable,
  NotebookProblemGradingCode,
  NotebookProblemGradingFillBlank,
  NotebookProblemGradingTable,
} from '../../../../../lib/problem-bank/schema';
import {
  isTableAnswerCell,
  tableAnswerKeys,
  tableCellKey,
  tableReferenceValues,
} from '../../../../../lib/problem-bank/table-problem';
import type { LocalProblemPart } from '../../data/multipart-problem';
import type { LocalProblem } from '../../domain/models';
import type { ProblemContentLanguage } from '../../lib/problem-language';
import { problemSolution } from '../../lib/problem-solution';
import type { WordAnswerTable } from '../chat-rich/word-table-answer';
import type { WordFields } from './word-fields';
import { traceReference, answerColumnOffset, editableAnswerCell } from './written-grid';

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

// multipartParts already pairs each localized part with its grading by label.
// Never use the parent or a neighboring part as an answer fallback.
export function wordSolutionProblem(problem: LocalProblem, part?: LocalProblemPart): LocalProblem {
  const view = part
    ? { ...problem, type: part.type, publicContent: part.content, grading: part.grading }
    : problem;
  const { explanation, translations } = view.publicContent as LocalizableProblemContent;
  // problemSolution normally prefers grading.analysis to publicContent.explanation.
  // An explicit translation selected for this sheet takes priority for display only.
  if (
    view.grading.analysis &&
    text(explanation) &&
    Object.values(translations ?? {}).some((t) => t?.explanation === explanation)
  ) {
    return { ...view, grading: { ...view.grading, analysis: explanation } };
  }
  return view;
}

export function wordSolutionOverview(problem: LocalProblem): string | undefined {
  if (problem.type !== 'multipart' && problem.publicContent.type !== 'multipart') return;
  const view = wordSolutionProblem(problem);
  return text(view.grading.analysis) || text(view.publicContent.explanation) || undefined;
}

// Use the same locked template as the editor. Incomplete references must
// never turn an empty block into a generated "pass" or use a draft value.
function slotSolution(problem: LocalProblem) {
  const { template, slots } = problem.publicContent as NotebookProblemPublicCode;
  const { solutionSlots } = problem.grading as NotebookProblemGradingCode;
  if (!template || !slots?.length || !solutionSlots) return '';
  const segments = parseCodeTemplate(template, slots);
  if (
    !segments?.every(
      (segment) =>
        segment.kind === 'text' ||
        (Object.hasOwn(solutionSlots, segment.slot.id) && text(solutionSlots[segment.slot.id])),
    )
  )
    return '';
  return assembleCodeFromSlots(template, slots, solutionSlots);
}

// Legacy Python keys sometimes repeat just the signature before the answer.
// Restore the given docstring only for a matching single-function starter.
function completeStarter(content: NotebookProblemPublicCode, code: string) {
  if (!code || !content.starterCode || content.template || content.language !== 'python')
    return code;
  const template = codeSlotTemplateFor(content);
  if (!template?.derived || !template.template.endsWith('{{body}}')) return code;
  const prefix = template.template.slice(0, template.template.lastIndexOf('\n'));
  const signature = prefix.match(/^([\s\S]*?^def [\s\S]*?\)\s*(?:->[^:]*)?:[ \t]*)\n/m)?.[1];
  if (!signature || !code.startsWith(signature + '\n')) return code;
  const body = code.slice(signature.length + 1);
  if (/^[^\s]/m.test(body) || /^\s*[rRuU]?("""|''')/.test(body)) return code;
  return prefix + '\n' + body;
}

// Some imports use a serialized copy of every table key as the explanation.
// Hide only an exact copy of the rendered cells. Extra reasoning, alternate
// values and cells without an answer must never be discarded.
function repeatsTableAnswer(problem: LocalProblem, detail: string) {
  if (!detail || problem.type !== 'table') return false;
  const grid = wordControlTable(problem);
  if (!grid) return false;
  const keys = tableAnswerKeys(grid.content);
  if (!keys.length || keys.some((key) => !grid.cells[key]?.trim())) return false;
  return ['slash', 'label'].some(
    (format) =>
      grid.content.rows
        .flatMap((row) =>
          grid.content.columns
            .filter((c) => isTableAnswerCell(c, row.id))
            .map((column) => {
              const label =
                format === 'slash' ? row.id + ' / ' + column.id : '(' + row.id + ') ' + column.id;
              return label + ': ' + grid.cells[tableCellKey(row.id, column.id)];
            }),
        )
        .join('\n') === detail.replaceAll('\r\n', '\n'),
  );
}

export function wordSolutionContent(problem: LocalProblem, locale: ProblemContentLanguage) {
  if (isCsc108TestDesign(problem)) return problemSolution(problem, locale);
  const { grading, publicContent, type } = problem;
  const analysis =
    [text(grading.analysis), text(publicContent.explanation)].find(
      (value) => value && !repeatsTableAnswer(problem, value),
    ) ?? '';
  let answer = '';
  let code = '';
  if (type === 'code' || (publicContent.racketAnswer && type === 'short_answer')) {
    code = (type === 'code' && slotSolution(problem)) || text(grading.solutionCode);
    const reference = text(grading.referenceAnswer);
    const fenced = reference.match(/^(`{3,}|~{3,})[^\n]*\n([\s\S]*?)\n\1$/);
    const source = fenced ? fenced[2].trim() : reference;
    if (
      !code &&
      (fenced ||
        publicContent.racketAnswer ||
        /^(?:def |class |import |from |#lang |\(define\b|\(require\b)/m.test(source))
    )
      code = source;
    if (type === 'code') {
      return {
        code: completeStarter(publicContent as NotebookProblemPublicCode, code),
        answer: code ? '' : reference,
        explanation: '',
      };
    }
    if (source !== code) answer = reference;
  } else if (type === 'fill_blank') {
    // Slot and diagram keys are placed in their controls. Do not expose
    // internal blank IDs or an undeclared acceptedAnswer via a text fallback.
    answer = text(grading.referenceAnswer);
    // The completed drawing already shows every assignment. Keep the
    // equivalence rule, without printing a second numbered list of IDs.
    if (
      analysis.startsWith('One consistent assignment: ') &&
      readProblemMemoryDiagram(publicContent)?.editable
    ) {
      const first = (grading as NotebookProblemGradingFillBlank).answerVariants?.[0];
      if (first) {
        const entries = Object.keys(first).map((_, i) => i + 1 + ': ' + first['memory-' + (i + 1)]);
        if (
          entries.length &&
          analysis ===
            'One consistent assignment: ' +
              entries.join('; ') +
              '. Consistent alternative assignments are accepted.'
        )
          return {
            answer,
            code,
            explanation:
              locale === 'zh-CN'
                ? '对象编号可以不同，引用关系须保持一致。'
                : 'Consistent alternative assignments are accepted.',
          };
      }
    }
  } else if (type === 'proof' || type === 'short_answer' || type === 'calculation') {
    // The general viewer promotes analysis into the answer if no key exists.
    // The Word sheet always has distinct places for these two pieces of text.
    answer = problemSolution(
      {
        ...problem,
        grading: { ...grading, analysis: undefined },
        publicContent: { ...publicContent, explanation: undefined },
      },
      locale,
    ).answer;
  }
  if (type === 'short_answer') answer = traceReference(publicContent, answer) ?? answer;
  // Some imported payoff matrices include the reasoning directly below the
  // completed table. Keep the two visible panels in sync in either language.
  if (type === 'short_answer' && (!analysis || analysis === answer)) {
    const matrix =
      /^((?:[^|\n]{1,80}[:：]\r?\n)?\|[^\n]+\|\r?\n\|[-: |]+\|(?:\r?\n\|[^\n]+\|)+)\r?\n([^|]+)$/.exec(
        answer,
      );
    if (matrix?.[2].trim()) return { answer: matrix[1], code, explanation: matrix[2].trim() };
  }
  return { answer, code, explanation: analysis === answer || analysis === code ? '' : analysis };
}

function tableValues(problem: LocalProblem): Record<string, string> {
  const grading = problem.grading as NotebookProblemGradingTable;
  if (!Array.isArray(grading.cells)) return {};
  // A run_check expression is a grading rule, never a sample answer.
  const cells = grading.cells.filter(
    (cell) => Array.isArray(cell?.acceptedAnswers) && typeof cell.acceptedAnswers[0] === 'string',
  );
  return tableReferenceValues({ ...grading, cells });
}

// Some tables use a structured answer control instead of a DOCX grid.
export function wordControlTable(problem: LocalProblem): WordAnswerTable | undefined {
  if (problem.type !== 'table' || isCsc108TestDesign(problem)) return;
  const content = problem.publicContent as NotebookProblemPublicTable;
  if (!Array.isArray(content.rows) || !Array.isArray(content.columns)) return;
  const values = tableValues(problem);
  const cells = Object.fromEntries(
    tableAnswerKeys(content)
      .filter((key) => Object.hasOwn(values, key))
      .map((key) => [key, values[key]]),
  );
  return { content, cells };
}

export function wordSolutionTable(
  problem: LocalProblem,
  fields?: WordFields,
): WordAnswerTable | undefined {
  if (!fields || isCsc108TestDesign(problem)) return;
  let values: Record<string, string>;
  if (fields.kind === 'table' && problem.type === 'table') {
    // Keep an empty projection when no key is stored: the grid must
    // still cover every cell of the underlying editable document.
    return { content: fields.table, cells: fields.toCells(tableValues(problem)) };
  } else if (fields.kind === 'blanks' && problem.type === 'fill_blank') {
    const grading = problem.grading as NotebookProblemGradingFillBlank;
    if (!Array.isArray(grading.blanks) && !grading.answerVariants?.length) return;
    values =
      grading.answerVariants?.[0] ??
      Object.fromEntries(
        grading.blanks.map(({ id, acceptedAnswers }) => [id, acceptedAnswers?.[0]]),
      );
  } else return;
  const cells = fields.toCells(values);
  // Empty imported blanks should fall back to the written reference.
  if (Object.values(cells).some((value) => value.trim())) return { content: fields.table, cells };
}

// insertAnswerTable adds a header row and an optional row-number column. SuperDoc's
// painted cell IDs end in their zero-based position, e.g. tbl:00000005.r1.c2.
export function wordSolutionGrid({ content, cells }: WordAnswerTable) {
  const grid = new Map<string, { row: number; header: string; code: boolean; value: string }>();
  const offset = answerColumnOffset(content);
  content.rows.forEach((row, i) => {
    content.columns.forEach((column, j) => {
      if (!editableAnswerCell(content, i, j)) return;
      grid.set(`r${i + 1}.c${j + offset}`, {
        row: i + 1,
        header: column.header,
        code: column.cellKind !== 'text',
        // Cover ungraded cells too, so a draft cannot look like a reference.
        value: cells[tableCellKey(row.id, column.id)] ?? '',
      });
    });
  });
  return grid;
}
