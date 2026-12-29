import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { RotateCcw } from 'lucide-react';
import './glass-load-more.css';

/** 每次在本机多显示的行数；和网页分页一样是 30。 */
export const LIST_WINDOW_SIZE = 30;

/**
 * 长列表只渲染前面一段，滚到底再多显示一段。resetKey 变了（换课程、换搜索词）就回到第一段。
 */
export function useListWindow(total: number, resetKey: unknown, size = LIST_WINDOW_SIZE) {
  const [windowState, setWindowState] = useState({ key: resetKey, count: size });
  let count = windowState.count;
  if (!Object.is(windowState.key, resetKey)) {
    count = size;
    setWindowState({ key: resetKey, count });
  }
  const showMore = useCallback(
    () => setWindowState((current) => ({ ...current, count: current.count + size })),
    [size],
  );
  /** 列表里第 index 行还没显示出来时，多显示几段直到它出现（比如从星图点了一颗珠子）。 */
  const reveal = useCallback(
    (index: number) =>
      setWindowState((current) =>
        index < current.count
          ? current
          : { ...current, count: Math.ceil((index + 1) / size) * size },
      ),
    [size],
  );
  return { count, hasHidden: count < total, showMore, reveal };
}

export type LoadMoreState = 'idle' | 'loading' | 'error';

/**
 * 列表末尾（或聊天顶部）的哨兵：离可见区还有一屏左右就触发 onLoadMore。
 * 只在异步加载期间显示骨架，失败后保留手动重试入口。
 */
export function GlassLoadMore({
  onLoadMore,
  state = 'idle',
  rootMargin = '0px 0px 480px 0px',
  placement = 'end',
  watchKey,
}: {
  onLoadMore: () => void | Promise<void>;
  state?: LoadMoreState;
  rootMargin?: string;
  placement?: 'start' | 'end';
  /** 列表长度之类的值：变了就重新检查一次哨兵是否还在可见区。 */
  watchKey?: unknown;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onLoadMoreRef = useRef(onLoadMore);
  const stateRef = useRef(state);
  useLayoutEffect(() => {
    onLoadMoreRef.current = onLoadMore;
    stateRef.current = state;
  });

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    let root: Element | null = element.parentElement;
    while (root && !/(auto|scroll)/.test(getComputedStyle(root).overflowY)) {
      root = root.parentElement;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && stateRef.current === 'idle') void onLoadMoreRef.current();
      },
      { root, rootMargin },
    );
    observer.observe(element);
    return () => observer.disconnect();
    // 加载完成回到 idle、或列表变长后重新观察一次：哨兵仍在可见区就接着加载下一段。
  }, [rootMargin, state, watchKey]);

  return (
    <div
      ref={ref}
      className={`glass-load-more glass-load-more-${placement} is-${state}`}
      aria-live="polite"
    >
      {state === 'loading' ? (
        <GlassSkeletonRows rows={1} height={12} />
      ) : state === 'error' ? (
        <button type="button" onClick={() => void onLoadMore()}>
          <RotateCcw size={14} aria-hidden />
          重新加载
        </button>
      ) : null}
    </div>
  );
}

export function GlassSpinner({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={`glass-spinner${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="9" opacity=".18" />
      <path d="M12 3a9 9 0 0 1 8 13" strokeLinecap="round" />
    </svg>
  );
}

/** 首屏和分页共用的骨架行，按实际列表留出高度。 */
export function GlassSkeletonRows({
  rows = 4,
  height = 40,
  label = '正在加载',
}: {
  rows?: number;
  height?: number;
  label?: string;
}) {
  return (
    <div className="glass-skeleton" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, index) => (
        <span key={index} style={{ height }} />
      ))}
    </div>
  );
}
