import { Activity, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, NotebookPen, Plus, Save, Trash2 } from 'lucide-react';
import {
  createHandwritingDraft,
  removeHandwritingPage,
  type HandwritingDraft,
  type InkStroke,
} from '../data/handwriting-draft';
import { renderHandwritingPage } from '../data/handwriting-answer';
import { saveWorkspaceFile } from '../data/workspace-files';
import { addNotebookPage, encodeNotebook, decodeNotebook } from '../lib/ink-notebook';
import type { CourseFolder } from '../lib/course-files';
import { HandwritingPanel } from './problem-bank/handwriting-answer-input';
import { HandwritingPageDeleteConfirmation } from './problem-bank/handwriting-page-delete-confirmation';
import WorkspaceSaveDialog, { type WorkspaceEditorProps } from './WorkspaceSaveDialog';
import './word-editor.css';
import './ink-editor.css';

export default function InkEditor({
  id,
  name,
  file,
  wordScope,
  syncLabel,
  courseName,
  initialFolder,
  active,
  dirty,
  onSaved,
  onDirty,
  onRename,
}: WorkspaceEditorProps) {
  const [draft, setDraft] = useState<HandwritingDraft | null>(() =>
    file ? null : createHandwritingDraft(id),
  );
  const [redo, setRedo] = useState(() => new Map<string, InkStroke[]>());
  const [writing, setWriting] = useState(false);
  const [saved, setSaved] = useState(!!file);
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState<'save' | 'delete'>();
  const [error, setError] = useState('');

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    decodeNotebook(id, file).then(
      (value) => {
        if (!cancelled) setDraft(value);
      },
      () => {
        if (!cancelled) setError('无法读取这份手写笔记，请关闭后重新打开。');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [file, id]);

  if (!draft) return <p role={error ? 'alert' : 'status'}>{error || '正在读取手写笔记…'}</p>;
  const note = draft;
  const index = note.pages.findIndex((page) => page.imageId === note.activePageId);
  const page = note.pages[index];
  const busy = writing || saving;

  function change(next: HandwritingDraft) {
    setDraft(next);
    if (!dirty) onDirty(id, true);
    setError('');
  }
  function showPage(next: number) {
    setDraft({ ...note, activePageId: note.pages[next].imageId });
    setError('');
  }
  function deletePage() {
    change(removeHandwritingPage(note, page.imageId));
    setRedo((previous) => {
      const next = new Map(previous);
      next.delete(page.imageId);
      return next;
    });
    setDialog(undefined);
  }
  function closeDialog() {
    setDialog(undefined);
    setError('');
  }
  function requestSave() {
    if (busy || dialog) return;
    setError('');
    setDialog('save');
  }
  async function save({ name: filename, folder }: { name: string; folder: CourseFolder }) {
    if (busy) return;
    setSaving(true);
    try {
      await saveWorkspaceFile(wordScope, id, filename, encodeNotebook(note), folder, 'ink');
      setSaved(true);
      onRename(id, filename);
      onDirty(id, false);
      onSaved(folder);
      closeDialog();
    } catch {
      setError('手写笔记保存失败，请检查本机存储空间或重新选择文件夹。');
    } finally {
      setSaving(false);
    }
  }
  function exportPage() {
    setError('');
    const fail = () => setError('导出失败，请重试。');
    try {
      const canvas = document.createElement('canvas');
      if (!renderHandwritingPage(canvas, page)) return setError('当前页没有笔迹。');
      canvas.toBlob((blob) => {
        if (!blob) return fail();
        const link = document.createElement('a');
        link.download = name + ' - 第' + (index + 1) + '页.png';
        link.href = URL.createObjectURL(blob);
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      }, 'image/png');
    } catch {
      fail();
    }
  }

  return (
    <section
      className="word-pane ink-notebook"
      aria-label="手写笔记"
      onPointerDownCapture={(event) => {
        // Drawing cancels the native focus change. Keep keyboard shortcuts on the paper.
        if (event.pointerType !== 'touch' && event.target instanceof Element)
          event.target.closest<HTMLElement>('.ink-paper-area')?.focus({ preventScroll: true });
      }}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onKeyDownCapture={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
          e.preventDefault();
          e.stopPropagation();
          requestSave();
        }
      }}
    >
      <header className="word-ribbon ink-note-bar">
        <div className="ink-note-title">
          <NotebookPen aria-hidden />
          <strong title={name}>{name}</strong>
        </div>
        <div className="word-actions">
          <button
            type="button"
            aria-label="保存到工作空间"
            title="保存到工作空间"
            disabled={busy}
            onClick={requestSave}
          >
            <Save />
            <span>保存</span>
          </button>
          <button
            type="button"
            className="word-primary"
            aria-label="导出当前页为 PNG"
            title="导出当前页为 PNG"
            disabled={busy}
            onClick={exportPage}
          >
            <Download />
            <span>导出当前页</span>
          </button>
        </div>
      </header>
      <Activity mode={active ? 'visible' : 'hidden'}>
        <HandwritingPanel
          label="笔记画布"
          page={page}
          redoStrokes={redo.get(page.imageId) ?? []}
          disabled={saving}
          writing={writing}
          onWritingChange={setWriting}
          onPageChange={(updated, history) => {
            setWriting(false);
            change({
              ...note,
              pages: note.pages.map((item) => (item.imageId === updated.imageId ? updated : item)),
            });
            setRedo((previous) => new Map(previous).set(updated.imageId, history));
          }}
        />
      </Activity>
      {error && !dialog && (
        <div className="ink-note-error" role="alert">
          {error}
        </div>
      )}
      <div className="ink-note-bar ink-note-pages" role="group" aria-label="手写笔记页面">
        <button
          type="button"
          aria-label="上一页"
          disabled={busy || index === 0}
          onClick={() => showPage(index - 1)}
        >
          <ChevronLeft />
        </button>
        <select
          aria-label="切换手写页面"
          value={index}
          disabled={busy}
          onChange={(e) => showPage(Number(e.target.value))}
        >
          {note.pages.map((item, i) => (
            <option key={item.imageId} value={i}>
              第 {i + 1} / {note.pages.length} 页
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-label="下一页"
          disabled={busy || index === note.pages.length - 1}
          onClick={() => showPage(index + 1)}
        >
          <ChevronRight />
        </button>
        <button type="button" disabled={busy} onClick={() => change(addNotebookPage(note))}>
          <Plus />
          加页
        </button>
        <button
          type="button"
          aria-label="删除当前页"
          title="删除当前页"
          disabled={busy || note.pages.length === 1}
          onClick={() => (page.strokes.length ? setDialog('delete') : deletePage())}
        >
          <Trash2 />
        </button>
        <small>{dirty || !saved ? '未保存' : syncLabel || '已保存到本机'}</small>
      </div>
      {active && dialog === 'save' && (
        <WorkspaceSaveDialog
          kind="ink"
          scope={wordScope}
          id={id}
          course={courseName}
          initialName={name}
          initialFolder={initialFolder}
          busy={saving}
          error={error}
          onCancel={closeDialog}
          onSave={save}
        />
      )}
      {active && dialog === 'delete' && (
        <HandwritingPageDeleteConfirmation
          pageNumber={index + 1}
          busy={busy}
          onCancel={closeDialog}
          onConfirm={deletePage}
        />
      )}
    </section>
  );
}
