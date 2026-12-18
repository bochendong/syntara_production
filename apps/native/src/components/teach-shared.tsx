import { dequal } from 'dequal/lite';
import { useCallback, useEffect, useRef, useState } from 'react';

import { createTeachReader } from '../lib/teach-reader';
import type { TeachAttemptStatus } from '../data/platform-api-client';
import { marbleImages } from '../lib/learning-action-marbles';

/** 老师端共用：弹珠颜色、题名、静默刷新。绿首次做对、紫多次做对、粉错、琥珀部分对或待批改、灰没交，蓝看过答案。 */
export const STATUS: Record<TeachAttemptStatus | 'none', { label: string; marble: string | null }> =
  {
    passed: { label: '首次做对', marble: marbleImages.green },
    partial: { label: '部分对', marble: marbleImages.amber },
    pending: { label: '待批改', marble: marbleImages.amber },
    failed: { label: '错了', marble: marbleImages.pink },
    error: { label: '出错', marble: marbleImages.pink },
    none: { label: '没交', marble: null },
  };

/** 只用已提交的作答次数区分通过；运行测试不计入课堂 attempts。 */
export function teachResultStatus(
  status: TeachAttemptStatus | 'none',
  attempts = 0,
  solutionViewed = false,
  previouslyIncorrect?: boolean,
) {
  if (solutionViewed)
    return {
      label: `已看答案 · ${status === 'passed' ? '已答对' : STATUS[status].label}`,
      marble: marbleImages.blue,
    };
  if (status === 'passed' && previouslyIncorrect !== undefined)
    return previouslyIncorrect
      ? { label: '曾错后通过', marble: marbleImages.purple }
      : { label: '小问全对', marble: marbleImages.green };
  return status === 'passed' && attempts > 1
    ? { label: '多次做对', marble: marbleImages.purple }
    : STATUS[status];
}

export function Marble({
  status,
  attempts = 0,
  solutionViewed = false,
  previouslyIncorrect,
  size = 22,
}: {
  status: TeachAttemptStatus | 'none';
  attempts?: number;
  solutionViewed?: boolean;
  previouslyIncorrect?: boolean;
  size?: number;
}) {
  const marble = teachResultStatus(status, attempts, solutionViewed, previouslyIncorrect).marble;
  return marble ? (
    <img className="tp-marble" src={marble} alt="" style={{ width: size, height: size }} />
  ) : (
    <span className="tp-marble is-empty" style={{ width: size, height: size }} aria-hidden />
  );
}

export function Legend({ showSolutionViewed = false }: { showSolutionViewed?: boolean } = {}) {
  const rows = [
    ['passed', 1, '首次做对 / 小问全对'],
    ['passed', 2, '多次做对 / 曾错后通过'],
    ['partial', 0, '部分对 / 待批改'],
    ['failed', 0, '错了'],
    ['none', 0, '没交'],
  ] as const;
  return (
    <div className="tp-legend">
      {showSolutionViewed ? (
        <span>
          <Marble status="none" solutionViewed size={14} />
          已看答案
        </span>
      ) : null}
      {rows.map(([status, attempts, label]) => (
        <span key={label}>
          <Marble status={status} attempts={attempts} size={14} />
          {label}
        </span>
      ))}
    </div>
  );
}

export function problemName(problem: { number: number | null; title: string }) {
  return problem.number ? `${problem.number}. ${problem.title}` : problem.title;
}

export function courseLabel(course: { courseCode: string | null; name: string }) {
  return course.name.trim() || course.courseCode?.trim() || '';
}

export function clock(timestamp: number) {
  return new Date(timestamp).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// 自动刷新不排队。手动刷新或操作成功后，之前的读请求即使晚到也不能回写。
export function usePolled<T>(
  load: (() => Promise<T>) | null,
  interval: number | ((data: T | null) => number),
) {
  const [data, updateData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const reader = useRef<ReturnType<typeof createTeachReader> | null>(null);
  const setData = useCallback((value: Parameters<typeof updateData>[0]) => {
    reader.current?.invalidate();
    updateData(value);
  }, []);
  const reload = useCallback(async () => {
    await reader.current?.reload();
  }, []);
  const poll = useCallback(() => {
    if (document.visibilityState === 'visible') reader.current?.poll();
  }, []);
  useEffect(() => {
    if (!load) return;
    const current = createTeachReader(
      load,
      (next) => {
        updateData((prior) => (dequal(prior, next) ? prior : next));
        setError('');
      },
      (cause) => setError(cause instanceof Error ? cause.message : '读取失败'),
    );
    reader.current = current;
    const first = window.setTimeout(poll, 0);
    document.addEventListener('visibilitychange', poll);
    return () => {
      current.invalidate();
      reader.current = null;
      window.clearTimeout(first);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [load, poll]);

  const intervalMs = typeof interval === 'function' ? interval(data) : interval;
  useEffect(() => {
    if (!load || !intervalMs) return;
    const timer = window.setInterval(poll, intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs, load, poll]);
  return { data, setData, error, setError, reload };
}
