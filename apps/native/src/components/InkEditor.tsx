import { Activity, useEffect, useEffectEvent, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, NotebookPen, Plus, Save, Trash2 } from 'lucide-react';
import {
  createHandwritingDraft,
  notebookPageHeight,
  removeHandwritingPage,
  setInkPaper,
  type HandwritingDraft,
  type HandwritingPage,
  type InkStroke,
} from '../data/handwriting-draft';
import { renderHandwritingPage } from '../data/handwriting-answer';
import {
  loadWorkspaceFile,
  saveWorkspaceFile,
  WorkspaceError,
  WorkspaceVersionError,
} from '../data/workspace-files';
import { addNotebookPage, encodeNotebook, decodeNotebook } from '../lib/ink-notebook';
import type { CourseFolder } from '../lib/course-files';
import { HandwritingPanel } from './problem-bank/handwriting-answer-input';
import { InkWatch } from './InkWatch';
import { useInkLive } from './use-ink-live';
import { InkPageMenu } from './problem-bank/ink-page-menu';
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
  liveEnabled = false,
  workspaceTime,
  onSavedCopy,
  courseName,
  initialFolder,
  active,
  dirty,
  onSaved,
  onDirty,
  onRename,
}: WorkspaceEditorProps & { liveEnabled?: boolean }) {
  const [draft, setDraft] = useState<HandwritingDraft | null>(() =>
    file ? null : createHandwritingDraft(id),
  );
  const [writing, setWriting] = useState(false);
  const [savedTime, setSavedTime] = useState(file?.lastModified);
  const saved = savedTime !== undefined;
  const [conflict, setConflict] = useState(false);
  const outdated = saved && workspaceTime !== undefined && savedTime !== workspaceTime;
  const saveCopy = conflict || outdated;
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState<'save' | 'delete'>();
  const [error, setError] = useState('');

  useEffect(() => {
    if (!file || draft) return;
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
  }, [file, id, draft]);

  const [revision, setRevision] = useState(0);
  const [choice, choose] = useState<'watch' | 'mine'>();
  const key = JSON.stringify([wordScope, id]);
  const live = useInkLive(key, active && saved && liveEnabled, draft, dirty);
  const busy = writing || saving;
  const canRefresh = !!draft && !dirty && !busy && !dialog;
  const renameIfChanged = useEffectEvent((updatedName: string) => {
    if (name !== updatedName) onRename(id, updatedName);
  });
  // Reuse the workspace metadata subscription. A new stroke or a newer revision
  // cancels the pending read, so a file arriving mid-edit cannot replace the canvas.
  useEffect(() => {
    if (!canRefresh || !outdated) return;
    let closed = false;
    loadWorkspaceFile(wordScope, id)
      .then(async (next) => {
        // Immediately after a local save, the query can still report the previous
        // timestamp. Wait for the matching notification instead of flagging a read error.
        if (closed || next.lastModified !== workspaceTime) return;
        const updated = await decodeNotebook(id, next);
        if (closed) return;
        setDraft((shown) => ({
          ...updated,
          activePageId:
            shown && updated.pages.some((item) => item.imageId === shown.activePageId)
              ? shown.activePageId
              : updated.activePageId,
        }));
        setRevision((value) => value + 1);
        setSavedTime(workspaceTime);
        setConflict(false);
        setError('');
        renameIfChanged(next.name);
      })
      .catch(() => {
        if (!closed) setError('无法读取新版笔记。当前内容已保留，可以另存为副本。');
      });
    return () => {
      closed = true;
    };
  }, [canRefresh, outdated, wordScope, id, workspaceTime]);

  if (!draft) return <p role={error ? 'alert' : 'status'}>{error || '正在读取手写笔记…'}</p>;
  const note = draft;
  const index = note.pages.findIndex((page) => page.imageId === note.activePageId);
  const page = note.pages[index];
  const pageHeight = notebookPageHeight(page);
  const theirs = live.source?.document;
  const theirIndex = theirs
    ? theirs.pages.findIndex((item) => item.imageId === theirs.activePageId)
    : -1;
  const watchedPage = theirs?.pages[theirIndex];
  const watching = !!(
    live.session &&
    watchedPage &&
    !dialog &&
    !busy &&
    (choice === 'watch' || (!choice && !dirty && live.source?.online))
  );

  function change(next: HandwritingDraft) {
    setDraft(next);
    if (!dirty) onDirty(id, true);
    setError('');
  }
  function share(updated: HandwritingPage, stroke: InkStroke | null) {
    const session = live.getSession();
    if (!session) return;
    if (stroke) session.stroke(updated.imageId, stroke);
    else
      session.publish({
        ...note,
        pages: note.pages.map((item) => (item.imageId === updated.imageId ? updated : item)),
      });
  }
  function showPage(next: number) {
    setDraft({ ...note, activePageId: note.pages[next].imageId });
    setError('');
  }
  function deletePage() {
    change(removeHandwritingPage(note, page.imageId));
    setDialog(undefined);
  }
  function closeDialog() {
    setDialog(undefined);
    setError('');
  }
  function requestSave() {
    if (busy || dialog || watching) return;
    setError('');
    setDialog('save');
  }
  async function save({ name: filename, folder }: { name: string; folder: CourseFolder }) {
    if (busy) return;
    setSaving(true);
    try {
      const content = encodeNotebook(note);
      if (saveCopy) {
        if (!onSavedCopy) throw new WorkspaceError('请重新打开笔记后再编辑。');
        const copyId = crypto.randomUUID();
        const time = await saveWorkspaceFile(wordScope, copyId, filename, content, folder, 'ink');
        onSavedCopy(
          copyId,
          new File([content], filename, { type: content.type, lastModified: time }),
          folder,
        );
        closeDialog();
        return;
      }
      const time = await saveWorkspaceFile(
        wordScope,
        id,
        filename,
        content,
        folder,
        'ink',
        undefined,
        savedTime,
      );
      setSavedTime(time);
      choose('mine');
      onRename(id, filename);
      onDirty(id, false);
      onSaved(folder);
      closeDialog();
    } catch (reason) {
      if (reason instanceof WorkspaceVersionError) setConflict(true);
      setError(
        reason instanceof WorkspaceError
          ? reason.message
          : '手写笔记保存失败，请检查本机存储空间或重新选择文件夹。',
      );
    } finally {
      setSaving(false);
    }
  }
  function exportPage() {
    setError('');
    const fail = () => setError('导出失败，请重试。');
    try {
      const canvas = document.createElement('canvas');
      if (!renderHandwritingPage(canvas, page, pageHeight)) return setError('当前页没有笔迹。');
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
      data-writing={watching ? undefined : true}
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
            disabled={busy || watching}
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
            disabled={busy || watching}
            onClick={exportPage}
          >
            <Download />
            <span>导出当前页</span>
          </button>
        </div>
      </header>
      {live.source && (
        <div className="ink-live-bar" data-online={live.source.online || undefined}>
          <span role="status">
            {live.source.name}
            {live.source.online ? ' 正在写' : ' 已断开'}
          </span>
          {watching && theirs && theirs.pages.length > 1 && (
            <small>
              第 {theirIndex + 1} / {theirs.pages.length} 页
            </small>
          )}
          {watching && live.source.online && live.source.delay !== undefined && (
            <small title="一来一回的网络时间">
              {live.source.direct ? '直连' : '经服务器'} {live.source.delay} 毫秒
            </small>
          )}
          <button
            type="button"
            disabled={busy || !!dialog || !watchedPage}
            onClick={() => choose(watching ? 'mine' : 'watch')}
          >
            {watching ? '回到我的笔记' : '看实时'}
          </button>
        </div>
      )}
      {watching && active && live.session && watchedPage && (
        <InkWatch session={live.session} page={watchedPage} />
      )}
      <Activity mode={active && !watching ? 'visible' : 'hidden'}>
        <HandwritingPanel
          key={revision}
          historyKey={key}
          label="笔记画布"
          notebook
          pageHeight={pageHeight}
          page={page}
          disabled={saving}
          writing={writing}
          onWritingChange={setWriting}
          onLive={share}
          onPageChange={(updated) => {
            setWriting(false);
            change({
              ...note,
              pages: note.pages.map((item) => (item.imageId === updated.imageId ? updated : item)),
            });
          }}
        />
      </Activity>
      {error && !dialog && (
        <div className="ink-note-error" role="alert">
          {error}
        </div>
      )}
      <div
        className="ink-note-bar ink-note-pages"
        role="group"
        aria-label="手写笔记页面"
        hidden={watching}
      >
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
        <InkPageMenu
          disabled={busy}
          paper={page.paper}
          onAdd={(place, paper) => change(addNotebookPage(note, place, paper))}
          onPaper={(paper) => change(setInkPaper(note, paper))}
        >
          <Plus />
          加页
        </InkPageMenu>
        <button
          type="button"
          aria-label="删除当前页"
          title="删除当前页"
          disabled={busy || note.pages.length === 1}
          onClick={() => (page.strokes.length ? setDialog('delete') : deletePage())}
        >
          <Trash2 />
        </button>
        {live.watchers.length > 0 && (
          <small className="ink-live-watchers">{live.watchers.join('、')} 正在看</small>
        )}
        <small>{dirty || !saved ? '未保存' : syncLabel || '已保存到本机'}</small>
      </div>
      {active && dialog === 'save' && (
        <WorkspaceSaveDialog
          kind="ink"
          scope={wordScope}
          id={id}
          course={courseName}
          saveAs={saveCopy}
          initialName={saveCopy ? name.slice(0, 87) + ' 副本' : name}
          initialFolder={initialFolder}
          busy={saving}
          error={
            error || (saveCopy ? '原笔记已在其他位置更改。将单独保存本机内容，保留原件。' : '')
          }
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
