import type { ReactNode } from 'react';
import { Eye, History, RotateCcw, SendHorizontal } from 'lucide-react';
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
  return (
    <div className="hl-heading">
      <strong>{show ? '参考答案' : '作答'}</strong>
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
        {hasKey && (
          <button
            type="button"
            title={show ? '返回作答' : '查看参考答案'}
            disabled={busy}
            aria-pressed={show}
            onClick={toggleAnswer}
          >
            <Eye />
            {show ? '返回作答' : '答案'}
          </button>
        )}
        <button type="button" title="提交记录" onClick={showHistory}>
          <History />
          记录
        </button>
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
