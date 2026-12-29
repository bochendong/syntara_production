import { useContext, useEffect, useState, type ReactNode, type RefObject } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
import { MoveHorizontal, BookOpen, ChevronDown, File } from 'lucide-react';
import { Popover } from 'radix-ui';
import { paperLayout } from './exam-zoom';
import { ExamSection } from './ribbon-extension';

export default function ExamPageTools({
  canvas,
  editor,
  percent,
  reader,
  children,
}: {
  canvas: RefObject<HTMLDivElement | null>;
  editor: SuperDocInstance | null;
  percent: number;
  reader?: { zoom: number; setZoom: (value: number) => void };
  children?: ReactNode;
}) {
  const section = useContext(ExamSection);
  const [fit, setFit] = useState<number>();
  // A standalone question has the same paper size, but no shared grid controller.
  useEffect(() => {
    const viewport = canvas.current;
    if (section || !editor || !viewport) return;
    const observer = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = viewport;
      if (clientWidth && clientHeight)
        setFit(paperLayout(clientWidth, clientHeight, 1, 'page').zoom);
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [canvas, editor, section]);

  return (
    <div className="wr-commands" role="group" aria-label="页面显示">
      <button
        type="button"
        aria-pressed={
          reader ? reader.zoom === -1 : section ? section.view === 'page' : percent === fit
        }
        disabled={!reader && !section && (!editor || !fit)}
        onClick={() => {
          if (reader) reader.setZoom(-1);
          else if (section) section.zoom.select('page');
          else if (fit) editor?.setZoom(fit);
        }}
      >
        <File />
        单页
      </button>
      {reader ? (
        <button type="button" aria-pressed={reader.zoom === 0} onClick={() => reader.setZoom(0)}>
          <MoveHorizontal />
          适应宽度
        </button>
      ) : (
        <button
          type="button"
          aria-pressed={section?.view === 'multiple'}
          disabled={!section}
          title={section ? '并排显示多个页面' : '当前题目只有一页'}
          onClick={() => section?.zoom.select('multiple')}
        >
          <BookOpen />
          多页
        </button>
      )}
      {children && (
        <Popover.Root>
          <Popover.Trigger className="pr-zoom" aria-label="缩放和显示设置" title="缩放和显示设置">
            <strong>{percent}%</strong>
            <span>
              缩放
              <ChevronDown size={12} />
            </span>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              className="word-ribbon pr-display"
              aria-label="缩放和显示设置"
              sideOffset={8}
              collisionPadding={8}
              onOpenAutoFocus={(event) => event.preventDefault()}
            >
              <div className="wr-strip">{children}</div>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </div>
  );
}
