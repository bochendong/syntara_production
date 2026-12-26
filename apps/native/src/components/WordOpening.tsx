import { Suspense, useEffect, useState, type ReactNode, type RefObject } from 'react';
import { FileVisual } from './FileVisual';
import './word-opening.css';

// Keep one visual layer alive as the lazy bundle, fonts, DOCX and page layout
// take turns owning the pending state. Each pane controls its own layer.
export function WordSurface({ name, children }: { name: string; children: ReactNode }) {
  useEffect(() => {
    // Start both weights alongside the lazy editor. The document hook shares
    // this registration and owns the retry UI if fonts are unavailable.
    void import('../data/word-fonts')
      .then(({ ensureWordFonts }) => ensureWordFonts())
      .catch(() => {});
  }, []);
  return (
    <div className="word-surface">
      <Suspense fallback={<WordPending />}>{children}</Suspense>
      <WordOpening name={name} />
    </div>
  );
}

export function WordOpening({ name }: { name: string }) {
  return (
    <div className="word-opening" aria-hidden="true">
      <FileVisual name={name} kind="doc" />
      <span className="word-opening-name" dir="auto">
        {name}
      </span>
      <span className="word-opening-track" />
    </div>
  );
}

export function WordPending() {
  return (
    <span className="word-pending" role="status">
      正在打开 Word 文档…
    </span>
  );
}

// SuperDoc's ready event can precede the first paginated frame.
export function WordFirstPage({
  canvas,
  ready,
}: {
  canvas: RefObject<HTMLDivElement | null>;
  ready: boolean;
}) {
  const [painted, setPainted] = useState(false);
  useEffect(() => {
    if (!ready || painted) return;
    let frame: number;
    const check = () => {
      const page = canvas.current?.querySelector<HTMLElement>('.superdoc-page');
      if (page?.offsetHeight) setPainted(true);
      else frame = requestAnimationFrame(check);
    };
    frame = requestAnimationFrame(check);
    // Non-paginated views must not remain covered if page markup changes.
    const timer = window.setTimeout(() => {
      cancelAnimationFrame(frame);
      setPainted(true);
    }, 2500);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [canvas, ready, painted]);
  return painted ? null : <WordPending />;
}
