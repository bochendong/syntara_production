import { useLayoutEffect, useRef, useState } from 'react';

const storageKey = 'syntara.workspace.split-ratio.v1';
const defaultRatio = 0.52;
const minPaneWidth = 320;

function readRatio() {
  try {
    const value = Number(localStorage.getItem(storageKey));
    if (value > 0 && value < 1) return value;
  } catch {
    // Storage is optional in private browser sessions.
  }
  return defaultRatio;
}

export function WorkspaceDivider({
  courseId = null,
  ratios,
}: {
  courseId?: string | null;
  ratios?: Map<string | null, number>;
}) {
  const handle = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; x: number; width: number } | null>(null);
  const [ratio, setRatio] = useState(() => ratios?.get(courseId) ?? readRatio());
  const [available, setAvailable] = useState(0);
  const [dragging, setDragging] = useState(false);
  const min = Math.min(minPaneWidth, available / 2);
  const max = available - min;
  const clamp = (value: number) => Math.min(max, Math.max(min, value));
  const width = clamp(available * ratio);

  useLayoutEffect(() => {
    const parent = handle.current!.parentElement!;
    // The persistent sidebar is outside this grid. In standalone views it
    // shares the grid, so only the remaining column can be divided.
    const sidebar = parent.querySelector<HTMLElement>(':scope > .workspace-sidebar-left');
    const measure = () =>
      setAvailable(Math.max(0, parent.clientWidth - (sidebar?.offsetWidth ?? 0)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(parent);
    if (sidebar) observer.observe(sidebar);
    return () => {
      observer.disconnect();
      parent.style.removeProperty('--preview-width');
    };
  }, []);

  // Update the panel, chat and tab bar together without rerendering the editor.
  useLayoutEffect(() => {
    if (width > 0)
      handle.current!.parentElement!.style.setProperty('--preview-width', width + 'px');
  }, [width]);

  useLayoutEffect(() => {
    if (dragging) return;
    ratios?.set(courseId, ratio);
    try {
      localStorage.setItem(storageKey, String(ratio));
    } catch {
      // Keep resizing available without persistent storage.
    }
  }, [ratio, dragging, courseId, ratios]);

  function finish() {
    drag.current = null;
    setDragging(false);
  }

  return (
    <div
      ref={handle}
      className="cp-divider"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label="调整工作空间宽度"
      aria-valuemin={Math.round(min)}
      aria-valuemax={Math.round(max)}
      aria-valuenow={Math.round(width)}
      aria-valuetext={`工作空间宽度 ${Math.round(width)} 像素`}
      title="拖动调整工作空间宽度，双击恢复默认"
      data-dragging={dragging}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0 || !available) return;
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointer: event.pointerId, x: event.clientX, width };
        setDragging(true);
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (start?.pointer !== event.pointerId || !available) return;
        setRatio(clamp(start.width + start.x - event.clientX) / available);
      }}
      onLostPointerCapture={finish}
      onDoubleClick={() => setRatio(defaultRatio)}
      onKeyDown={(event) => {
        if (!available) return;
        const step = event.shiftKey ? 64 : 16;
        switch (event.key) {
          case 'ArrowLeft':
            setRatio(clamp(width + step) / available);
            break;
          case 'ArrowRight':
            setRatio(clamp(width - step) / available);
            break;
          case 'Home':
            setRatio(min / available);
            break;
          case 'End':
            setRatio(max / available);
            break;
          case 'Enter':
            setRatio(defaultRatio);
            break;
          default:
            return;
        }
        event.preventDefault();
      }}
    />
  );
}
