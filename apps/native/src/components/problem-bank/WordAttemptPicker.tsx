import { useLayoutEffect, useRef } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import type { LocalProblemAttempt } from '../../domain/models';
import './word-attempt-picker.css';

type Props = {
  records: LocalProblemAttempt[];
  selected?: string;
  exampleCount: number;
  visibleCount: number;
  syncing: boolean;
  error: string | null;
  hasMore: boolean;
  loadMore: () => void;
  select: (id: string) => void;
  exit: () => void;
};

const snapshots: Record<string, string> = {
  solution_viewed: '查看答案前',
  hidden_tests_viewed: '查看测试前',
  answer_reset: '重置后',
};
const grades: Record<string, string> = {
  passed: '正确',
  partial: '部分正确',
  failed: '错误',
  pending: '待批改',
  error: '判题异常',
};
const formatDate = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function WordAttemptPicker({
  records,
  selected,
  exampleCount,
  visibleCount,
  syncing,
  error,
  hasMore,
  loadMore,
  select,
  exit,
}: Props) {
  const row = useRef<HTMLDivElement>(null);
  const liveCount = records.length - exampleCount;
  let number = records.slice(0, liveCount).filter((item) => !item.result?.event).length;
  const index = records.findIndex((item) => item.id === selected);
  const visible = records.slice(0, Math.max(index + 1, visibleCount));

  useLayoutEffect(() => {
    // The History button disappears on entry. Keep keyboard focus in this
    // ribbon, away from the mounted editor and its hidden draft.
    const chosen = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    const target = chosen ?? row.current?.closest('.wa-picker')?.querySelector('button');
    target?.focus({ preventScroll: true });
    chosen?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selected]);

  return (
    <div className="wa-picker" role="group" aria-label="作答记录">
      <button className="wa-exit" type="button" onClick={exit} title="退出记录，返回当前作答 (Esc)">
        <ArrowLeft size={22} />
        退出记录
      </button>
      {visible.length > 2 && (
        <button
          type="button"
          aria-label="较新记录"
          disabled={index <= 0}
          onClick={() => select(visible[index - 1].id)}
        >
          <ChevronLeft size={16} />
        </button>
      )}
      <div className="wa-entries" ref={row}>
        {!records.length && !error && (
          <span role="status">{syncing ? '正在同步记录…' : '还没有作答记录'}</span>
        )}
        {visible.map((attempt, i) => {
          const { id, status, result, score, createdAt } = attempt;
          const event = typeof result?.event === 'string' ? result.event : '';
          const label = event
            ? (snapshots[event] ?? '作答进度')
            : i >= liveCount
              ? '示例 #' + (records.length - i)
              : (result?.mistakeRoundId ? '重做 ' : '') + '#' + number--;
          const grade = event
            ? '未评分'
            : [
                grades[status] ?? '未评分',
                score !== null && status !== 'pending' && status !== 'error'
                  ? Math.round(score * 100) + '%'
                  : '',
              ]
                .filter(Boolean)
                .join(' ');
          const date = new Date(createdAt);
          return (
            <button
              type="button"
              key={id}
              aria-pressed={id === selected}
              data-grade={event ? 'snapshot' : status}
              onClick={() => select(id)}
              title={label + ' · ' + grade + ' · ' + date.toLocaleString()}
            >
              <span>
                <strong>{label}</strong>
                <b>{grade}</b>
              </span>
              <time dateTime={date.toISOString()}>{formatDate.format(date)}</time>
            </button>
          );
        })}
        {(error || hasMore) && (
          <button type="button" disabled={syncing} onClick={loadMore} title={error ?? undefined}>
            {syncing ? '正在同步…' : error ? '同步失败，重试' : '加载更早记录'}
          </button>
        )}
      </div>
      {visible.length > 2 && (
        <button
          type="button"
          aria-label="较早记录"
          disabled={index === visible.length - 1 && (!hasMore || syncing)}
          onClick={() =>
            index === visible.length - 1 ? loadMore() : select(visible[index + 1].id)
          }
        >
          <ChevronRight size={16} />
        </button>
      )}
    </div>
  );
}
