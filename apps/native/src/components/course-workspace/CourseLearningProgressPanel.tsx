import { groupNotebookTranslations, notebookProgressCount } from '../../lib/notebook-translations';
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { BookOpen } from 'lucide-react';
import { LearningEmptyState } from '../LearningEmptyState';
import type { LocalCourseLearningState, LocalNotebook } from '../../domain/models';

export function CourseLearningProgressPanel({
  learningState,
  notebooks,
  onProgressChange,
  onOpenNotebook,
}: {
  learningState: LocalCourseLearningState | null;
  notebooks: LocalNotebook[];
  onProgressChange: (completedNotebookCount: number, currentNotebookId: string | null) => void;
  onOpenNotebook: (notebook: LocalNotebook) => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const itemRefs = useRef<Array<HTMLLIElement | null>>([]);
  const [completedNotebookCount, setCompletedNotebookCount] = useState(() =>
    notebookProgressCount(notebooks, learningState),
  );
  const [anchorPercents, setAnchorPercents] = useState<number[]>([]);
  const [dragging, setDragging] = useState(false);

  const orderedNotebooks = useMemo(() => groupNotebookTranslations(notebooks), [notebooks]);

  const notebookCount = orderedNotebooks.length;

  const commitCount = useCallback(
    (count: number) => {
      const next = Math.min(notebookCount, Math.max(0, Math.round(count)));
      if (next === completedNotebookCount) return;
      setCompletedNotebookCount(next);
      onProgressChange(next, next > 0 ? (orderedNotebooks[next - 1]?.id ?? null) : null);
    },
    [completedNotebookCount, notebookCount, onProgressChange, orderedNotebooks],
  );

  const measureAnchors = useCallback(() => {
    const track = trackRef.current;
    if (!track || notebookCount <= 0) {
      setAnchorPercents([]);
      return;
    }
    const trackRect = track.getBoundingClientRect();
    if (trackRect.height <= 0) return;
    const next = orderedNotebooks.map((_, index) => {
      const item = itemRefs.current[index];
      if (!item) return ((index + 0.5) / notebookCount) * 100;
      const itemRect = item.getBoundingClientRect();
      const centerY = itemRect.top + itemRect.height / 2;
      return ((centerY - trackRect.top) / trackRect.height) * 100;
    });
    setAnchorPercents(next);
  }, [notebookCount, orderedNotebooks]);

  useLayoutEffect(() => {
    let frameId = window.requestAnimationFrame(measureAnchors);
    const scheduleMeasurement = () => {
      window.cancelAnimationFrame(frameId);
      frameId = window.requestAnimationFrame(measureAnchors);
    };
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(scheduleMeasurement);
    if (observer) {
      if (trackRef.current) observer.observe(trackRef.current);
      if (listRef.current) observer.observe(listRef.current);
    }
    window.addEventListener('resize', scheduleMeasurement);
    return () => {
      window.cancelAnimationFrame(frameId);
      observer?.disconnect();
      window.removeEventListener('resize', scheduleMeasurement);
    };
  }, [measureAnchors]);

  const snapCountFromClientY = useCallback(
    (clientY: number) => {
      const track = trackRef.current;
      if (!track || notebookCount <= 0) return 0;
      const trackRect = track.getBoundingClientRect();
      if (trackRect.height <= 0) return 0;
      const ratio = Math.min(1, Math.max(0, (clientY - trackRect.top) / trackRect.height));
      return Math.round(ratio * notebookCount);
    },
    [notebookCount],
  );

  const updateProgressFromClientY = useCallback(
    (clientY: number) => {
      commitCount(snapCountFromClientY(clientY));
    },
    [commitCount, snapCountFromClientY],
  );

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
    updateProgressFromClientY(event.clientY);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging && !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    updateProgressFromClientY(event.clientY);
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  };

  const progressPercent =
    notebookCount <= 0 ? 0 : Math.round((completedNotebookCount / notebookCount) * 100);
  const thumbTop =
    completedNotebookCount <= 0
      ? 0
      : (anchorPercents[completedNotebookCount - 1] ??
        (completedNotebookCount / notebookCount) * 100);

  return (
    <section className="tool-card">
      <h3>
        <BookOpen size={16} strokeWidth={1.7} />
        学习进度
        <small>{progressPercent}%</small>
      </h3>
      {notebookCount === 0 ? (
        <LearningEmptyState
          title="还没有上传笔记本"
          hint="上传后会出现在这里，方便拖动进度。"
          compact
        />
      ) : (
        <>
          <p className="course-progress-scope">
            Agent 会优先参考学习进度内的笔记和记忆，也能按需查阅其他可见资料。
          </p>
          <div className="course-progress-panel">
            <div
              ref={trackRef}
              className={`course-progress-track${dragging ? ' is-dragging' : ''}`}
              role="slider"
              aria-label="课程学习进度"
              aria-valuemin={0}
              aria-valuemax={notebookCount}
              aria-valuenow={completedNotebookCount}
              aria-valuetext={`已完成 ${completedNotebookCount} / ${notebookCount} 本 · ${progressPercent}%`}
              tabIndex={0}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onKeyDown={(event) => {
                if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
                  event.preventDefault();
                  commitCount(completedNotebookCount - 1);
                } else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
                  event.preventDefault();
                  commitCount(completedNotebookCount + 1);
                } else if (event.key === 'Home') {
                  event.preventDefault();
                  commitCount(0);
                } else if (event.key === 'End') {
                  event.preventDefault();
                  commitCount(notebookCount);
                }
              }}
            >
              <span className="course-progress-fill" style={{ height: `${thumbTop}%` }} />
              {orderedNotebooks.map((notebook, index) => (
                <span
                  key={`anchor-${notebook.id}`}
                  className={`course-progress-anchor${index < completedNotebookCount ? ' is-reached' : ''}${index === completedNotebookCount - 1 ? ' is-current' : ''}`}
                  style={{
                    top: `${anchorPercents[index] ?? ((index + 0.5) / notebookCount) * 100}%`,
                  }}
                />
              ))}
              <span className="course-progress-thumb" style={{ top: `${thumbTop}%` }} />
            </div>
            <ul className="course-progress-notebooks" ref={listRef}>
              {orderedNotebooks.map((notebook, index) => {
                const reached = index < completedNotebookCount;
                const current = index === completedNotebookCount - 1;
                return (
                  <li
                    key={notebook.id}
                    ref={(node) => {
                      itemRefs.current[index] = node;
                    }}
                  >
                    <button
                      type="button"
                      className={`course-progress-notebook${reached ? ' is-reached' : ''}${current ? ' is-current' : ''}`}
                      onClick={() => onOpenNotebook(notebook)}
                    >
                      <span className="course-progress-notebook-index">{index + 1}</span>
                      <span className="course-progress-notebook-copy">
                        <strong>{notebook.name}</strong>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}
