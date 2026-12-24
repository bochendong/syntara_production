import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Copy, Palette, Trash2 } from 'lucide-react';
import type { InkStroke } from '../../data/handwriting-draft';
import { HIGHLIGHT_PALETTE, INK_PALETTE } from '../../lib/ink-palette';
import {
  moveWithinPage,
  scaleWithinPage,
  type InkSheet,
  type InkTransform,
  type InkXY,
} from '../../lib/ink-edit';
import type { InkBox } from '../../lib/ink-stroke';
import { InkSwatches } from './ink-toolbar';

const STILL: InkTransform = { dx: 0, dy: 0, scale: 1 };

export function InkSelection({
  strokes,
  box,
  toArea,
  toPage,
  areaWidth,
  topRoom,
  sheet,
  unzoom = 1,
  onPreview,
  onCommit,
  onCopy,
  onColor,
  onDelete,
}: {
  strokes: InkStroke[];
  box: InkBox;
  toArea: (point: InkXY) => InkXY;
  toPage: (event: { clientX: number; clientY: number }) => InkXY;
  areaWidth: number;
  topRoom: number;
  /** Size of the page the ink sits on, when it is not a writing page. */
  sheet?: InkSheet;
  /** Keeps the controls finger-sized on a page that is itself scaled. */
  unzoom?: number;
  onPreview: (transform: InkTransform | null) => void;
  onCommit: (transform: InkTransform) => void;
  onCopy: () => void;
  onColor: (color: string) => void;
  onDelete: () => void;
}) {
  const [transform, setTransform] = useState(STILL);
  const [coloring, setColoring] = useState(false);
  const drag = useRef<{ id: number; from: InkXY; scale: boolean; now: InkTransform } | null>(null);
  const highlightsOnly = strokes.every((stroke) => stroke.tool === 'highlighter');
  const { dx, dy, scale } = transform;
  const start = toArea({ x: box.left + dx, y: box.top + dy });
  const end = toArea({
    x: box.left + (box.right - box.left) * scale + dx,
    y: box.top + (box.bottom - box.top) * scale + dy,
  });
  const pad = 6 * unzoom;
  const above = start.y - pad - 52 * unzoom > topRoom;
  const menuHalf = (coloring ? 112 : 66) * unzoom;

  const down = (event: ReactPointerEvent<HTMLElement>, scaling: boolean) => {
    if (event.button !== 0 || drag.current) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, from: toPage(event), scale: scaling, now: STILL };
  };
  const move = (event: ReactPointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (current?.id !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const to = toPage(event);
    const x = to.x - current.from.x;
    const y = to.y - current.from.y;
    current.now = current.scale
      ? scaleWithinPage(box, { x: box.right + x, y: box.bottom + y }, sheet)
      : moveWithinPage(box, x, y, sheet);
    setTransform(current.now);
    onPreview(current.now);
  };
  const up = (event: ReactPointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (current?.id !== event.pointerId) return;
    event.stopPropagation();
    drag.current = null;
    const { dx: x, dy: y, scale: size } = current.now;
    if (event.type === 'pointercancel' || (!x && !y && size === 1)) {
      setTransform(STILL);
      onPreview(null);
    } else onCommit(current.now);
  };
  const handlers = (scaling: boolean) => ({
    'data-ink-grab': true,
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => down(event, scaling),
    onPointerMove: move,
    onPointerUp: up,
    onPointerCancel: up,
    onLostPointerCapture: up,
  });

  return (
    <>
      <div
        className="ink-selection"
        role="group"
        aria-label={`已选 ${strokes.length} 笔，拖动可移动`}
        style={{
          left: start.x - pad,
          top: start.y - pad,
          width: end.x - start.x + pad * 2,
          height: end.y - start.y + pad * 2,
        }}
        {...handlers(false)}
      >
        <span
          className="ink-selection-handle"
          title="拖动缩放"
          style={{ scale: unzoom }}
          {...handlers(true)}
        />
      </div>
      {transform === STILL ? (
        <div
          className="ink-selection-menu"
          role="toolbar"
          aria-label="所选笔迹"
          data-ink-grab
          style={{
            left: Math.max(menuHalf + 8, Math.min(areaWidth - menuHalf - 8, (start.x + end.x) / 2)),
            top: above
              ? start.y - pad - 52 * unzoom
              : Math.max(topRoom + 4, end.y + pad + 12 * unzoom),
            scale: unzoom,
            transformOrigin: '0 0',
          }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {coloring ? (
            <InkSwatches
              palette={highlightsOnly ? HIGHLIGHT_PALETTE : INK_PALETTE}
              color={strokes[0].color}
              noun=""
              onColor={(color) => {
                setColoring(false);
                onColor(color);
              }}
            />
          ) : (
            <>
              <button type="button" aria-label="复制一份" title="复制一份" onClick={onCopy}>
                <Copy size={18} strokeWidth={1.8} />
              </button>
              <button
                type="button"
                aria-label="改颜色"
                title="改颜色"
                onClick={() => setColoring(true)}
              >
                <Palette size={18} strokeWidth={1.8} />
              </button>
              <button
                type="button"
                className="is-delete"
                aria-label="删除所选笔迹"
                title="删除"
                onClick={onDelete}
              >
                <Trash2 size={18} strokeWidth={1.8} />
              </button>
            </>
          )}
        </div>
      ) : null}
    </>
  );
}
