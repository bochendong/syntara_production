import { lazy, Suspense, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import WordBlankTools from '../WordBlankTools';
import { WordRibbonFrame } from '../WordRibbonHeader';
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
            <WordRibbonFrame as="div">
              <Suspense fallback={<span role="status">正在打开公式…</span>}>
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
              </Suspense>
            </WordRibbonFrame>
          ) : (
            <WordBlankTools
              standalone
              index={selection?.index}
              count={selection?.count}
              focus={blank.focus}
              clear={blank.clear}
            />
          ),
          active.host,
        )}
    </BlankEquationContext.Provider>
  );
}
