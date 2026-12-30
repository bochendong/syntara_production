import { lazy, Suspense, useCallback } from 'react';
import { tableCellKey } from '../../../../../lib/problem-bank/table-problem';
import type { ProblemContentLanguage } from '../../lib/problem-language';
import type { WordAnswerTable } from '../chat-rich/word-table-answer';
import type { WordAttemptData } from './word-attempt-data';
import { answerColumnOffset, editableAnswerCell } from './written-grid';

const WrittenAnswer = lazy(() => import('../handout/WrittenAnswer'));

// Always rebuild the question's fixed cells from the same schema as the draft.
// A saved DOCX contributes rich editable runs, never the question layout.
export function WordReviewTable({
  grid,
  locale,
  marks,
  wordDocx,
}: {
  grid: WordAnswerTable;
  locale: ProblemContentLanguage;
  marks?: WordAttemptData['marks'];
  wordDocx?: string;
}) {
  const table = grid.content;
  const zh = locale === 'zh-CN';
  // Word repaints table fragments when the reader zooms or repaginates.
  const decorate = useCallback(
    (root: HTMLDivElement | null) => {
      if (!root || !marks) return;
      const offset = answerColumnOffset(table);
      const paint = () => {
        for (const el of root.querySelectorAll<HTMLElement>('.ts-tchrome-cell[data-sd-cell-id]')) {
          const match = /\.r(\d+)\.c(\d+)$/.exec(el.dataset.sdCellId ?? '');
          if (!match) continue;
          const i = Number(match[1]) - 1,
            j = Number(match[2]) - offset;
          if (!editableAnswerCell(table, i, j)) continue;
          const correct = marks[tableCellKey(table.rows[i].id, table.columns[j].id)];
          if (typeof correct === 'boolean') el.dataset.mark = String(correct);
          else delete el.dataset.mark;
        }
      };
      paint();
      const observer = new MutationObserver(paint);
      observer.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-sd-cell-id'],
      });
      return () => observer.disconnect();
    },
    [marks, table],
  );
  return (
    <div className="word-review-table" ref={decorate}>
      <Suspense fallback={zh ? '正在打开表格…' : 'Opening table…'}>
        <WrittenAnswer
          key={wordDocx ?? JSON.stringify(grid.cells)}
          grid={grid}
          answer={{ kind: 'table', cells: grid.cells, wordDocx }}
          preview
          previewLabel={
            marks
              ? zh
                ? '作答记录正文'
                : 'Submitted answer'
              : zh
                ? '参考答案'
                : 'Reference answer'
          }
        />
      </Suspense>
    </div>
  );
}
