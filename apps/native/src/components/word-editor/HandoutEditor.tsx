import { WordPending } from '../WordOpening';
import { Eye, FilePenLine, Files } from 'lucide-react';
import { liveQuery } from 'dexie';
import { useContext, useMemo, useEffect, useRef, useState } from 'react';
import { readingKey, type Pen } from '../../data/paper-ink';
import { WorkspaceDocumentHost } from '../WorkspaceHeaderSlot';
import { speedUpCourse } from '../../data/handout-exam';
import LessonReader from '../LessonReader';
import { WordRevision } from '../WordRevision';
import LessonDialog, { snapshot, storeLesson, type Snapshot } from '../LessonDialog';
import { serializeBook } from '../../data/teaching-paper';
import { publicBook } from '../../data/teaching';
import { listWorkspaceFiles, importWorkspaceFile } from '../../data/workspace-files';
import { gradeChoice } from '../../../../../lib/word-choice';
import { isFill, gradeFill } from '../../../../../lib/word-question';

import type { WordEditorProps } from './types';
import { DocumentEditor } from './DocumentEditor';

export function HandoutEditor(props: WordEditorProps) {
  const { wordScope: scope, id, dirty, readOnly, active } = props;
  const workspaceHost = useContext(WorkspaceDocumentHost)(id);
  const [lesson, setLesson] = useState<Snapshot>();
  // Keep the same SuperDoc input for our own saves so that selection, undo and
  // scroll survive Cmd+S. External revisions must still replace the document.
  const [localSave, setLocalSave] = useState<{ source: Snapshot; saved: Snapshot }>();
  const [previous, remember] = useState<{ before: Snapshot; after: number }>();
  const speedUp = !!speedUpCourse([props.courseName, props.courseTitle].join(' '));
  // A new tab has no source file. Reopened interactive handouts can start
  // in the reader as soon as their question metadata is available.
  const [mode, setMode] = useState<'edit' | 'read'>();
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
  const openReader = props.file && (speedUp || lesson.book.fills?.some((q) => q.kind === 'memory'));
  const editing = canEdit && (mode ? mode === 'edit' : !openReader);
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
  return (
    <section className="word-pane wl-workspace" data-mode={editing ? 'edit' : 'read'}>
      {editing && (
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
          header={{
            workspaceHost,
            active,
            syncLabel: props.syncLabel,
            actions: (
              <>
                {!readOnly && (
                  <button
                    aria-pressed={preview}
                    aria-label="学生视角"
                    title={preview ? '退出学生视角' : '学生视角'}
                    onClick={() => {
                      pen(undefined);
                      setPreview(!preview);
                    }}
                  >
                    <Eye />
                    <span>学生视角</span>
                  </button>
                )}
                {canEdit && (
                  <button
                    aria-label="编辑"
                    title="编辑讲义"
                    onClick={() => {
                      setNotice('');
                      pen(undefined);
                      setMode('edit');
                    }}
                  >
                    <FilePenLine />
                    <span>编辑</span>
                  </button>
                )}
                {published && teacher && (
                  <button
                    aria-label="新建修订稿"
                    title="新建修订稿"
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
                    <Files />
                    <span>新建修订稿</span>
                  </button>
                )}
              </>
            ),
          }}
          control={{ mode: tool, pen, syncInk: !!props.syncLabel && props.visible !== false }}
          answers={{
            storage,
            grade: async (q, selected, drawing) => {
              if (readOnly) {
                const { submitChoice } = await import('../../data/workspace-cloud');
                return submitChoice(
                  scope,
                  id,
                  lesson.record.savedAt,
                  q.stem,
                  selected,
                  isFill(q),
                  drawing,
                );
              }
              if (isFill(q)) {
                const original = lesson.book.fills?.find((row) => row.stem === q.stem);
                const grade = original && gradeFill(original, selected, drawing);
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
