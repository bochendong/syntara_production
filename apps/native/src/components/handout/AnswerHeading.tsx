import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ArrowLeft, Eye, History, RotateCcw, SendHorizontal } from 'lucide-react';
import { readProblemMemoryDiagram } from '../../../../../lib/problem-bank/memory-diagram';
import type { LocalProblem } from '../../domain/models';
import { problemOptions } from '../../data/local-problem-grading';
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
export function AnswerHeading({
  show,
  history,
  returnToAnswer,
  hint,
  feedback,
  verdict,
  part,
  busy,
  canSubmit,
  hasKey,
  submit,
  toggleAnswer,
  showHistory,
  reset,
}: {
  show: boolean;
  history?: ReactNode;
  returnToAnswer: () => void;
  hint?: ReactNode;
  feedback?: ReactNode;
  verdict?: string;
  part?: boolean;
  busy: boolean;
  canSubmit: boolean;
  hasKey: boolean;
  submit: () => void;
  toggleAnswer: () => void;
  showHistory: () => void;
  reset: () => void;
}) {
  const back = useRef<HTMLButtonElement>(null);
  const inHistory = !!history;
  useLayoutEffect(() => {
    // After an asynchronous save the button may have lost focus while
    // disabled. Keep Esc local without revealing a different paper region.
    if (show && document.activeElement === document.body)
      back.current?.focus({ preventScroll: true });
  }, [show, inHistory]);
  return (
    <div className="hl-heading">
      <strong>{history ? '作答记录' : show ? '参考答案' : '作答'}</strong>
      {history}
      {hint && !show && !feedback && <small>{hint}</small>}
      {feedback && !show && (
        <span className="hl-feedback" data-status={verdict} role="status">
          {feedback}
        </span>
      )}
      <div className="hl-tools" role="group" aria-label={part ? '小问操作' : '本题操作'}>
        {!show && (
          <button
            type="button"
            className="hl-send"
            disabled={busy || !canSubmit}
            onClick={() => void submit()}
          >
            <SendHorizontal />
            {busy ? '提交中' : '提交'}
          </button>
        )}
        {hasKey && (!show || inHistory) && (
          <button
            key="solution"
            type="button"
            title="查看参考答案"
            disabled={busy}
            aria-pressed={false}
            onClick={toggleAnswer}
          >
            <Eye />
            答案
          </button>
        )}
        {!history && (
          <button
            key="history"
            type="button"
            title="提交记录"
            disabled={busy}
            aria-pressed={false}
            onClick={showHistory}
          >
            <History />
            记录
          </button>
        )}
        {show && (
          <button
            type="button"
            key={inHistory ? 'history' : 'solution'}
            ref={back}
            aria-pressed={show}
            className="hl-return"
            title="返回作答 (Esc)"
            disabled={busy}
            onClick={returnToAnswer}
          >
            <ArrowLeft />
            返回作答
          </button>
        )}
        {!show && (
          <button
            type="button"
            title={part ? '重置当前小问' : '重置本题作答'}
            disabled={busy}
            onClick={reset}
          >
            <RotateCcw />
            重置
          </button>
        )}
      </div>
    </div>
  );
}
