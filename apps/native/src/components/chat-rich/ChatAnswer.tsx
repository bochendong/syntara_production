import { useRef, useState, type PointerEvent } from 'react';
import { ArrowUp, Eraser, PenLine, Redo2, Trash2, Undo2 } from 'lucide-react';
import type { PendingChatImage } from '../../data/chat-images';
import { INK_WIDTH, INK_HEIGHT } from '../../data/handwriting-draft';
import { VoiceInputButton } from '../VoiceInputButton';
import { ProblemTitleText } from '../problem-bank/problem-rich-text';
import { useChatInteraction } from './chat-interaction';
import './chat-answer.css';

interface AnswerProps {
  question: string;
  report: (summary: string) => void;
}

type Point = [number, number];
type Stroke = { erase: boolean; width: number; points: Point[] };
type Mark = Stroke | 'clear';
type InkEvent = PointerEvent<HTMLCanvasElement>;

function point(event: InkEvent): Point {
  const canvas = event.currentTarget;
  const box = canvas.getBoundingClientRect();
  return [
    ((event.clientX - box.left) * canvas.width) / box.width,
    ((event.clientY - box.top) * canvas.height) / box.height,
  ];
}

function paint(ctx: CanvasRenderingContext2D, stroke: Stroke, from: Point, to: Point) {
  ctx.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
  ctx.strokeStyle = '#142139';
  ctx.lineWidth = stroke.width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(...from);
  ctx.lineTo(...to);
  ctx.stroke();
}

// Keep history in drawing coordinates so resizing chat does not resample or distort ink.
function replay(canvas: HTMLCanvasElement, history: Mark[]) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const mark of history.slice(history.lastIndexOf('clear') + 1)) {
    if (mark === 'clear') continue;
    mark.points.forEach((p, i) => paint(ctx, mark, mark.points[i - 1] ?? p, p));
  }
}

export function snapshot(canvas: HTMLCanvasElement): PendingChatImage | null {
  const paper = document.createElement('canvas');
  const { width, height } = canvas;
  paper.width = width;
  paper.height = height;
  const ctx = paper.getContext('2d');
  if (!ctx) throw new Error('无法生成手写图片');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(canvas, 0, 0);
  // Erasing everything can leave a nonempty undo history on a blank sheet.
  if (!ctx.getImageData(0, 0, width, height).data.some((value) => value < 230)) return null;
  const url = paper.toDataURL('image/jpeg', 0.87);
  if (!url.startsWith('data:image/jpeg;base64,')) throw new Error('无法生成手写图片');
  paper.width = 360;
  paper.height = Math.round((360 * height) / width);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, paper.width, paper.height);
  ctx.drawImage(canvas, 0, 0, paper.width, paper.height);
  return {
    id: crypto.randomUUID(),
    mimeType: 'image/jpeg',
    name: '手写作答.jpg',
    dataBase64: url.slice(url.indexOf(',') + 1),
    thumbnailDataUrl: paper.toDataURL('image/jpeg', 0.7),
  };
}

function InkAnswer({ question, report }: AnswerProps) {
  const { ask, archiveInk } = useChatInteraction();
  const canvas = useRef<HTMLCanvasElement>(null);
  const active = useRef<{ id: number; stroke: Stroke } | null>(null);
  const [erasing, setErasing] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [count, setCount] = useState(0);
  const [warning, setWarning] = useState('');
  const empty = !count || marks[count - 1] === 'clear';

  function go(next: number) {
    if (!canvas.current || active.current) return;
    replay(canvas.current, marks.slice(0, next));
    setCount(next);
    setWarning('');
  }
  function append(mark: Mark) {
    setMarks([...marks.slice(0, count), mark]);
    setCount(count + 1);
    setWarning('');
  }
  function begin(event: InkEvent) {
    if (active.current || event.button !== 0 || !event.isPrimary) return;
    const el = event.currentTarget;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    event.preventDefault();
    el.setPointerCapture(event.pointerId);
    const p = point(event);
    const stroke = {
      erase: erasing,
      width: ((erasing ? 22 : 2) * el.width) / el.getBoundingClientRect().width,
      points: [p],
    };
    active.current = { id: event.pointerId, stroke };
    paint(ctx, stroke, p, p);
    setDrawing(true);
  }
  function move(event: InkEvent) {
    if (active.current?.id !== event.pointerId) return;
    const ctx = event.currentTarget.getContext('2d');
    if (!ctx) return;
    const { stroke } = active.current;
    const p = point(event);
    paint(ctx, stroke, stroke.points[stroke.points.length - 1], p);
    stroke.points.push(p);
  }
  function finish(event: InkEvent) {
    if (active.current?.id !== event.pointerId) return;
    if (event.type === 'pointerup') move(event);
    append(active.current.stroke);
    active.current = null;
    setDrawing(false);
  }

  function submit() {
    if (!ask || !canvas.current || active.current) return;
    let image;
    try {
      image = snapshot(canvas.current);
    } catch {
      setWarning('手写图片生成失败，请重试。');
      return;
    }
    if (!image) {
      setWarning('画布还是空的，请先写下答案。');
      return;
    }
    report('已提交手写作答，答案见随附图片。');
    if (archiveInk) {
      const { width, height } = canvas.current;
      const scale = Math.min(INK_WIDTH / width, INK_HEIGHT / height);
      const visible = marks.slice(0, count);
      archiveInk({
        imageId: image.id,
        strokes: visible
          .slice(visible.lastIndexOf('clear') + 1)
          .filter((m): m is Stroke => m !== 'clear')
          .map((mark) => ({
            tool: mark.erase ? 'eraser' : 'pen',
            width: mark.width * scale,
            points: mark.points.map(([x, y]) => ({ x: x * scale, y: y * scale, pressure: 0.4 })),
          })),
      });
    }
    ask(
      '请批改我的手写答案，先核对你读到的内容，再指出第一处需要改进的步骤。如果有看不清的地方，请先向我确认。\n\n题目：' +
        question,
      image,
    );
  }
  return (
    <>
      <div className="ca-paper">
        <canvas
          ref={canvas}
          width={INK_WIDTH}
          height={INK_HEIGHT}
          aria-label="手写答题区"
          className={erasing ? 'is-erasing' : undefined}
          onPointerDown={begin}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={finish}
          onLostPointerCapture={finish}
        />
        {empty && !drawing && <span aria-hidden>在这里写下解题过程</span>}
      </div>
      <div className="ca-footer">
        <div role="group" aria-label="手写工具" className="ca-tools">
          <button
            type="button"
            aria-label="画笔"
            title="画笔"
            aria-pressed={!erasing}
            disabled={drawing}
            onClick={() => setErasing(false)}
          >
            <PenLine size={16} />
          </button>
          <button
            type="button"
            aria-label="橡皮擦"
            title="橡皮擦"
            aria-pressed={erasing}
            disabled={drawing}
            onClick={() => setErasing(true)}
          >
            <Eraser size={16} />
          </button>
          <button
            type="button"
            aria-label="撤销"
            title="撤销"
            disabled={!count || drawing}
            onClick={() => go(count - 1)}
          >
            <Undo2 size={16} />
          </button>
          <button
            type="button"
            aria-label="重做"
            title="重做"
            disabled={count === marks.length || drawing}
            onClick={() => go(count + 1)}
          >
            <Redo2 size={16} />
          </button>
          <button
            type="button"
            aria-label="清空画布"
            title="清空画布"
            disabled={empty || drawing}
            onClick={() => {
              if (canvas.current && !active.current) {
                replay(canvas.current, []);
                append('clear');
              }
            }}
          >
            <Trash2 size={16} />
          </button>
        </div>
        <button
          type="button"
          disabled={!ask || empty || drawing}
          className="ca-submit"
          onClick={submit}
        >
          提交答案
          <ArrowUp size={15} />
        </button>
      </div>
      {warning && <span role="alert">{warning}</span>}
    </>
  );
}

function OralAnswer({ question, report }: AnswerProps) {
  const { ask } = useChatInteraction();
  const [draft, setDraft] = useState('');
  const answer = draft.trim();
  const tooLong = answer.length > 3000;
  function submit() {
    if (!ask || !answer || tooLong) return;
    report('我的复述\n' + answer);
    ask(
      '请评价我对这道题的复述，指出理解正确的部分和遗漏的关键点，再追问一个问题。\n\n题目：' +
        question +
        '\n\n我的复述：' +
        answer,
    );
  }
  return (
    <>
      <textarea
        aria-label="复述稿"
        rows={5}
        value={draft}
        placeholder="用自己的话解释这道题…"
        onChange={(event) => setDraft(event.target.value)}
      />
      <div className="ca-footer">
        {ask && <VoiceInputButton value={draft} onChange={setDraft} />}
        <span className="ca-hint">提交前可编辑文字</span>
        <button
          type="button"
          className="ca-submit"
          disabled={!ask || !answer || tooLong}
          onClick={submit}
        >
          提交复述
          <ArrowUp size={15} />
        </button>
      </div>
      {tooLong && <span role="alert">请将复述精简到 3000 字以内。</span>}
    </>
  );
}

export function ChatAnswer({
  kind,
  data,
  report,
}: {
  kind: string;
  data: Record<string, unknown>;
  report: AnswerProps['report'];
}) {
  const question = typeof data.question === 'string' ? data.question.trim() : '';
  if (!question || question.length > 2000 || (kind !== 'ink' && kind !== 'oral')) return null;
  const Form = kind === 'ink' ? InkAnswer : OralAnswer;
  return (
    <div className="ca-answer">
      <div className="ca-question">
        {question.includes('\n') && !question.includes('$') ? (
          question
        ) : (
          <ProblemTitleText content={question} forceInlineMath />
        )}
      </div>
      <Form key={question} question={question} report={report} />
    </div>
  );
}
