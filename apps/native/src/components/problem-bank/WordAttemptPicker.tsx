import { useLayoutEffect, useRef } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import type { LocalProblemAttempt } from '../../domain/models';
import './word-attempt-picker.css';

type Props = {
  records: LocalProblemAttempt[];
  selected?: string;
  exampleCount?: number;
  visibleCount?: number;
  syncing?: boolean;
  error?: string | null;
  hasMore?: boolean;
  loadMore?: () => void;
  select: (id: string) => void;
} & ({ inline: true } | { inline?: false; exit: () => void });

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

function attemptOptions({
  records,
  selected,
  exampleCount = 0,
  visibleCount = records.length,
}: Props) {
  const liveCount = records.length - exampleCount;
  let number = records.slice(0, liveCount).filter((item) => !item.result?.event).length;
  const index = records.findIndex((item) => item.id === selected);
  const visible = records.slice(0, Math.max(index + 1, visibleCount));

  return visible.map((attempt, i) => {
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
    return { id, grade, label, event, status, date };
  });
}

export function WordAttemptPicker(props: Props) {
  const { records, selected, syncing, error, hasMore, loadMore, select, inline } = props;
  const row = useRef<HTMLDivElement>(null);
  const options = attemptOptions(props);
  const index = options.findIndex((item) => item.id === selected);
  useLayoutEffect(() => {
    if (inline) return;
    // The History button disappears on entry. Keep keyboard focus in this
    // ribbon, away from the mounted editor and its hidden draft.
    const chosen = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    const target = chosen ?? row.current?.closest('.wa-picker')?.querySelector('button');
    target?.focus({ preventScroll: true });
    chosen?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selected, inline]);

  // On paper use one line of the existing heading. Never scroll the sheet
  // or create a nested scrolling list to reveal the selected attempt.
  if (inline) {
    const more = error || hasMore;
    return (
      <div className="hl-attempts" role="group" aria-label="选择作答记录">
        {options.length ? (
          <>
            <button
              type="button"
              aria-label="较新记录"
              disabled={index <= 0}
              onClick={() => select(options[index - 1].id)}
            >
              <ChevronLeft />
            </button>
            <select
              aria-label="作答记录"
              value={selected}
              onChange={(event) => select(event.target.value)}
            >
              {options.map(({ id, label, date }) => (
                <option key={id} value={id}>
                  {label} · {formatDate.format(date)}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label="较早记录"
              disabled={index < 0 || index >= options.length - 1}
              onClick={() => select(options[index + 1].id)}
            >
              <ChevronRight />
            </button>
          </>
        ) : (
          !more && <span role="status">{syncing ? '同步中…' : '暂无作答记录'}</span>
        )}
        {more && (
          <button type="button" disabled={syncing} title={error ?? undefined} onClick={loadMore}>
            {syncing ? '同步中…' : error ? '重试' : '加载更早记录'}
          </button>
        )}
      </div>
    );
  }
  const { exit } = props;

  return (
    <div className="wa-picker" role="group" aria-label="作答记录">
      <button className="wa-exit" type="button" onClick={exit} title="退出记录，返回当前作答 (Esc)">
        <ArrowLeft size={22} />
        退出记录
      </button>
      {options.length > 2 && (
        <button
          type="button"
          aria-label="较新记录"
          disabled={index <= 0}
          onClick={() => select(options[index - 1].id)}
        >
          <ChevronLeft size={16} />
        </button>
      )}
      <div className="wa-entries" ref={row}>
        {!records.length && !error && (
          <span role="status">{syncing ? '正在同步记录…' : '还没有作答记录'}</span>
        )}
        {options.map(({ id, grade, label, event, status, date }) => {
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
      {options.length > 2 && (
        <button
          type="button"
          aria-label="较早记录"
          disabled={index === options.length - 1 && (!hasMore || syncing)}
          onClick={() =>
            index === options.length - 1 ? loadMore?.() : select(options[index + 1].id)
          }
        >
          <ChevronRight size={16} />
        </button>
      )}
    </div>
  );
}
