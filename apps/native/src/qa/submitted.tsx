import { ArrowRight, FileCheck2, Undo2 } from 'lucide-react';
import type { LocalProblemAttempt } from '../domain/models';
import './submitted.css';

export function SubmissionControls({
  attempts,
  active,
  submitted,
  toggle,
  navigate,
}: {
  attempts: ReadonlyMap<string, LocalProblemAttempt>;
  active: string;
  submitted: boolean;
  toggle: () => void;
  navigate: (id: string) => void;
}) {
  if (!submitted)
    return (
      <button
        type="button"
        aria-label="模拟交卷"
        title="查看样例答卷的批改结果，保留当前草稿"
        onClick={toggle}
      >
        <FileCheck2 />
        <span>模拟交卷</span>
      </button>
    );
  const records = Array.from(attempts.values());
  const score = Math.round(
    (100 * records.reduce((sum, record) => sum + (record.score ?? 0), 0)) / records.length,
  );
  const start = records.findIndex((record) => record.problemId === active) + 1;
  const next = records
    .slice(start)
    .concat(records.slice(0, start - 1))
    .find((record) => record.status !== 'passed');
  return (
    <>
      <span className="qa-grade" role="status" title="模拟成绩，按各题得分率等权折算">
        示例批改 <b>{score} / 100</b>
      </span>
      {next && (
        <button
          type="button"
          aria-label="下一道失分题"
          title="下一道失分题"
          onClick={() => navigate(next.problemId)}
        >
          <span>下一道失分题</span>
          <ArrowRight />
        </button>
      )}
      <button type="button" aria-label="返回作答" title="返回作答" onClick={toggle}>
        <Undo2 />
        <span>返回作答</span>
      </button>
    </>
  );
}
