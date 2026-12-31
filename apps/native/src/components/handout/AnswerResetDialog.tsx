import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import './answer-reset-dialog.css';

type Props = {
  part: boolean;
  memory?: boolean;
  code?: boolean;
  error?: string | null;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function AnswerResetDialog({ part, memory, code, error, busy, onCancel, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      className="rr-dialog"
      aria-label="重置作答"
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <h3>重置{part ? '当前小问' : '本题'}的作答？</h3>
      <p>
        将清空当前作答{memory ? '和内存图布局' : ''}
        {code ? '，恢复起始代码' : ''}，保留{part ? '其他小问和' : ''}提交记录。
      </p>
      {error && <p role="alert">{error}</p>}
      <footer>
        <button type="button" disabled={busy} onClick={onCancel}>
          取消
        </button>
        <button type="button" disabled={busy} onClick={onConfirm}>
          确认重置
        </button>
      </footer>
    </dialog>,
    document.body,
  );
}
