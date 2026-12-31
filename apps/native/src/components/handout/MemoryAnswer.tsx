import { useRef } from 'react';
import { FilePlus2, PanelsTopLeft } from 'lucide-react';
import { createPortal } from 'react-dom';
import type { ProblemMemoryDiagram } from '../../../../../lib/problem-bank/memory-diagram';
import type { LocalProblemAnswer } from '../../data/local-problem-grading';
import type { ReaderTarget } from '../ReaderRibbon';
import { drawingBase, emptySketch } from '../memory-sketch';
import { MemoryCanvas } from '../MemoryCanvas';
import { needsWidePaper, type Placement } from '../memory-graph';

type Answer = Extract<LocalProblemAnswer, { kind: 'blanks' }>;
export function MemoryAnswer({
  diagram,
  answer,
  targetTools,
  busy,
  toggleDrawing,
  write,
  initialLayout,
  onLayout,
}: {
  diagram: ProblemMemoryDiagram;
  answer: Answer;
  targetTools?: ReaderTarget;
  busy: boolean;
  toggleDrawing?: (fallback: Answer) => void;
  write: (value: Answer) => void;
  initialLayout?: () => Placement | undefined;
  onLayout?: (layout: Placement) => void;
}) {
  const alternate = useRef<Answer>(undefined);
  const { drawing } = answer;
  const free = !!drawing?.free;
  function switchDrawing() {
    const fallback: Answer = {
      kind: 'blanks',
      blanks: {},
      drawing: { free: !free, sketch: emptySketch(), layout: {} },
    };
    // The handout store can remember both modes across reading sessions.
    if (toggleDrawing) return toggleDrawing(fallback);
    const previous = alternate.current;
    alternate.current = answer;
    write(previous ?? fallback);
  }
  return (
    <>
      {targetTools?.tab === '内存图' &&
        createPortal(
          <button
            type="button"
            disabled={busy}
            className="rr-drawing"
            title={
              free ? '返回题图并保留自由绘制内容' : '打开空白调用栈和对象区，切换时自动保存当前模式'
            }
            onClick={switchDrawing}
          >
            {free ? <PanelsTopLeft /> : <FilePlus2 />}
            {free ? '返回题图' : '空白绘制'}
          </button>,
          targetTools.host,
        )}
      <MemoryCanvas
        key={String(free)}
        paletteHost={targetTools?.tab === '内存图' && !busy ? targetTools.host : null}
        sketchable
        widePaper={needsWidePaper(diagram)}
        diagram={drawingBase(diagram, free)}
        values={answer.blanks}
        initialSketch={drawing?.sketch}
        initialLayout={() => drawing?.layout ?? initialLayout?.()}
        onDrawing={(sketch, layout) => write({ ...answer, drawing: { free, sketch, layout } })}
        onLayout={free ? undefined : onLayout}
        onChange={(key, value) => write({ ...answer, blanks: { ...answer.blanks, [key]: value } })}
      />
    </>
  );
}
