import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { PaperInk } from '../PaperInk';
import { frameMarks } from './word-ink-answer';

// Input always belongs to the page. Only the submit affordance needs to
// know whether a gradable response contains pen ink after pagination.
export function useFrameInk(enabled: boolean, whole = false) {
  const box = useRef<HTMLDivElement>(null);
  const { marks } = useContext(PaperInk);
  const [hasInk, setHasInk] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    const root = el?.closest('.wl-pages');
    if (!el || !root || !enabled || !marks.length) return;
    const check = () => setHasInk(frameMarks(el, marks, whole).some((mark) => mark.tool === 'pen'));
    const frame = requestAnimationFrame(check);
    root.addEventListener('paperlayout', check);
    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener('paperlayout', check);
    };
  }, [marks, enabled, whole]);
  return { box, hasInk: enabled && marks.length > 0 && hasInk };
}
