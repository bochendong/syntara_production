import { useWordPortal } from './word-portal';
import { useContext, useEffect, useState, type ReactNode, type RefObject } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
import { Settings2, BookOpen, ChevronDown, File } from 'lucide-react';
import { WordRibbonFrame } from '../WordRibbonHeader';
import WordRibbonStrip from '../WordRibbonStrip';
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
  };
  children?: ReactNode;
}) {
  const host = useWordPortal();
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
      {children && (
        <Popover.Root>
          <Popover.Trigger className="pr-display-trigger" aria-label="显示设置" title="显示设置">
            <Settings2 />
            <span>
              显示
              <ChevronDown size={12} />
            </span>
          </Popover.Trigger>
          <Popover.Portal container={host}>
            <Popover.Content
              asChild
              aria-label="显示设置"
              sideOffset={8}
              collisionPadding={8}
              onOpenAutoFocus={(event) => event.preventDefault()}
            >
              <WordRibbonFrame as="div" className="pr-display">
                <WordRibbonStrip tab="显示">{children}</WordRibbonStrip>
              </WordRibbonFrame>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </div>
  );
}
