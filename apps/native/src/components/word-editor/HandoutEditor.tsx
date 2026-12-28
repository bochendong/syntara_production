import { WordPending } from '../WordOpening';
import { embedWordFonts } from '../../data/word-font-export';
import { FileVisual } from '../FileVisual';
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
  Download,
} from 'lucide-react';
import { liveQuery } from 'dexie';
import { useMemo, useEffect, useRef, useState } from 'react';
import { readingKey, type Pen } from '../../data/paper-ink';
import { handoutTitle, speedUpCourse } from '../../data/handout-exam';
import LessonReader, { printPaper } from '../LessonReader';
import { WordRevision } from '../WordRevision';
import LessonDialog, { snapshot, storeLesson, type Snapshot } from '../LessonDialog';
import { exportLesson, serializeBook } from '../../data/teaching-paper';
import { publicBook } from '../../data/teaching';
import { listWorkspaceFiles, importWorkspaceFile } from '../../data/workspace-files';
import { gradeChoice } from '../../../../../lib/word-choice';
import { isFill, gradeFill } from '../../../../../lib/word-question';

import type { WordEditorProps } from './types';
import { DocumentEditor } from './DocumentEditor';

export function HandoutEditor(props: WordEditorProps) {
  const { wordScope: scope, id, dirty, readOnly, active } = props;
  const [lesson, setLesson] = useState<Snapshot>();
  // Keep the same SuperDoc input for our own saves so that selection, undo and
  // scroll survive Cmd+S. External revisions must still replace the document.
  const [localSave, setLocalSave] = useState<{ source: Snapshot; saved: Snapshot }>();
  const [previous, remember] = useState<{ before: Snapshot; after: number }>();
  const speedUp = !!speedUpCourse([props.courseName, props.courseTitle].join(' '));
  // finishHandout keeps the new tab without a source File. Only reopening
  // from the library supplies one and should default to reading a Speed Up draft.
  const [mode, setMode] = useState<'edit' | 'read'>(() =>
    speedUp && props.file ? 'read' : 'edit',
  );
  const [tool, pen] = useState<Pen>();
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
    let requested: Snapshot['record'] | undefined;
    const subscription = liveQuery(() => listWorkspaceFiles(scope, !readOnly)).subscribe({
      next: (records) => {
        const row = records.find((row) => row.id === id);
        // Unrelated saves notify every open handout in this course. Avoid
        // reading the same version from storage again for each notification.
        if (
          row &&
          requested?.savedAt === row.savedAt &&
          requested.draft === row.draft &&
          requested.activities === row.activities
        )
          return;
        requested = row;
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
            if (ticket === generation) {
              requested = undefined;
              setNotice('请刷新讲义后重试。');
            }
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
    return notice ? <p role="alert">{notice}</p> : <WordPending />;
  const pending = lesson.book.items.filter((i) => i.review && i.activity.kind === 'scene').length;
  // Keep older unpublished drafts reviewable before publication.
  const RevisionDialog = pending ? LessonDialog : WordRevision;
  const published = !lesson.record.draft;
  const canEdit = !readOnly && !published;
  const editing = canEdit && mode === 'edit';
  const input = localSave?.saved === lesson ? localSave.source : lesson;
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
      const url = URL.createObjectURL(await embedWordFonts(blob));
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
      {!editing && (
        <div className="wl-toolbar" data-speed-up={speedUp || undefined}>
          <div className="wl-identity">
            {props.onBrowse && (
              <button aria-label="返回讲义" title="返回讲义" onClick={props.onBrowse}>
                <ChevronLeft />
              </button>
            )}
            {speedUp ? (
              <>
                <BookOpen size={19} />
                <span>{props.courseName}</span>
                <strong title={props.name}>{handoutTitle(props.name, props.courseName)}</strong>
              </>
            ) : (
              <>
                <FileVisual kind="doc" name={props.name} />
                <span>{props.courseName}</span>
                <ChevronRight />
                <strong title={props.name}>{props.name.replace(/\.docx$/i, '')}</strong>
              </>
            )}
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
                  pen(undefined);
                  setMode('edit');
                }}
              >
                <Keyboard />
                编辑
              </button>
              <button aria-pressed="true" disabled>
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
          </div>
        </div>
      )}
      {(editing || (published && teacher)) && (
        <div className="wl-bar">
          {canEdit && previous?.after === lesson.record.savedAt && !dirty && (
            <button
              onClick={() =>
                void handle(async () => {
                  await storeLesson(scope, lesson.record, previous.before);
                  remember(undefined);
                  pen(undefined);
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
                  setNotice('已创建修订稿，请在「草稿」中打开。');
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
          key={input.record.savedAt}
          file={input.file}
          lesson={lesson}
          readAction={readAction}
          pendingReviews={pending}
          readLesson={() => {
            pen(undefined);
            readAction.current?.();
          }}
          drawLesson={() => {
            pen('pen');
            readAction.current?.();
          }}
          onLesson={open}
          onCommit={(next, keepEditing) => {
            if (next !== lesson) remember(undefined);
            if (!next) return;
            setLocalSave(keepEditing ? { source: input, saved: next } : undefined);
            setLesson(next);
            setNotice('');
            if (!keepEditing) setMode('read');
          }}
        />
      ) : (
        <LessonReader
          key={storage}
          control={{ mode: tool, pen, syncInk: !!props.syncLabel && props.visible !== false }}
          answers={{
            storage,
            grade: async (q, selected) => {
              if (readOnly) {
                const { submitChoice } = await import('../../data/workspace-cloud');
                return submitChoice(scope, id, lesson.record.savedAt, q.stem, selected, isFill(q));
              }
              if (isFill(q)) {
                const original = lesson.book.fills?.find((row) => row.stem === q.stem);
                const grade = original && gradeFill(original, selected);
                if (!grade) throw Error('请检查各空的标准答案和填写内容。');
                return grade;
              }
              const original = lesson.book.choices?.find((row) => row.stem === q.stem);
              const grade = original && gradeChoice(original, selected);
              if (!grade) throw Error('请先在题目工具栏设置正确答案。');
              return grade;
            },
          }}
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
            setNotice('已保存到草稿。');
          }}
        />
      )}
    </section>
  );
}
