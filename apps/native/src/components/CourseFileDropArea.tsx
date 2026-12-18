import { useEffect, useState, type DragEvent, type MouseEventHandler, type ReactNode } from 'react';
import { isHandoutFolder, uploadDestination, type WorkspaceFolder } from '../lib/course-files';
import { clipboardFiles } from '../lib/clipboard-files';

export function CourseFileDropArea({
  folder,
  folders,
  canManageHandouts,
  folderName,
  busy,
  onFiles,
  onError,
  onContextMenu,
  focusOnOpen,
  children,
}: {
  folder: WorkspaceFolder | null;
  folders: WorkspaceFolder[];
  canManageHandouts: boolean;
  folderName: (id: WorkspaceFolder) => string;
  busy: boolean;
  onFiles: (
    files: File[],
    target: NonNullable<ReturnType<typeof uploadDestination>>,
  ) => Promise<void>;
  onError: (message: string) => void;
  onContextMenu: MouseEventHandler<HTMLDivElement>;
  focusOnOpen?: boolean;
  children: ReactNode;
}) {
  const [hovered, setHovered] = useState<WorkspaceFolder | null | undefined>();
  const dragging = hovered !== undefined;
  function target(event: DragEvent<HTMLDivElement>) {
    const id = (event.target as Element)
      .closest('[data-folder-id]')
      ?.getAttribute('data-folder-id');
    return folders.find((name) => name === id) ?? folder;
  }
  function blocked(id: WorkspaceFolder | null) {
    if (busy) return '正在处理文件，请稍后再上传。';
    if (uploadDestination(id, canManageHandouts)) return '';
    if (id === '讲义' && canManageHandouts) return '请拖到具体的讲义文件夹。';
    if (!id) return '请拖到可上传的文件夹。';
    return '此文件夹只读，不能在这里上传。';
  }

  useEffect(() => {
    if (!dragging) return;
    const reset = () => setHovered(undefined);
    window.addEventListener('blur', reset);
    window.addEventListener('dragend', reset);
    window.addEventListener('drop', reset);
    return () => {
      window.removeEventListener('blur', reset);
      window.removeEventListener('dragend', reset);
      window.removeEventListener('drop', reset);
    };
  }, [dragging]);

  function over(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    // The window-level chat handler otherwise sets dropEffect to none outside chat.
    event.stopPropagation();
    const id = target(event);
    event.dataTransfer.dropEffect = blocked(id) ? 'none' : 'copy';
    setHovered(id);
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    setHovered(undefined);
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    const id = target(event);
    const destination = uploadDestination(id, canManageHandouts);
    if (!destination || busy) {
      onError(blocked(id));
      return;
    }
    const data = event.dataTransfer;
    if (Array.from(data.items).some((item) => item.webkitGetAsEntry?.()?.isDirectory)) {
      onError(
        isHandoutFolder(destination)
          ? '请拖入单个或多个讲义文件。'
          : '请使用上方的「上传文件夹」保留目录结构。',
      );
      return;
    }
    void onFiles(clipboardFiles(data), destination);
  }

  return (
    <div className="cf-drop-area">
      <div
        className="cf-scroll"
        ref={(node) => {
          if (node && focusOnOpen && document.activeElement === document.body)
            node.focus({ preventScroll: true });
        }}
        tabIndex={-1}
        onContextMenu={onContextMenu}
        onDragOver={over}
        onDragLeave={(event) => {
          if (
            event.relatedTarget instanceof Node &&
            event.currentTarget.contains(event.relatedTarget)
          )
            return;
          setHovered(undefined);
        }}
        onDrop={drop}
      >
        {children}
      </div>
      {dragging && (
        <div className="cf-drop-hint" role="status">
          {blocked(hovered) || (hovered && '松开以上传到「' + folderName(hovered) + '」')}
        </div>
      )}
    </div>
  );
}
