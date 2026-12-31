import { Check } from 'lucide-react';
import { createPortal } from 'react-dom';
import {
  racketAnswerSpec,
  racketTableAnswerSource,
} from '../../../../../lib/problem-bank/racket-answer';
import { tableAnswerKeys, tableCellKey } from '../../../../../lib/problem-bank/table-problem';
import { problemOptions } from '../../data/local-problem-grading';
import type { LocalProblem } from '../../domain/models';
import { renderMathToHtml } from '../../lib/math-engine';
import type { ProblemContentLanguage } from '../../lib/problem-language';
import type { WordAnswerTable } from '../chat-rich/word-table-answer';
import { useWordReviewGrid } from '../word-editor/WordResponseLayer';
import { NativeTableAnswer } from './native-table-answer';
import { WordReviewTable } from './WordReviewTable';
import { CodeReferenceEditor } from '../../../../../lib/code/slots';
import { ProblemMemoryModel } from './problem-memory-diagram';
import { MemoryCanvas } from '../MemoryCanvas';
import { asCodeContent, displayedOptions, memoryModelReference } from './problem-presentation';
import { ProblemImageAssets, ProblemRichText } from './problem-rich-text';
import { isTableEquation } from './table-equation';
import { optionLetter } from './ut/edition';
import { questionImages } from './word-exam-prompt';
import { racketBooleanTable } from './word-racket-choices';
import { wordControlTable, wordSolutionContent, wordSolutionGrid } from './word-solution-data';
import { CodeBlock, InlineCode } from '../../../../../lib/code';
import './word-solution.css';

type Props = {
  problem: LocalProblem;
  locale: ProblemContentLanguage;
  selectedIds?: string[];
  table?: WordAnswerTable;
  overview?: string;
  inline?: boolean;
  overviewContent?: LocalProblem['publicContent'];
};

function ChoiceSolution({
  problem,
  locale,
  selectedIds = [],
  correct,
}: Props & { correct: string[] }) {
  const zh = locale === 'zh-CN';
  return (
    <div
      className="native-problem-practice-choices"
      role="list"
      aria-label={zh ? '选项' : 'Options'}
    >
      {displayedOptions(problem, selectedIds).map(({ id, label }) => {
        const right = correct.includes(id);
        const printed = id === problem.grading.handoutChoice;
        const selected = selectedIds.includes(id);
        return (
          <div
            key={id}
            role="listitem"
            className="native-problem-choice"
            data-correct={right || undefined}
            data-selected={selected || undefined}
          >
            <strong>{optionLetter(problem, id)}</strong>
            <span>
              <ProblemRichText
                optionId={id}
                content={label}
                wordChoice
                choicePrompt={String(problem.publicContent.stem ?? '')}
              />
            </span>
            {(right || selected || printed) && (
              <small>
                {printed && <span>{zh ? '原稿答案' : 'Handout answer'}</span>}
                {selected && <span>{zh ? '你的选择' : 'Your choice'}</span>}
                {right && (
                  <span>
                    <Check aria-hidden="true" />
                    {zh ? '正确答案' : 'Correct answer'}
                  </span>
                )}
              </small>
            )}
          </div>
        );
      })}
    </div>
  );
}

function cellValue({ value, code }: { value: string; code: boolean }) {
  if (!value) return '—';
  if (code) return value;
  const expression = /^\$(.+)\$$/.exec(value)?.[1];
  return expression || isTableEquation(value) ? (
    <span dangerouslySetInnerHTML={{ __html: renderMathToHtml(expression ?? value) }} />
  ) : (
    value
  );
}

function GridSolution({ table, locale }: { table: WordAnswerTable; locale: Props['locale'] }) {
  const { cells, continued, inline } = useWordReviewGrid();
  if (inline) return <WordReviewTable grid={table} locale={locale} />;
  const grid = wordSolutionGrid(table);
  return (
    <>
      {cells.map(({ node, id }, index) => {
        const key = /\.(r\d+\.c\d+)$/.exec(id)?.[1];
        const cell = key && grid.get(key);
        if (!cell) return null;
        return createPortal(
          <span
            className="word-solution-cell"
            data-continued={continued.has(key) || undefined}
            data-code={cell.code || undefined}
            data-missing={!cell.value || undefined}
          >
            <span>{cellValue(cell)}</span>
          </span>,
          node,
          id + ':' + index,
        );
      })}
      {/* SuperDoc's painted pages are hidden from screen readers. */}
      <dl className={continued.size ? 'word-grid-continuation' : 'sr-only'}>
        {Array.from(grid, ([key, cell]) => (
          <div key={key} className={continued.size && !continued.has(key) ? 'sr-only' : undefined}>
            <dt>
              {cell.row} · {cell.header}
            </dt>
            <dd data-code={(continued.has(key) && cell.code) || undefined}>{cellValue(cell)}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function ControlSolution({
  table,
  locale,
}: {
  table: WordAnswerTable;
  locale: ProblemContentLanguage;
}) {
  const { content, cells } = table;
  const spec = racketAnswerSpec(content);
  if (spec) {
    const statements = racketBooleanTable(content);
    const column = statements?.columns.find((c) => c.role === 'answer');
    if (statements && column)
      return (
        <div className="word-racket-choices">
          {statements.rows.map((row) => (
            <div key={row.id}>
              <span>{row.cells.statement}</span>
              <InlineCode code={cells[tableCellKey(row.id, column.id)] || '—'} language="racket" />
            </div>
          ))}
        </div>
      );
    if (tableAnswerKeys(content).every((key) => cells[key]?.trim())) {
      return (
        <CodeBlock
          className="word-answer-code"
          lineNumbers
          language="racket"
          code={racketTableAnswerSource(content, spec, cells)}
        />
      );
    }
  }
  return (
    <NativeTableAnswer
      content={content}
      values={cells}
      locale={locale}
      reference
      onChange={() => {}}
    />
  );
}

function explanationBlock({
  title,
  text,
  content,
}: {
  title: string;
  text?: string;
  content?: LocalProblem['publicContent'];
}) {
  const images =
    content &&
    questionImages(content)?.filter((image) => image.role === 'explanation' && image.src?.trim());
  if (!text && !images?.length) return null;
  return (
    <div className="word-solution-explanation">
      <h4>{title}</h4>
      <ProblemRichText content={text} wordSolution />
      <ProblemImageAssets images={images} />
    </div>
  );
}

// Combine part and overall explanations, including image-only solutions.
export function wordSolutionPanels(props: Props) {
  const { problem, locale, overview, overviewContent } = props;
  const handout = problem.id?.startsWith('word-handout:');
  const zh = locale === 'zh-CN';
  const ids = problem.grading.correctOptionIds;
  const correct =
    problem.type === 'choice' && Array.isArray(ids)
      ? problemOptions(problem)
          .filter(({ id }) => ids.includes(id))
          .map(({ id }) => id)
      : [];
  const { answer, code, explanation: analysis } = wordSolutionContent(problem, locale);
  const solution = <WordSolution {...props} correct={correct} answer={answer} code={code} />;
  if (problem.type === 'code') return { solution, explanation: null };
  const part = explanationBlock({
    title: zh ? '解析' : 'Explanation',
    text: analysis,
    content: handout && problem.type !== 'choice' ? undefined : problem.publicContent,
  });
  const overall = explanationBlock({
    title: zh ? '全题解析' : 'Overall explanation',
    text: overview === analysis || overview === answer ? undefined : overview,
    content: overviewContent,
  });
  return {
    solution,
    explanation:
      part || overall ? (
        <>
          {part}
          {overall}
        </>
      ) : handout || props.inline ? null : (
        explanationBlock({
          title: zh ? '解析' : 'Explanation',
          text: zh ? '暂无解析。' : 'No explanation available.',
        })
      ),
  };
}

export function WordSolution({
  problem,
  inline,
  locale,
  selectedIds,
  table,
  correct,
  answer,
  code,
}: Props & { correct: string[]; answer: string; code: string }) {
  const zh = locale === 'zh-CN';
  const title = zh ? '参考答案' : 'Reference answer';
  const choice = problem.type === 'choice';
  const handoutImages =
    !choice && problem.type !== 'code' && problem.id?.startsWith('word-handout:')
      ? questionImages(problem.publicContent)?.filter((image) => image.role === 'explanation')
      : undefined;
  const memory = memoryModelReference(problem);
  const control = !table && wordControlTable(problem);
  const hasKey = !!(
    answer ||
    code ||
    memory ||
    problem.grading.handoutChoice ||
    handoutImages?.length ||
    (choice &&
      problem.id?.startsWith('word-handout:') &&
      (problem.grading.analysis ||
        questionImages(problem.publicContent)?.some(
          (image) => image.role === 'explanation' && image.src,
        ))) ||
    correct.length ||
    (table && Object.keys(table.cells).length) ||
    (control && Object.keys(control.cells).length)
  );
  return (
    <section
      className="word-response word-solution"
      data-grid={!!table || undefined}
      data-multiple={problem.publicContent.selectionMode === 'multiple' || undefined}
      aria-label={title}
    >
      {problem.type === 'code' && code ? (
        <CodeReferenceEditor content={problem.publicContent} code={code} locale={locale} />
      ) : table ? (
        <GridSolution table={table} locale={locale} />
      ) : control ? (
        <ControlSolution table={control} locale={locale} />
      ) : choice ? (
        <ChoiceSolution
          problem={problem}
          locale={locale}
          selectedIds={selectedIds}
          correct={correct}
        />
      ) : memory && (inline || problem.publicContent.handoutMemoryGraph) ? (
        <MemoryCanvas
          diagram={memory.diagram}
          values={memory.values}
          paperPreview={inline}
          readOnly
        />
      ) : memory ? (
        <ProblemMemoryModel
          diagram={memory.diagram}
          locale={locale}
          referenceValues={memory.values}
        />
      ) : (
        <>
          <ProblemRichText content={answer} wordSolution />
          {handoutImages?.length ? <ProblemImageAssets images={handoutImages} /> : null}
          {code && (
            <CodeBlock
              className="word-answer-code"
              lineNumbers
              code={code}
              language={
                problem.publicContent.racketAnswer
                  ? 'racket'
                  : asCodeContent(problem.publicContent).language
              }
            />
          )}
        </>
      )}
      {!hasKey && (
        <p className="word-solution-missing">
          {zh ? '暂无参考答案。' : 'No reference answer available.'}
        </p>
      )}
    </section>
  );
}
