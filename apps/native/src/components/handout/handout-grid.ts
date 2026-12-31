import type { NotebookProblemPublicTable } from '../../../../../lib/problem-bank/schema';
import { tableCellKey } from '../../../../../lib/problem-bank/table-problem';
import type { LocalProblem, LocalProblemAttempt } from '../../domain/models';
import type { LocalProblemAnswer } from '../../data/local-problem-grading';
import { handoutOutputLines } from '../../data/handout-csc-repairs';
import { wordFieldsFor } from '../problem-bank/word-fields';
import { wordPromptBlocks } from '../chat-rich/word-prompt-blocks';

// Some original Word handouts store a complete table as a fill template.
// Only whole-cell, one-to-one blanks can use the protected Word grid. A
// choice cell, embedded formula blank or repeated field stays in its control.
export function handoutGrid(problem: LocalProblem) {
  const c = problem.publicContent;
  if (
    problem.type !== 'fill_blank' ||
    !Array.isArray(c.blanks) ||
    c.handoutFieldOptions ||
    c.handoutChoiceStatements ||
    c.memoryDiagram ||
    typeof c.stemTemplate !== 'string' ||
    !c.stemTemplate.includes('|') ||
    c.blankLayout === 'figure' ||
    c.handoutReasonOption ||
    c.handoutRequireReason
  )
    return;
  const inline = wordFieldsFor(c)?.inline;
  if (!inline?.template.startsWith('|')) return;
  let blocks;
  try {
    blocks = wordPromptBlocks(inline.template);
  } catch {
    return;
  }
  if (blocks.length !== 1 || blocks[0].kind !== 'table') return;
  const [headers, ...lines] = blocks[0].rows;
  if (headers.length < 2 || headers.length > 8 || !lines.length || lines.length > 40) return;
  if (headers.some((h) => h.includes('{{')) || lines.some((line) => line.length !== headers.length))
    return;
  const ids = new Set(c.blanks.map((field) => field.id));
  if (!ids.size || ids.size !== c.blanks.length) return;
  const python = c.handoutInlinePython === true;
  const columns: NotebookProblemPublicTable['columns'] = headers.map((header, j) => ({
    header,
    id: 'c' + j,
    role: lines[0][j].includes('{{') ? 'answer' : 'given',
    cellKind: python && /^(code|simplify to one return statement)$/i.test(header) ? 'code' : 'text',
  }));
  if (!columns.some((col) => col.role === 'given')) return;
  const positions = new Map<string, { key: string; rowId: string; colId: string }>();
  const rows: NotebookProblemPublicTable['rows'] = [];
  for (const [i, line] of lines.entries()) {
    const rowId = String(i + 1);
    const cells: Record<string, string> = {};
    for (const [j, value] of line.entries()) {
      const { role, id: colId, cellKind } = columns[j];
      if (role === 'answer') {
        const id = /^\{\{([^{}]+)\}\}$/.exec(value)?.[1];
        if (!id || !ids.delete(id)) return;
        positions.set(id, { key: tableCellKey(rowId, colId), rowId, colId });
      } else {
        if (value.includes('{{')) return;
        let given = python ? value.replaceAll(' ↵ ', '\n') : value;
        if (cellKind === 'code') {
          given = given.replace(/^\x60([^\x60]*)\x60$/, '$1');
          // The dictionary comparison example explicitly treats the printed
          // typographic quotes as delimiters. Other syntax errors are prompts.
          if (python && c.stemTemplate.includes('d1 = {‘a’: 1, ‘b’: 2} ↵ d2 = {‘b’: 2, ‘a’: 1}'))
            given = given.replace(/‘([ab])’/g, "'$1'");
        }
        cells[colId] = given;
      }
    }
    rows.push({ id: rowId, cells });
  }
  if (ids.size) return;
  const entries = [...positions];
  const toCells = (values: Record<string, string>) =>
    Object.fromEntries(
      entries.flatMap(([id, { key }]) => (Object.hasOwn(values, id) ? [[key, values[id]]] : [])),
    );
  const answers = Array.isArray(problem.grading.blanks) ? problem.grading.blanks : [];
  const reference = answers.flatMap(({ id, acceptedAnswers }) => {
    const pos = positions.get(id);
    const value = acceptedAnswers?.[0];
    if (!pos || typeof value !== 'string' || !value.trim()) return [];
    return [
      { rowId: pos.rowId, colId: pos.colId, acceptedAnswers: [handoutOutputLines(c, id, value)] },
    ];
  });
  // This projection never gets passed to the grader. Both old and new
  // submissions are stored by their original blank IDs, including after reload.
  const view: LocalProblem = {
    ...problem,
    type: 'table',
    publicContent: {
      ...c,
      type: 'table',
      stem: String(c.stem || problem.title || headers.join(' ')),
      columns,
      rows,
    },
    grading: { ...problem.grading, type: 'table', cells: reference },
  };
  function display(answer: LocalProblemAnswer): LocalProblemAnswer {
    return answer.kind === 'blanks'
      ? { kind: 'table', cells: toCells(answer.blanks), wordDocx: answer.wordDocx }
      : answer;
  }
  function store(answer: LocalProblemAnswer): LocalProblemAnswer {
    if (answer.kind !== 'table') return answer;
    const blanks = Object.fromEntries(
      entries.flatMap(([id, { key }]) =>
        Object.hasOwn(answer.cells, key) ? [[id, answer.cells[key]]] : [],
      ),
    );
    return { kind: 'blanks', blanks, wordDocx: answer.wordDocx };
  }
  function replay(item: LocalProblemAttempt): LocalProblemAttempt {
    if (item.answer.kind !== 'blanks') return item;
    const marks = item.result?.cells;
    return {
      ...item,
      answer: item.result?.wordInk ? item.answer : display(item.answer as LocalProblemAnswer),
      result: Array.isArray(marks)
        ? {
            ...item.result,
            cells: marks.map((mark) => ({
              ...mark,
              key: positions.get(mark.key)?.key ?? mark.key,
            })),
          }
        : item.result,
    };
  }
  if (!wordFieldsFor(view.publicContent)) return;
  return { view, display, store, replay, instruction: inline.question };
}
