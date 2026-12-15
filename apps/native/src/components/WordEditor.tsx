import { FileVisual } from './FileVisual';
import {
  BookOpen,
  Eye,
  Keyboard,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  CloudCheck,
  Cloud,
  Minus,
  Plus,
  Printer,
  Sparkles,
} from 'lucide-react';
import { liveQuery } from 'dexie';
import { useImperativeHandle, useMemo, type Ref } from 'react';
import { readingKey } from '../data/paper-ink';
import LessonReader, { printPaper } from './LessonReader';
import { WordRevision } from './WordRevision';
import LessonDialog, { snapshot, storeLesson, type Snapshot } from './LessonDialog';
import { exportLesson, serializeBook, reconcileEdit } from '../data/teaching-paper';
import { publicBook } from '../data/teaching';
import { clipboardFiles } from '../lib/clipboard-files';
import { picture } from './WordInsertDialog';
import { insertionPoint, insertWordContent } from './word-insert';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { SuperDocEditor, type SuperDocRef, type SuperDocInstance } from '@superdoc/react';
import { Download, Save, MessageSquareQuote, FileText, LoaderCircle } from 'lucide-react';
import { accountStorageKey } from '../data/browser-runtime';
import {
  listWorkspaceFiles,
  importWorkspaceFile,
  saveWorkspaceFile,
} from '../data/workspace-files';
import '@superdoc/react/style.css';
import { wordFilename, type CourseFolder } from '../lib/course-files';
import WorkspaceSaveDialog, { type WorkspaceEditorProps } from './WorkspaceSaveDialog';
import WordRibbon from './WordRibbon';
import { alignDocumentCaret } from './word-equation-edit';
import { bindWordZoom } from './word-zoom';
import './word-editor.css';

const paragraphMarksKey = 'syntara.native.word.paragraph-marks.v1';

function showParagraphMarks() {
  try {
    return localStorage.getItem(accountStorageKey(paragraphMarksKey)) !== 'false';
  } catch {
    return true;
  }
}

type Props = WorkspaceEditorProps & {
  onBrowse?: () => void;
  courseTitle?: string;
  onQuote: (name: string, text: string) => boolean;
};

function DocumentEditor({
  lesson,
  onLesson,
  onCommit,
  readAction,
  id,
  file,
  name,
  wordScope,
  courseName,
  initialFolder,
  onSaved,
  active,
  dirty,
  onDirty,
  onRename,
  onQuote,
  readOnly = false,
  syncLabel,
}: Props & {
  lesson?: Snapshot;
  onLesson?: (quote?: string) => void;
  onCommit?: (reading?: Snapshot) => void;
  readAction?: Ref<() => void>;
}) {
  const editor = useRef<SuperDocRef>(null);
  const reading =
    readOnly && lesson && (lesson.record.templated || lesson.book.items.length)
      ? lesson
      : undefined;
  const [copy, setCopy] = useState<{ source: File; file: File }>();
  useEffect(() => {
    if (!reading) return;
    let live = true;
    void exportLesson(reading, 'reading').then(
      (file) => {
        if (live) setCopy({ source: reading.file, file });
      },
      () => {
        if (live) setCopy({ source: reading.file, file: reading.file });
      },
    );
    return () => {
      live = false;
    };
  }, [reading]);
  const canvas = useRef<HTMLDivElement>(null);
  const version = useRef(0);
  const savedVersion = useRef(0);
  const ready = useRef(false);
  const [instance, setInstance] = useState<SuperDocInstance | null>(null);
  const [layoutOptions] = useState(() => ({
    showFormattingMarks: !readOnly && showParagraphMarks(),
  }));
  const loaded = instance !== null;
  useEffect(() => {
    if (!instance || !active) return;
    // Document tabs stay mounted. Apply the latest view preference on return.
    instance.setShowFormattingMarks(!readOnly && showParagraphMarks());
    if (readOnly) return;
    function remember({ showFormattingMarks }: { showFormattingMarks: boolean }) {
      try {
        localStorage.setItem(accountStorageKey(paragraphMarksKey), String(showFormattingMarks));
      } catch {
        // The editor can still toggle marks when storage is unavailable.
      }
    }
    instance.on('formatting-marks-change', remember);
    return () => {
      instance.off('formatting-marks-change', remember);
    };
  }, [active, instance, readOnly]);
  useEffect(() => {
    if (active && instance && canvas.current) return alignDocumentCaret(canvas.current, instance);
  }, [active, instance]);
  useEffect(() => {
    if (active && instance && canvas.current) return bindWordZoom(canvas.current, instance);
  }, [active, instance]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [saved, setSaved] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [label, setLabel] = useState(name.replace(/\.docx$/i, ''));
  useEffect(() => {
    setLabel(name.replace(/\.docx$/i, ''));
  }, [name]);
  const filename = wordFilename(label);

  function chooseFolder() {
    if (!loaded || busy) return;
    setNotice('');
    setSaveError('');
    setChoosing(true);
  }

  function changed() {
    if (!ready.current) return;
    version.current++;
    if (!dirty) onDirty(id, true);
    setNotice('');
  }

  // Switching modes must use the same export and anchor validation as an
  // ordinary save. Never open a stale reader if the transaction fails.
  useImperativeHandle(readAction, () => () => {
    if (busy || choosing) return;
    if (canvas.current?.closest('.word-pane')?.querySelector('.we-mode')) {
      setNotice('请先按回车完成公式或按 Esc 取消，再切换到阅读');
      return;
    }
    if (dirty || version.current !== savedVersion.current) {
      void save({ name: filename, folder: '讲义' }, true);
    } else if (lesson) {
      onCommit?.(lesson);
    }
  });

  async function save(destination?: { name: string; folder: CourseFolder }, readAfter = false) {
    const instance = editor.current?.getInstance();
    if (!instance || busy || !loaded) return;
    const current = version.current;
    setBusy(true);
    setNotice('');
    try {
      const blob = await instance.export({
        triggerDownload: false,
        commentsType: 'external',
        isFinalDoc: false,
      });
      if (!blob?.size) throw new Error();
      if (!destination) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
        setNotice('已请求下载，请检查下载列表');
      } else {
        const { name, folder } = destination;
        const checked = lesson?.book.items.length
          ? await reconcileEdit(lesson, new File([blob], name, { type: lesson.file.type }))
          : undefined;
        const activities = lesson && serializeBook(checked?.book || lesson.book);
        const savedAt = await saveWorkspaceFile(
          wordScope,
          id,
          name,
          checked?.file || blob,
          folder,
          'doc',
          lesson
            ? {
                expected: lesson.record.savedAt,
                activities,
              }
            : undefined,
        );
        if (!editor.current) return;
        const unchanged = current === version.current;
        if (unchanged) savedVersion.current = current;
        if (readAfter && unchanged && lesson) {
          const file = new File([checked?.file || blob], name, { type: lesson.file.type });
          onRename(id, name);
          onDirty(id, false);
          onCommit?.({
            file,
            book: checked?.book || lesson.book,
            record: { ...lesson.record, savedAt, activities, name },
          });
          return;
        }
        onCommit?.();
        setLabel(name.slice(0, -5));
        onRename(id, name);
        setSaved(true);
        onSaved(folder);
        setChoosing(false);
        if (unchanged) onDirty(id, false);
      }
    } catch (e) {
      if (readAfter)
        setNotice(e instanceof Error && e.message ? e.message : '保存失败，已保留编辑内容。');
      else if (destination)
        setSaveError(
          e instanceof Error && e.message
            ? e.message
            : '本机保存失败，请重试或取消后导出 DOCX 副本。',
        );
      else setNotice('导出失败，请重试。');
    } finally {
      setBusy(false);
    }
  }
  function keyDown(event: KeyboardEvent) {
    if ((event.target as Element).closest('dialog')) return;
    if (
      event.currentTarget.querySelector('.we-mode') &&
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === 's'
    ) {
      event.preventDefault();
      setNotice('请先按回车完成公式或按 Esc 取消，再保存文档');
      return;
    }
    if (active && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      event.stopPropagation();
      chooseFolder();
    }
  }
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  function quote() {
    const selection = editor.current?.getInstance()?.ui.selection.getSnapshot();
    const text =
      selection?.status === 'ready' && !selection.empty ? selection.quotedText.trim() : '';
    if (!text) return setNotice('请先在文档里选中一段文字');
    if (!onQuote(filename, text)) return setNotice('引用后将超过 4000 字，请缩短选文或草稿。');
    setNotice('选文已放入聊天输入框');
  }
  if (reading && copy?.source !== reading.file) return <p role="status">正在打开讲义…</p>;
  if (failed)
    return (
      <p role="alert">无法打开这份 Word 文档。请检查文件是否损坏或加密，再用 .docx 格式重试。</p>
    );
  return (
    <section
      className="word-pane"
      aria-label="Word 文档"
      inert={!!lesson && busy && !choosing}
      onKeyDownCapture={readOnly ? undefined : keyDown}
    >
      {readOnly ? (
        <div className="word-actions">
          <span>讲义 · 只读</span>
          <button type="button" disabled={!loaded} onClick={quote}>
            引用
          </button>
          <button type="button" disabled={!loaded || busy} onClick={() => void save()}>
            导出
          </button>
        </div>
      ) : (
        <WordRibbon
          canvas={canvas}
          instance={active ? instance : null}
          notice={setNotice}
          changed={changed}
          lesson={
            onLesson && (
              <button
                type="button"
                disabled={!loaded || busy}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const selection = instance?.ui.selection.getSnapshot();
                  onLesson(
                    selection?.status === 'ready' && !selection.empty
                      ? selection.quotedText.trim()
                      : undefined,
                  );
                }}
              >
                AI 改写
              </button>
            )
          }
          actions={
            <>
              <button
                type="button"
                title="引用选中的文字到聊天"
                aria-label="引用到聊天"
                disabled={!loaded}
                onMouseDown={(e) => e.preventDefault()}
                onClick={quote}
              >
                <MessageSquareQuote />
                <span>引用</span>
              </button>
              <button
                type="button"
                title="保存到工作空间 (⌘/Ctrl S)"
                aria-label="保存到工作空间"
                disabled={!loaded || busy}
                aria-haspopup="dialog"
                onClick={chooseFolder}
              >
                {busy ? <LoaderCircle /> : <Save />}
                <span>保存</span>
              </button>
              <button
                type="button"
                title="导出 Word 副本"
                aria-label="导出 DOCX"
                className="word-primary"
                disabled={!loaded || busy}
                onClick={() => void save()}
              >
                <Download />
                <span>导出</span>
              </button>
            </>
          }
        />
      )}
      <div
        className="word-canvas"
        data-lesson-reading={!!reading || undefined}
        ref={canvas}
        onPasteCapture={(event) => {
          if (
            readOnly ||
            !active ||
            !instance ||
            (event.target as Element).closest('input,textarea:not([data-v2-ime-host]),dialog')
          )
            return;
          const images = clipboardFiles(event.clipboardData).filter((file) =>
            file.type.startsWith('image/'),
          );
          if (!images.length) return;
          event.preventDefault();
          event.stopPropagation();
          if (images.length > 1) return setNotice('请每次粘贴一张图片');
          const selection = instance.ui.selection.getSnapshot();
          const target = insertionPoint(selection.selectionTarget);
          if (!target || selection.status !== 'ready')
            return setNotice('请先在正文中点击要插入的位置');
          const revision = version.current;
          void picture(images[0])
            .then(async (item) => {
              if (editor.current?.getInstance() !== instance) return;
              if (revision !== version.current) return setNotice('正文已变化，请重新粘贴');
              await insertWordContent(instance, target, item);
            })
            .catch(() => setNotice('图片粘贴失败，请使用 10 MB 以内的 PNG 或 JPEG 图片'));
        }}
      >
        <SuperDocEditor
          ref={editor}
          document={reading && copy ? copy.file : file}
          hideToolbar
          contained
          documentMode={readOnly ? 'viewing' : 'editing'}
          layoutEngineOptions={layoutOptions}
          telemetry={{ enabled: false }}
          zoom={{ mode: 'fit-width', fitWidth: { max: 110, padding: 24 } }}
          renderLoading={() => (
            <div role="status" className="word-loading">
              正在打开文档…
            </div>
          )}
          onReady={({ superdoc }) => {
            ready.current = true;
            setInstance(superdoc);
          }}
          onEditorUpdate={readOnly ? undefined : changed}
          onContentError={() => {
            if (!ready.current) setFailed(true);
            else setNotice('部分内容无法显示，请核对原件。');
          }}
          onException={() => {
            if (!ready.current) setFailed(true);
            else setNotice('编辑器遇到问题，请核对文档。');
          }}
        />
      </div>
      <footer>
        <FileText size={16} className="cp-doc-icon" />
        <input
          aria-label="文档名称"
          value={label}
          disabled={readOnly || !loaded}
          maxLength={90}
          onChange={(e) => {
            setLabel(e.target.value);
            changed();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          onBlur={() => {
            setLabel(filename.slice(0, -5));
            onRename(id, filename);
          }}
        />
        <span role="status">
          {notice ||
            (readOnly
              ? '讲义 · 只读'
              : dirty
                ? '有未保存的修改'
                : syncLabel || (saved ? '已保存到本机' : '仅在本机编辑'))}
        </span>
      </footer>
      {!readOnly && active && choosing && (
        <WorkspaceSaveDialog
          scope={wordScope}
          id={id}
          course={courseName}
          initialName={label}
          initialFolder={initialFolder}
          busy={busy}
          error={saveError}
          onCancel={() => setChoosing(false)}
          onSave={save}
        />
      )}
    </section>
  );
}

export default function WordEditor(props: Props) {
  return props.id.startsWith('handout:') ? (
    <HandoutEditor {...props} />
  ) : (
    <DocumentEditor {...props} />
  );
}
function HandoutEditor(props: Props) {
  const { wordScope: scope, id, dirty, readOnly, active } = props;
  const [lesson, setLesson] = useState<Snapshot>();
  const [previous, remember] = useState<{ before: Snapshot; after: number }>();
  const [mode, setMode] = useState<'edit' | 'read'>('edit');
  const [preview, setPreview] = useState(false);
  const readAction = useRef<() => void>(null);
  const [dialog, show] = useState<{ quote?: string }>();
  const [notice, setNotice] = useState('');
  const [zoom, setZoom] = useState(0);
  const [page, setPage] = useState({ index: 1, count: 1, scale: 1 });
  const revision = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (dirty && !readOnly) return;
    let generation = 0;
    const subscription = liveQuery(() => listWorkspaceFiles(scope, !readOnly)).subscribe({
      next: (records) => {
        const row = records.find((row) => row.id === id);
        const ticket = ++generation;
        if (!row) {
          setLesson(undefined);
          setNotice('稿件已更改，请重新打开。');
          return;
        }
        void snapshot(scope, row).then(
          (next) => {
            if (generation !== ticket) return;
            if (revision.current !== row.savedAt) {
              revision.current = row.savedAt;
              show(undefined);
            }
            if (readOnly) next.book = publicBook(next.book);
            setLesson((old) =>
              old?.record.savedAt === row.savedAt &&
              old.record.draft === row.draft &&
              old.record.activities === row.activities
                ? old
                : next,
            );
          },
          () => {
            if (ticket === generation) setNotice('请刷新讲义后重试。');
          },
        );
      },
      error: () => setNotice('无法读取讲义。'),
    });
    return () => {
      generation++;
      subscription.unsubscribe();
    };
  }, [scope, id, dirty, readOnly]);
  const student = useMemo(() => lesson && { ...lesson, book: publicBook(lesson.book) }, [lesson]);
  if (!lesson || (readOnly && lesson.record.draft))
    return <p role="status">{notice || '正在打开讲义…'}</p>;
  const pending = lesson.book.items.filter((i) => i.review && i.activity.kind === 'scene').length;
  // Keep older unpublished drafts reviewable before publication.
  const RevisionDialog = pending ? LessonDialog : WordRevision;
  const published = !lesson.record.draft;
  const canEdit = !readOnly && !published;
  const editing = canEdit && mode === 'edit';
  const teacher = !readOnly && !preview;
  const current = teacher ? lesson : student!;
  const storage = readingKey(
    scope,
    id,
    lesson.record.savedAt,
    readOnly ? 'student' : preview ? 'preview' : 'teacher',
  );
  function open(quote?: string) {
    if (dirty) {
      setNotice('请先保存正文修改。');
      return;
    }
    show({ quote });
  }
  async function handle(work: () => Promise<void>) {
    setNotice('');
    try {
      await work();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : '请重新打开重试。');
    }
  }
  const exportFile = (kind: 'practice' | 'teacher') =>
    void handle(async () => {
      const blob = await exportLesson(current, kind);
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = blob.name.replace(
        /\.docx$/i,
        kind === 'teacher' ? ' · 含解答.docx' : ' · 练习.docx',
      );
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
  const printLabel = teacher ? '打印含解答版' : '打印 / PDF';
  const levels = [0.5, 0.65, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
  const ratio = zoom > 0 ? zoom : page.scale;
  const prevZoom = levels.filter((v) => v < ratio - 0.001).at(-1);
  const nextZoom = levels.find((v) => v > ratio + 0.001);
  return (
    <section className="word-pane wl-workspace" data-mode={editing ? 'edit' : 'read'}>
      <div className="wl-toolbar">
        <div className="wl-identity">
          {props.onBrowse && (
            <button aria-label="返回讲义" title="返回讲义" onClick={props.onBrowse}>
              <ChevronLeft />
            </button>
          )}
          <FileVisual kind="doc" name={props.name} />
          <span>{props.courseName}</span>
          <ChevronRight />
          <strong title={props.name}>{props.name.replace(/\.docx$/i, '')}</strong>
          {props.syncLabel && (
            <span title={props.syncLabel} aria-label={props.syncLabel}>
              {props.syncLabel === '已同步' ? <CloudCheck /> : <Cloud />}
            </span>
          )}
        </div>
        {canEdit ? (
          <div className="wl-modes" role="group" aria-label="讲义模式">
            <button
              aria-pressed={editing}
              onClick={() => {
                setNotice('');
                setMode('edit');
              }}
            >
              <Keyboard />
              编辑
            </button>
            <button
              title={dirty ? '保存草稿并阅读' : '阅读和手写批注'}
              aria-pressed={!editing}
              onClick={() => readAction.current?.()}
            >
              <BookOpen />
              阅读
            </button>
          </div>
        ) : (
          <span className="wl-reading-label">
            <BookOpen />
            阅读
          </span>
        )}
        <div className="wl-options">
          {editing && (
            <button className="wl-assistant" onClick={() => open()}>
              <Sparkles />
              讲义助手{pending ? ' · ' + pending + ' 项待审核' : ''}
            </button>
          )}
          {!editing && (
            <>
              {!readOnly && (
                <button
                  className="wl-preview-toggle"
                  aria-pressed={preview}
                  aria-label="学生视角"
                  title={preview ? '退出学生视角' : '学生视角'}
                  onClick={() => setPreview(!preview)}
                >
                  <Eye />
                  <span>学生视角</span>
                </button>
              )}
              <div className="wl-zoom">
                <button
                  aria-label="缩小"
                  title="缩小"
                  disabled={!prevZoom}
                  onClick={() => prevZoom && setZoom(prevZoom)}
                >
                  <Minus />
                </button>
                <label>
                  <span>{Math.round(ratio * 100)}%</span>
                  <select
                    aria-label="讲义缩放"
                    value={zoom}
                    onChange={(e) => setZoom(+e.target.value)}
                  >
                    <option value={0}>适合页宽</option>
                    <option value={-1}>整页</option>
                    {levels.map((v) => (
                      <option key={v} value={v}>
                        {Math.round(v * 100)}%
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  aria-label="放大"
                  title="放大"
                  disabled={!nextZoom}
                  onClick={() => nextZoom && setZoom(nextZoom)}
                >
                  <Plus />
                </button>
              </div>
              <button
                className="wl-print"
                title={printLabel}
                aria-label={printLabel}
                onClick={() =>
                  void handle(async () =>
                    printPaper(teacher ? await exportLesson(current, 'teacher') : current.file),
                  )
                }
              >
                <Printer />
              </button>
              <details
                className="wl-exports"
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.currentTarget.open = false;
                    e.currentTarget.querySelector('summary')?.focus();
                  }
                }}
              >
                <summary aria-label="导出">
                  <Download />
                  <span>导出</span>
                  <ChevronDown />
                </summary>
                <div
                  onClick={(e) => {
                    e.currentTarget.closest('details')!.open = false;
                  }}
                >
                  <button onClick={() => exportFile('practice')}>导出练习版</button>
                  {teacher && <button onClick={() => exportFile('teacher')}>含解答版</button>}
                  <button
                    onClick={() => {
                      const link = document.createElement('a');
                      const url = URL.createObjectURL(current.file);
                      link.href = url;
                      link.download = current.file.name;
                      link.click();
                      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
                    }}
                  >
                    下载讲义原文
                  </button>
                </div>
              </details>
            </>
          )}
        </div>
      </div>
      {(editing || (published && teacher)) && (
        <div className="wl-bar">
          {canEdit && previous?.after === lesson.record.savedAt && !dirty && (
            <button
              onClick={() =>
                void handle(async () => {
                  await storeLesson(scope, lesson.record, previous.before);
                  remember(undefined);
                  setMode('edit');
                })
              }
            >
              撤销讲义修改
            </button>
          )}
          {published && !readOnly && (
            <button
              onClick={() =>
                void handle(async () => {
                  const file = new File(
                    [lesson.file],
                    lesson.file.name.replace(/\.docx$/i, ' · 修订.docx'),
                    { type: lesson.file.type },
                  );
                  if (
                    !(await importWorkspaceFile(scope, file, '讲义', 'doc', [], {
                      canManage: true,
                      templated: lesson.record.templated,
                      activities: serializeBook(lesson.book),
                      revision: true,
                    }))
                  )
                    throw Error('已有相同修订稿。');
                  setNotice('已创建待发布修订稿，请在待发布区打开。');
                })
              }
            >
              新建修订稿
            </button>
          )}
        </div>
      )}
      {notice && (
        <div className="wl-bar" role="status">
          {notice}
          <button onClick={() => setNotice('')}>关闭</button>
        </div>
      )}
      {editing ? (
        <DocumentEditor
          {...props}
          key={lesson.record.savedAt}
          file={lesson.file}
          lesson={lesson}
          readAction={readAction}
          onLesson={open}
          onCommit={(next) => {
            if (next !== lesson) remember(undefined);
            if (!next) return;
            setLesson(next);
            setNotice('');
            setMode('read');
          }}
        />
      ) : (
        <LessonReader
          key={storage}
          lesson={current}
          course={props.courseName}
          courseTitle={props.courseTitle}
          onPage={setPage}
          setZoom={setZoom}
          page={page}
          zoom={zoom}
          storage={storage}
          fallback={<DocumentEditor {...props} file={current.file} lesson={current} readOnly />}
          quote={(text) => {
            if (!props.onQuote(props.name, text)) setNotice('引用超过 4000 字，请缩短草稿。');
            else setNotice('已放入聊天输入框，可编辑后再发送。');
          }}
        />
      )}
      {dialog && editing && active && (
        <RevisionDialog
          key={'revision-' + lesson.record.savedAt}
          scope={scope}
          source={lesson}
          {...dialog}
          close={() => show(undefined)}
          onSaved={(next) => {
            remember({ before: lesson, after: next.record.savedAt });
            setLesson(next);
            show(undefined);
            setNotice('已保存到待发布稿。');
          }}
        />
      )}
    </section>
  );
}
