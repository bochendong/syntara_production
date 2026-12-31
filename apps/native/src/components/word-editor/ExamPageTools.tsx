import { useContext, useEffect, useState, type ReactNode, type RefObject } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
import { MoveHorizontal, BookOpen, ChevronDown, File } from 'lucide-react';
import { Popover } from 'radix-ui';
import { paperLayout } from './exam-zoom';
import { ExamSection } from './ribbon-extension';

export type MultiplePages = { active: boolean; disabled: boolean };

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
  reader?: {
    zoom: number;
    setZoom: (value: number) => void;
    multiple?: MultiplePages;
    showFitWidth: boolean;
  };
  children?: ReactNode;
}) {
  const section = useContext(ExamSection);
  const multiple = reader?.multiple;
  // Show the destination. A one-page question can still fit its whole sheet.
  const canSwitch = reader ? !!multiple && !multiple.disabled : !!section;
  const toMultiple = canSwitch && !(reader ? multiple?.active : section?.view === 'multiple');
  const PageIcon = toMultiple ? BookOpen : File;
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
        title={toMultiple ? '切换到多页并排显示' : '单页显示完整页面'}
        aria-pressed={canSwitch ? undefined : reader ? reader.zoom === -1 : percent === fit}
        disabled={!reader && !section && (!editor || !fit)}
        onClick={() => {
          if (reader) reader.setZoom(toMultiple ? -2 : -1);
          else if (section) section.zoom.select(toMultiple ? 'multiple' : 'page');
          else if (fit) editor?.setZoom(fit);
        }}
      >
        <PageIcon />
        {toMultiple ? '多页' : '单页'}
      </button>
      {reader?.showFitWidth && (
        <button
          type="button"
          aria-pressed={!multiple?.active && reader.zoom === 0}
          onClick={() => reader.setZoom(0)}
        >
          <MoveHorizontal />
          适应宽度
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
