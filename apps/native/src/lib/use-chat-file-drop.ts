import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';
import type { ChatFileSource, WorkspaceFileReader } from '../data/chat-files';

const workspaceType = 'application/x-syntara-workspace-file';
export type WorkspaceChat = {
  add: (read: WorkspaceFileReader) => void;
  startDrag: (transfer: DataTransfer, read: WorkspaceFileReader) => void;
};

/** Only accept file drops over the visible chat; never navigate to a dropped file. */
export function useChatFileDrop(
  target: RefObject<HTMLElement | null>,
  enabled: boolean,
  onFiles: (files: ChatFileSource) => void,
) {
  const [dragging, setDragging] = useState(false);
  const receive = useEffectEvent(onFiles);
  const source = useRef<{ token: string; read: WorkspaceFileReader } | null>(null);
  // Keep the reader inside this workspace. A drag never exports content or a file path.
  function startDrag(transfer: DataTransfer, read: WorkspaceFileReader) {
    const token = crypto.randomUUID();
    transfer.effectAllowed = 'copy';
    transfer.setData(workspaceType, token);
    source.current = { token, read };
  }

  useEffect(() => {
    let depth = 0;
    const isFileDrag = (event: DragEvent) =>
      event.dataTransfer?.types.includes('Files') ||
      (source.current && event.dataTransfer?.types.includes(workspaceType));
    const isChatTarget = (event: DragEvent) =>
      enabled && event.target instanceof Node && Boolean(target.current?.contains(event.target));
    const reset = () => {
      source.current = null;
      depth = 0;
      setDragging(false);
    };
    const enter = (event: DragEvent) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      depth += 1;
      setDragging(isChatTarget(event));
    };
    const over = (event: DragEvent) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      const accepted = isChatTarget(event);
      if (event.dataTransfer) event.dataTransfer.dropEffect = accepted ? 'copy' : 'none';
      setDragging(accepted);
    };
    const leave = (event: DragEvent) => {
      if (!isFileDrag(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const drop = (event: DragEvent) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      const accepted = isChatTarget(event);
      const files = Array.from(event.dataTransfer?.files ?? []);
      const internal = source.current;
      reset();
      if (!accepted) return;
      if (internal && event.dataTransfer?.getData(workspaceType) === internal.token)
        receive(internal.read);
      else if (files.length) receive(files);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') reset();
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    window.addEventListener('dragend', reset);
    window.addEventListener('blur', reset);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
      window.removeEventListener('dragend', reset);
      window.removeEventListener('blur', reset);
      window.removeEventListener('keydown', escape);
    };
  }, [target, enabled]);

  return { dragging: enabled && dragging, startDrag };
}
