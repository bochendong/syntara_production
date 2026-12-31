import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Eye, History, ListChecks, Pencil, RotateCcw, SendHorizontal } from 'lucide-react';
import { readProblemMemoryDiagram } from '../../../../../lib/problem-bank/memory-diagram';
import type { LocalProblem } from '../../domain/models';
import { problemOptions } from '../../data/local-problem-grading';
import { GlassSpinner } from '../GlassLoadMore';
import { memoryModelReference } from '../problem-bank/problem-presentation';
import {
  wordSolutionContent,
  wordSolutionTable,
  wordControlTable,
} from '../problem-bank/word-solution-data';
import type { wordFieldsFor } from '../problem-bank/word-fields';
import { questionImages } from '../problem-bank/word-exam-prompt';
import './handout-response.css';

export function hasWordReference(
  problem: LocalProblem,
  fields: ReturnType<typeof wordFieldsFor>,
  reference = wordSolutionContent(problem, 'zh-CN'),
  correctOptionIds?: unknown,
) {
  const { publicContent } = problem;
  const memory = readProblemMemoryDiagram(publicContent);
  if (reference.code || reference.answer) return true;
  if (problem.type === 'code') return false;
  if (memory?.editable) return !!memoryModelReference(problem);
  if (problem.type === 'choice') {
    const ids = correctOptionIds ?? problem.grading.correctOptionIds;
    return problemOptions(problem).some(
      ({ id }) => id === problem.grading.handoutChoice || (Array.isArray(ids) && ids.includes(id)),
    );
  }
  if (questionImages(publicContent)?.some((im) => im.role === 'explanation' && im.src?.trim()))
    return true;
  const table = wordSolutionTable(problem, fields) ?? wordControlTable(problem);
  return !!table && Object.values(table.cells).some((value) => value?.trim());
}
export type AnswerTests = { active: boolean; toggle: () => void };

export function AnswerHeading({
  show,
  graded,
  submitted,
  history,
  tests,
  returnToAnswer,
  hint,
  feedback,
  verdict,
  part,
  busy,
  submitting = busy,
  progress,
  canSubmit,
  hasKey,
  submit,
  toggleAnswer,
  showHistory,
  reset,
}: {
  show: boolean;
  graded?: boolean;
  submitted?: { reference: boolean; toggle: () => void };
  history?: ReactNode;
  tests?: AnswerTests;
  returnToAnswer: () => void;
  hint?: ReactNode;
  feedback?: ReactNode;
  verdict?: string;
  part?: boolean;
  busy: boolean;
  submitting?: boolean;
  progress?: ReactNode;
  canSubmit: boolean;
  hasKey: boolean;
  submit: () => void;
  toggleAnswer: () => void;
  showHistory: () => void;
  reset: () => void;
}) {
  const activeButton = useRef<HTMLButtonElement>(null);
  const inHistory = !!history;
  const inSolution = submitted ? submitted.reference : show && !inHistory && !graded;
  useLayoutEffect(() => {
    // After an asynchronous save the button may have lost focus while
    // disabled. Keep Esc local without revealing a different paper region.
    if (show && !submitted && document.activeElement === document.body)
      activeButton.current?.focus({ preventScroll: true });
  }, [show, inHistory, submitted]);
  return (
    <div className="hl-heading">
      {show && (
        <div className="hl-caption">
          <strong>{inSolution ? '参考答案' : inHistory ? '作答记录' : '你的作答'}</strong>
          {history}
        </div>
      )}
      {!show && progress && <span className="hl-caption">{progress}</span>}
      {!submitted && (
        <span className="hl-caption" inert={show || !!progress}>
          <strong>{tests?.active ? '测试' : '作答'}</strong>
          {hint && !feedback && <small>{hint}</small>}
          {feedback && (
            <span className="hl-feedback" data-status={verdict} role="status">
              {feedback}
            </span>
          )}
        </span>
      )}
      {(!submitted || hasKey) && (
        <div className="hl-tools" role="group" aria-label={part ? '小问操作' : '本题操作'}>
          {!submitted && tests && (
            <button
              type="button"
              title={tests.active ? '返回代码' : '查看测试'}
              disabled={busy}
              aria-pressed={tests.active}
              onClick={tests.toggle}
            >
              <ListChecks />
              测试
            </button>
          )}
          {hasKey && (
            <button
              ref={inSolution ? activeButton : undefined}
              type="button"
              title={inSolution ? (submitted ? '查看作答' : '收起答案 (Esc)') : '查看参考答案'}
              disabled={busy}
              aria-pressed={inSolution}
              onClick={submitted?.toggle ?? (inSolution ? returnToAnswer : toggleAnswer)}
            >
              <Eye />
              {submitted && inSolution ? '查看作答' : '答案'}
            </button>
          )}
          {!submitted && (
            <>
              <button
                ref={inHistory ? activeButton : undefined}
                type="button"
                title={inHistory ? '收起记录 (Esc)' : '提交记录'}
                disabled={busy}
                aria-pressed={inHistory}
                onClick={inHistory ? returnToAnswer : showHistory}
              >
                <History />
                记录
              </button>
              <button
                type="button"
                title={part ? '重置当前小问' : '重置本题作答'}
                disabled={show || busy}
                onClick={reset}
              >
                <RotateCcw />
                重置
              </button>
              {graded ? (
                <button
                  type="button"
                  ref={activeButton}
                  className="hl-send"
                  disabled={busy}
                  onClick={returnToAnswer}
                >
                  <Pencil /> 修改作答
                </button>
              ) : (
                <button
                  type="button"
                  className="hl-send"
                  disabled={show || busy || !canSubmit}
                  aria-label={submitting && !show ? '提交中' : undefined}
                  onClick={() => void submit()}
                >
                  {submitting && !show ? <GlassSpinner size={15} /> : <SendHorizontal />}
                  提交
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
