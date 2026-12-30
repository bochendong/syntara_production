import { lazy, Suspense, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Tooltip } from 'radix-ui';
import { ChevronLeft, ChevronRight, Eraser } from 'lucide-react';
import type { ReaderTarget } from '../ReaderRibbon';
import {
  BlankEquationContext,
  useBlankEquation,
  type BlankCommands,
} from '../word-editor/blank-equation';

const WordEquation = lazy(() => import('../WordEquation'));

const BlankEquationTools = lazy(async () => ({
  default: (await import('../WordEquation')).BlankEquationTools,
}));

// Keep the field registry mounted before the very first focus event creates
// the contextual tab. Only the active part can put tools into the ribbon.
export function ReaderBlanks({ tools, children }: { tools?: ReaderTarget; children: ReactNode }) {
  const canvas = useRef<HTMLDivElement>(null);
  const commands = useRef<BlankCommands | null>(null);
  const commit = useRef<(() => Promise<boolean>) | null>(null);
  const moving = useRef(false);
  const [notice, setNotice] = useState('');
  const blank = useBlankEquation(commands, canvas, () => setNotice(''));
  const { selection, draft } = blank;
  const active = tools?.tab === '填空' ? tools : undefined;
  const finish = active?.finishWord;
  useLayoutEffect(() => {
    if (!draft || !finish) return;
    finish.current = async () => {
      moving.current = true;
      try {
        return (await commit.current?.()) ?? false;
      } finally {
        moving.current = false;
      }
    };
    return () => {
      finish.current = null;
    };
  }, [draft, finish]);

  return (
    <BlankEquationContext.Provider value={commands}>
      <div className="rr-blanks" ref={canvas}>
        {children}
        {draft && notice && <div role="alert">{notice}</div>}
      </div>
      {active &&
        createPortal(
          (draft || blank.available) && canvas.current ? (
            <div className="word-ribbon">
              <Suspense fallback={<span role="status">正在打开公式…</span>}>
                <Tooltip.Provider
                  delayDuration={320}
                  skipDelayDuration={160}
                  disableHoverableContent
                >
                  {draft ? (
                    <WordEquation
                      notice={setNotice}
                      canvas={canvas.current}
                      anchor={draft.anchor}
                      initialSource={draft.source}
                      initialAction={draft.start}
                      initialPixels={18}
                      scale={1}
                      commit={commit}
                      writeSource={blank.writeSource}
                      close={(edge, point) =>
                        blank.close(
                          point,
                          moving.current,
                          edge === 'nextCell' ? 1 : edge === 'previousCell' ? -1 : 0,
                        )
                      }
                    />
                  ) : (
                    <BlankEquationTools open={(start) => blank.open(undefined, start)} />
                  )}
                </Tooltip.Provider>
              </Suspense>
            </div>
          ) : (
            <div className="wr-commands" role="group" aria-label="填空操作">
              {(!selection || selection.count > 1) && (
                <>
                  <button
                    type="button"
                    disabled={!selection || selection.index <= 0}
                    onClick={() => blank.focus(-1)}
                  >
                    <ChevronLeft />
                    上一空
                  </button>
                  <button
                    type="button"
                    disabled={!!selection && selection.index >= selection.count - 1}
                    onClick={() => blank.focus(1)}
                  >
                    <ChevronRight />
                    下一空
                  </button>
                </>
              )}
              <button type="button" disabled={!selection} onClick={blank.clear}>
                <Eraser />
                清空此处
              </button>
            </div>
          ),
          active.host,
        )}
    </BlankEquationContext.Provider>
  );
}
