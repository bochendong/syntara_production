import { useCallback, useLayoutEffect, useRef, type ReactNode } from 'react';
import { diagramFrame } from '../../data/answer-diagram';
import {
  handwritingHasContent,
  handwritingPages,
  INK_HEIGHT,
  INK_WIDTH,
  redrawInk,
  type HandwritingAnswer,
  type HandwritingDocument,
} from '../../data/handwriting-draft';
import { HandwritingPanel } from './handwriting-answer-input';
import {
  HandwritingDocumentInput,
  type HandwritingPageEditorProps,
} from './handwriting-document-input';
import './exam-drawing.css';

function Figure({ src, english }: { src: string; english: boolean }) {
  return (
    <img
      alt={english ? 'Drawing template' : '作答底图'}
      draggable={false}
      src={src}
      style={{
        position: 'absolute',
        left: diagramFrame.x * 100 + '%',
        top: diagramFrame.y * 100 + '%',
        width: diagramFrame.width * 100 + '%',
        height: diagramFrame.height * 100 + '%',
        objectFit: 'contain',
        objectPosition: 'center top',
      }}
    />
  );
}

export function DrawingAttachment({
  answer,
  background,
  edit,
  busy,
  english,
}: {
  answer?: HandwritingAnswer;
  background?: string;
  edit: () => void;
  busy: boolean;
  english: boolean;
}) {
  const pages = answer ? handwritingPages(answer).filter(handwritingHasContent) : [];
  return (
    <button
      type="button"
      className="exam-drawing-attachment"
      contentEditable={false}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      disabled={busy}
      onClick={edit}
    >
      {pages.length
        ? english
          ? 'Edit drawing'
          : '编辑绘图'
        : english
          ? 'Add drawing'
          : '绘图作答'}
      {pages.map(({ imageId, strokes }) => (
        <span key={imageId} className="exam-drawing-thumbnail">
          {background && <Figure src={background} english={english} />}
          <canvas
            width={INK_WIDTH / 2}
            height={INK_HEIGHT / 2}
            ref={(node) => {
              const ctx = node?.getContext('2d');
              if (!ctx) return;
              ctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
              redrawInk(ctx, strokes);
            }}
          />
        </span>
      ))}
      <small>{english ? 'Submitted with your text' : '与文字一同提交'}</small>
    </button>
  );
}

export function ExamDrawing({
  draftKey,
  english,
  background,
  onChange,
  close,
  children,
}: {
  draftKey: string;
  english: boolean;
  background?: string;
  onChange: (answer: HandwritingDocument) => void;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const editor = useCallback(
    (props: HandwritingPageEditorProps) => (
      <HandwritingPanel
        {...props}
        underlay={background && <Figure src={background} english={english} />}
      />
    ),
    [background, english],
  );
  return (
    <dialog
      ref={dialog}
      aria-label={english ? 'Drawing' : '绘图作答'}
      className="exam-drawing"
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header>
        <strong>{english ? 'Drawing' : '绘图作答'}</strong>
        <span>{english ? 'Submitted with your text' : '绘图与文字一同提交'}</span>
        <button type="button" className="pp-run-button" onClick={close}>
          {english ? 'Done' : '完成绘图'}
        </button>
      </header>
      <details>
        <summary>{english ? 'Show question' : '查看题面'}</summary>
        <div>{children}</div>
      </details>
      <HandwritingDocumentInput
        draftKey={draftKey}
        PageEditor={editor}
        disabled={false}
        onHandwritingChange={onChange}
      />
    </dialog>
  );
}
