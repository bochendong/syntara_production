import { useFileSyncLabels } from './useFileSyncLabels';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, Download, FolderOpen, BookOpen, X } from 'lucide-react';
import {
  temporaryDB,
  readPractice,
  readChatFile,
  watchChatFiles,
  type TemporaryFile,
  type PracticeCopy,
} from '../data/chat-temporary-files';
import { ChatRichText } from './chat-rich/ChatRichText';
import { ChatInteraction, type ChatInteractionActions } from './chat-rich/chat-interaction';
import './general-files.css';

export function GeneralFiles({
  scope,
  actions,
}: {
  scope: string;
  actions: ChatInteractionActions;
}) {
  const [files, setFiles] = useState<TemporaryFile[]>([]);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [opened, setOpened] = useState<PracticeCopy | null>(null);
  const labels = useFileSyncLabels(temporaryDB, scope, true);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    void import('../data/workspace-cloud')
      .then(({ enableWorkspaceSync }) => {
        if (active) stop = enableWorkspaceSync(scope, setStatus, () => {});
      })
      .catch(() => {
        if (active) setStatus('文件同步未连接，改动已留在本机。');
      });
    const sub = watchChatFiles(scope).subscribe({
      next: setFiles,
      error: () => setError('暂时无法读取普通聊天文件。'),
    });
    return () => {
      active = false;
      stop?.();
      sub.unsubscribe();
    };
  }, [scope]);
  async function open(row: TemporaryFile) {
    setError('');
    try {
      if (row.kind === 'practice') {
        const copy = await readPractice(scope, row);
        if (dialog.current?.open) setOpened(copy);
        return;
      }
      const file = await readChatFile(scope, row);
      const link = document.createElement('a');
      link.download = file.name;
      link.href = URL.createObjectURL(file);
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch {
      setError('文件暂时无法打开，请等待同步完成后重试。');
    }
  }
  if (!files.length && !status && !error) return null;
  return (
    <div className="general-files">
      <button type="button" onClick={() => dialog.current?.showModal()}>
        <FolderOpen size={15} />
        临时文件
      </button>
      {(status || error) && <span role="status">{error || status}</span>}
      <dialog ref={dialog} aria-label="普通聊天临时文件" onClose={() => setOpened(null)}>
        <header>
          {opened && (
            <button type="button" aria-label="返回临时文件" onClick={() => setOpened(null)}>
              <ChevronLeft size={18} />
            </button>
          )}
          <strong>{opened?.name ?? '普通聊天 · 临时文件'}</strong>
          <button type="button" aria-label="关闭临时文件" onClick={() => dialog.current?.close()}>
            <X size={18} />
          </button>
        </header>
        {error && <p role="alert">{error}</p>}
        {opened ? (
          <ChatInteraction.Provider
            value={{
              report: (summary) => actions.report(summary + '\n归档练习：' + opened.context),
              ask: actions.ask
                ? (prompt, image) => {
                    dialog.current?.close();
                    actions.ask?.(prompt, image);
                  }
                : undefined,
            }}
          >
            <ChatRichText text={opened.text} />
          </ChatInteraction.Provider>
        ) : (
          files.map((row) => (
            <button type="button" key={row.id} onClick={() => void open(row)}>
              {row.kind === 'practice' ? <BookOpen size={16} /> : <Download size={16} />}
              <span>{row.name}</span>
              <small>{labels?.get(row.id)}</small>
              <small>{row.kind === 'practice' ? '打开' : '下载'}</small>
            </button>
          ))
        )}
      </dialog>
    </div>
  );
}
