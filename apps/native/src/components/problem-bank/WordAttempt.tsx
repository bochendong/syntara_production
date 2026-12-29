import {
  CSC108_TEST_DESIGN_KEYS,
  isCsc108TestDesign,
  testDesignTitles,
} from '../../../../../lib/problem-bank/csc108-test-design';
import { MemoryCanvas } from '../MemoryCanvas';
import { needsWidePaper } from '../memory-graph';
import { combineSketch, drawingBase } from '../memory-sketch';
import { NativeTableAnswer } from './native-table-answer';
import { lazy, Suspense, useCallback, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { readProblemMemoryDiagram } from '../../../../../lib/problem-bank/memory-diagram';
import { tableCellKey } from '../../../../../lib/problem-bank/table-problem';
import type { NotebookProblemPublicTable } from '../../../../../lib/problem-bank/schema';
import {
  handwritingPages,
  INK_HEIGHT,
  INK_WIDTH,
  redrawInk,
  type InkStroke,
} from '../../data/handwriting-draft';
import { displayedOptions } from './problem-presentation';
import type { LocalProblem } from '../../domain/models';
import { renderMathToHtml } from '../../lib/math-engine';
import type { ProblemContentLanguage } from '../../lib/problem-language';
import { useWordReviewGrid } from '../word-editor/WordResponseLayer';
import { ProblemMemoryModel } from './problem-memory-diagram';
import { ProblemRichText } from './problem-rich-text';
import { isTableEquation } from './table-equation';
import { optionLetter } from './ut/edition';
import type { WordAttemptData } from './word-attempt-data';
import type { WordFields } from './word-fields';
import { racketBooleanTable } from './word-racket-choices';
import { wordSolutionGrid } from './word-solution-data';
import { CodeBlock, Console, InlineCode } from '../../../../../lib/code';
import { WordInlineBlanks } from './WordInlineBlanks';
import {
  answerColumnOffset,
  editableAnswerCell,
  writtenGrid,
  writtenGridCells,
  writtenNotes,
} from './written-grid';
import './word-solution.css';
import './word-attempt.css';

type Props = {
  problem: LocalProblem;
  locale: ProblemContentLanguage;
  fields?: WordFields;
  matrix?: ReturnType<typeof writtenGrid>;
  data: WordAttemptData;
  paperAttemptId?: string;
};

function markIcon(mark: boolean | undefined, zh: boolean) {
  if (typeof mark !== 'boolean') return null;
  const label = mark ? (zh ? '正确' : 'Correct') : zh ? '错误' : 'Incorrect';
  return (
    <span className="word-attempt-mark" role="img" aria-label={label} data-mark={mark}>
      {mark ? '✓' : '✗'}
    </span>
  );
}

function fieldValue(value: string) {
  return isTableEquation(value) ? (
    <span dangerouslySetInnerHTML={{ __html: renderMathToHtml(value) }} />
  ) : (
    value || '—'
  );
}

// Word repaints table fragments when the reader zooms or repaginates.
// Decorate only graded cells, without replacing the saved runs or pictures.
function RecordedGrid({ fields, data, locale }: Props & { fields: WordFields }) {
  const table = fields.table;
  const decorate = useCallback(
    (root: HTMLDivElement | null) => {
      if (!root) return;
      const offset = answerColumnOffset(table);
      const paint = () => {
        for (const el of root.querySelectorAll<HTMLElement>('.ts-tchrome-cell[data-sd-cell-id]')) {
          const match = /\.r(\d+)\.c(\d+)$/.exec(el.dataset.sdCellId ?? '');
          if (!match) continue;
          const i = Number(match[1]) - 1,
            j = Number(match[2]) - offset;
          if (!editableAnswerCell(table, i, j)) continue;
          const correct = data.marks[tableCellKey(table.rows[i].id, table.columns[j].id)];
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
    [data.marks, table],
  );
  const docx = data.answer.wordDocx;
  return (
    <div ref={decorate}>
      <Suspense fallback={locale === 'zh-CN' ? '正在打开表格…' : 'Opening table…'}>
        <WrittenPreview
          key={docx}
          answer={{ kind: 'table', cells: data.answer.cells ?? {}, wordDocx: docx }}
          preview
        />
      </Suspense>
    </div>
  );
}

function TableReplay({
  content,
  data,
  locale,
  values,
}: Pick<Props, 'data' | 'locale'> & {
  content: NotebookProblemPublicTable;
  values: Record<string, string>;
}) {
  // The table iterates its declared rows and columns. Never print raw storage
  // keys, substitute accepted answers, or expose cells from a different part.
  return (
    <NativeTableAnswer
      content={content}
      values={values}
      results={Object.entries(data.marks).flatMap(([key, correct]) =>
        correct === undefined ? [] : [{ key, correct }],
      )}
      disabled
      reference
      locale={locale}
      onChange={() => {}}
    />
  );
}

function GridAttempt({ fields, data, locale }: Props & { fields: WordFields }) {
  const { cells, continued, inline } = useWordReviewGrid();
  const content = fields.table;
  const values = fields.toCells(data.answer.cells);
  if (inline) return <TableReplay content={content} data={data} locale={locale} values={values} />;
  const grid = wordSolutionGrid({ content, cells: values });
  const zh = locale === 'zh-CN';
  function markAt(key: string, row: number) {
    const column = Number(key.split('.c')[1]);
    return data.marks[
      tableCellKey(
        content.rows[row - 1].id,
        content.columns[column - answerColumnOffset(content)].id,
      )
    ];
  }
  return (
    <>
      {cells.map(({ node, id }, index) => {
        const key = /\.(r\d+\.c\d+)$/.exec(id)?.[1];
        const cell = key && grid.get(key);
        if (!cell) return null;
        const mark = markAt(key, cell.row);
        // Always cover the whole editable column, including unanswered cells.
        return createPortal(
          <span
            className="word-solution-cell word-attempt-cell"
            data-continued={continued.has(key) || undefined}
            data-code={cell.code || undefined}
            data-mark={mark}
          >
            <span>{fieldValue(cell.value)}</span>
            {markIcon(mark, zh)}
          </span>,
          node,
          id + ':' + index,
        );
      })}
      <dl className={continued.size ? 'word-grid-continuation' : 'sr-only'}>
        {Array.from(grid, ([key, cell]) => (
          <div key={key} className={continued.size && !continued.has(key) ? 'sr-only' : undefined}>
            <dt>
              {cell.row} · {cell.header}
            </dt>
            <dd data-code={(continued.has(key) && cell.code) || undefined}>
              {cell.value || '—'} {markIcon(markAt(key, cell.row), zh)}
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function ChoiceAttempt({ problem, locale, data }: Props) {
  const zh = locale === 'zh-CN';
  return (
    <div
      className="native-problem-practice-choices"
      role="list"
      aria-label={zh ? '选项' : 'Options'}
    >
      {displayedOptions(problem, data.answer.selectedOptionIds).map(({ id, label }) => {
        const selected = data.answer.selectedOptionIds?.includes(id);
        const mark = selected ? data.marks[id] : undefined;
        return (
          <div
            key={id}
            role="listitem"
            className="native-problem-choice"
            data-mark={mark}
            data-selected={selected || undefined}
          >
            <strong>{optionLetter(problem, id)}</strong>
            <span>
              <ProblemRichText
                content={label}
                wordChoice
                choicePrompt={String(problem.publicContent.stem ?? '')}
              />
            </span>
            {selected && (
              <small>
                {zh ? '已选' : 'Selected'} {markIcon(mark, zh)}
              </small>
            )}
          </div>
        );
      })}
    </div>
  );
}

function InkPage({ strokes, label }: { strokes: InkStroke[]; label: string }) {
  const draw = useCallback(
    (node: HTMLCanvasElement | null) => {
      const context = node?.getContext('2d');
      if (context) redrawInk(context, strokes);
    },
    [strokes],
  );
  return (
    <canvas
      className="word-attempt-page"
      width={INK_WIDTH}
      height={INK_HEIGHT}
      aria-label={label}
      ref={draw}
    />
  );
}

export function wordAnswerMedia(answer: WordAttemptData['answer'], locale: ProblemContentLanguage) {
  const zh = locale === 'zh-CN';
  const images = answer.images ?? [];
  const pages = !images.length && answer.handwriting ? handwritingPages(answer.handwriting) : [];
  const omitted = !images.length && !pages.length && answer.hasImages;
  if (images.length || pages.length || omitted) {
    // Keep the text and all submitted sheets inside the same Word answer frame.
    return (
      <div className="prose word-attempt-media">
        {answer.text && <ProblemRichText content={answer.text} />}
        {images.map((image, i) => (
          <img
            className="word-attempt-page"
            key={image.id ?? i}
            src={image.dataUrl}
            alt={image.name || (zh ? '作答图片' : 'Submitted image')}
          />
        ))}
        {pages.map((page, i) => (
          <InkPage
            key={page.imageId ?? i}
            strokes={page.strokes}
            label={zh ? '手写作答' : 'Handwritten answer'}
          />
        ))}
        {omitted && (
          <p>
            {zh
              ? '这次作答的图片未保存在本机。'
              : 'This device has no saved copy of the submitted images.'}
          </p>
        )}
      </div>
    );
  }
  return null;
}

function WrittenAttempt({ problem, data, locale, matrix, paperAttemptId }: Props) {
  const zh = locale === 'zh-CN';
  const { answer, marks } = data;
  const { language, racketAnswer } = problem.publicContent;
  const statements = racketBooleanTable(problem.publicContent);
  const code = answer.code ?? answer.sourceCode ?? (racketAnswer ? answer.text : undefined);
  const memory = readProblemMemoryDiagram(problem.publicContent);
  if (
    memory?.editable &&
    (paperAttemptId || answer.drawing || problem.publicContent.handoutMemoryGraph)
  ) {
    const { free, sketch, layout } = answer.drawing ?? {};
    const diagram = sketch
      ? combineSketch(drawingBase(memory.diagram, !!free), sketch)
      : memory.diagram;
    return (
      <MemoryCanvas
        key={paperAttemptId}
        readOnly
        marks={free ? undefined : marks}
        diagram={diagram}
        values={{ ...answer.blanks, ...sketch?.values }}
        paperPreview
        widePaper={needsWidePaper(memory.diagram)}
        initialLayout={() => layout}
      />
    );
  }
  if (answer.wordDocx)
    return (
      <Suspense fallback={answer.text}>
        <WrittenPreview
          key={answer.wordDocx}
          answer={{ kind: 'text', text: answer.text ?? '', wordDocx: answer.wordDocx }}
          preview
        />
      </Suspense>
    );
  const media = wordAnswerMedia(answer, locale);
  if (media) return media;
  const fields = Object.entries(answer.blanks ?? answer.cells ?? {});
  const column = statements?.columns.find(({ role }) => role === 'answer');
  if (statements && column && fields.length) {
    return (
      <div className="word-racket-choices">
        {statements.rows.map(({ id, cells }) => {
          const key = tableCellKey(id, column.id);
          return (
            <div key={id}>
              <span>{cells.statement}</span>
              <InlineCode code={answer.cells?.[key] || '—'} language="racket" />
              {markIcon(marks[key], zh)}
            </div>
          );
        })}
      </div>
    );
  }
  if (!answer.text && !code && !fields.length && !memory?.editable)
    return <p>{data.missing ? '—' : zh ? '没有保存作答内容。' : 'No saved answer.'}</p>;
  if (answer.cells && isCsc108TestDesign(problem))
    return (
      <div>
        {CSC108_TEST_DESIGN_KEYS.map((key, index) => (
          <section key={key}>
            <h4>
              {testDesignTitles[locale][index]} {markIcon(marks[key], zh)}
            </h4>
            <CodeBlock className="word-answer-code" lineNumbers code={answer.cells?.[key] || '—'} />
          </section>
        ))}
      </div>
    );
  // Tables with dedicated controls (choices, shell traces) have no Word
  // grid. Their saved values still belong in the original cells.
  if (
    problem.type === 'table' &&
    answer.cells &&
    !racketAnswer &&
    Array.isArray(problem.publicContent.columns) &&
    Array.isArray(problem.publicContent.rows)
  )
    return (
      <TableReplay
        content={problem.publicContent as NotebookProblemPublicTable}
        data={data}
        locale={locale}
        values={answer.cells}
      />
    );
  const grid = matrix ?? writtenGrid(problem.publicContent);
  if (grid && answer.text) {
    const { table } = grid;
    const cells = writtenGridCells(table, answer.text);
    if (Object.keys(cells).length > 1)
      return (
        <div className="prose">
          <table className="w-full table-fixed border-collapse">
            <thead>
              <tr>
                {table.columns.map((column) => (
                  <th className="border border-slate-200 bg-slate-50 p-2" key={column.id}>
                    <ProblemRichText content={column.header} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, i) => (
                <tr key={row.id}>
                  {table.columns.map((column, j) => (
                    <td className="break-words border border-slate-200 p-2" key={column.id}>
                      {!editableAnswerCell(table, i, j) ? (
                        <ProblemRichText content={row.cells[column.id]} />
                      ) : (
                        cells[tableCellKey(row.id, column.id)]
                          .split('\n')
                          .map((value, i) => <div key={i}>{fieldValue(value)}</div>)
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {cells[writtenNotes] && <ProblemRichText content={cells[writtenNotes]} />}
        </div>
      );
  }
  return (
    <>
      {answer.text && !racketAnswer && <ProblemRichText content={answer.text} />}
      {code && (
        <CodeBlock
          className="word-answer-code"
          lineNumbers
          code={code}
          language={racketAnswer ? 'racket' : typeof language === 'string' ? language : undefined}
        />
      )}
      {memory?.editable ? (
        <ProblemMemoryModel
          diagram={memory.diagram}
          locale={locale}
          referenceValues={answer.blanks ?? {}}
          renderReadOnlyValue={(id, value) => (
            <span>
              {value || '—'} {markIcon(marks[id], zh)}
            </span>
          )}
        />
      ) : null}
      {!memory?.editable && !!fields.length && (
        <dl className="word-attempt-fields">
          {fields.map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>
                {fieldValue(value)} {markIcon(marks[key], zh)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}

function WordAttempt(props: Props) {
  const { fields, data, locale, problem } = props;
  return (
    <section
      className="word-response word-solution word-attempt"
      data-grid={fields?.kind === 'table' || undefined}
      data-multiple={problem.publicContent.selectionMode === 'multiple' || undefined}
      aria-label={locale === 'zh-CN' ? '历史作答' : 'Submitted answer'}
    >
      {fields?.kind === 'table' && data.answer.wordDocx ? (
        <RecordedGrid {...props} fields={fields} />
      ) : data.answer.wordDocx ||
        (problem.publicContent.handoutConverted &&
          (data.answer.text || data.answer.handwriting || data.answer.images?.length)) ? (
        <WrittenAttempt {...props} />
      ) : fields?.kind === 'table' ? (
        <GridAttempt {...props} fields={fields} />
      ) : fields?.inline ? (
        <WordInlineBlanks
          content={fields.inline}
          values={data.answer.blanks}
          locale={locale}
          marks={data.marks}
        />
      ) : problem.type === 'choice' ? (
        <ChoiceAttempt {...props} />
      ) : (
        <WrittenAttempt {...props} />
      )}
    </section>
  );
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : undefined);

function AttemptFeedback({ data, locale }: Props) {
  const zh = locale === 'zh-CN';
  const { status, score, result } = data;
  const labels: Record<string, string> = {
    passed: zh ? '正确' : 'Correct',
    partial: zh ? '部分正确' : 'Partially correct',
    failed: zh ? '错误' : 'Incorrect',
    error: zh ? '判题异常' : 'Grading error',
    pending: result.event
      ? zh
        ? '快照 · 未评分'
        : 'Snapshot · Ungraded'
      : zh
        ? '待批改'
        : 'Pending review',
  };
  const server = record(result.serverCodeResult ?? result);
  const summary = record(server.publicSummary);
  const hiddenSummary = record(server.secretSummary);
  const checks = Array.isArray(server.designRecipe)
    ? server.designRecipe
        .map(record)
        .filter((item) => typeof item.passed === 'boolean' && text(item.id))
    : [];
  const cases =
    Array.isArray(server.publicCases) && server.publicCases.length
      ? server.publicCases
      : server.caseResults;
  const tests = Array.isArray(cases)
    ? cases
        .map(record)
        .filter(
          (item) =>
            typeof item.passed === 'boolean' &&
            item.hidden !== true &&
            item.visibility !== 'hidden',
        )
    : [];
  const feedback = text(result.feedback) ?? text(server.feedback);
  return (
    <div className="word-solution-explanation word-attempt-feedback">
      <h4>
        {(status === 'passed' || status === 'failed') && (
          <span aria-hidden="true">{markIcon(status === 'passed', zh)}</span>
        )}
        {data.missing
          ? zh
            ? '本次未作答'
            : 'No answer submitted'
          : (labels[status] ?? (zh ? '作答记录' : 'Submission'))}
        {typeof score === 'number' &&
          Number.isFinite(score) &&
          ' · ' + Math.round(score * 100) + '%'}
      </h4>
      {feedback && <ProblemRichText content={feedback} />}
      {text(result.aiGradingError) && (
        <p>
          {zh ? 'AI 批改未完成' : 'AI grading incomplete'} · {text(result.aiGradingError)}
        </p>
      )}
      {typeof summary.passed === 'number' && typeof summary.total === 'number' && (
        <p>
          {zh ? '公开测试' : 'Public tests'} {summary.passed}/{summary.total}
        </p>
      )}
      {typeof hiddenSummary.passed === 'number' && typeof hiddenSummary.total === 'number' && (
        <p>
          {zh ? '隐藏测试' : 'Hidden tests'} {hiddenSummary.passed}/{hiddenSummary.total}
        </p>
      )}
      {tests.map((test, i) => (
        <div className="word-attempt-test" key={i}>
          {markIcon(test.passed as boolean, zh)}
          <div>
            <code>
              {text(test.description) ?? text(test.id) ?? (zh ? '测试 ' : 'Test ') + (i + 1)}
            </code>
            {text(test.actual) && (
              <Console>
                {zh ? '实际输出：' : 'Output: '}
                {text(test.actual)}
              </Console>
            )}
            {text(test.stdout) && <Console>{text(test.stdout)}</Console>}
            {text(test.error) && <Console error>{text(test.error)}</Console>}
          </div>
        </div>
      ))}
      {!!checks.length && (
        <p>
          {zh ? '设计配方' : 'Design recipe'} {checks.filter((c) => c.passed).length}/
          {checks.length}
        </p>
      )}
      {checks.map((check, i) => (
        <div className="word-attempt-test" key={i}>
          {markIcon(check.passed as boolean, zh)}
          <div>
            <code>{[text(check.target), text(check.id)].filter(Boolean).join(' · ')}</code>
            {text(check.detail) && <Console>{text(check.detail)}</Console>}
          </div>
        </div>
      ))}
    </div>
  );
}

export function wordAttemptPanels(props: Props): { solution: ReactNode; explanation: ReactNode } {
  return { solution: <WordAttempt {...props} />, explanation: <AttemptFeedback {...props} /> };
}

const WrittenPreview = lazy(() => import('../handout/WrittenAnswer'));
