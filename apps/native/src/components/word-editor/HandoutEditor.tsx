import { WordPending } from '../WordOpening';
import { WordModeButton } from '../WordRibbonActions';
import { liveQuery } from 'dexie';
import { useContext, useMemo, useEffect, useRef, useState } from 'react';
import { readingKey, type Pen } from '../../data/paper-ink';
import { WorkspaceDocumentHost } from '../WorkspaceHeaderSlot';

import LessonReader from '../LessonReader';
import LessonDialog, { snapshot, storeLesson, type Snapshot } from '../LessonDialog';
import { serializeBook } from '../../data/teaching-paper';
import { publicBook } from '../../data/teaching';
import {
  listWorkspaceFiles,
  importWorkspaceFile,
  loadWorkspaceFile,
} from '../../data/workspace-files';
import { gradeChoice } from '../../../../../lib/word-choice';
import { isFill, gradeFill } from '../../../../../lib/word-question';

import type { WordEditorProps } from './types';
import { DocumentEditor } from './DocumentEditor';

export function HandoutEditor(props: WordEditorProps & { startPreview?: boolean }) {
  const { wordScope: scope, id, dirty, readOnly, active } = props;
  const workspaceHost = useContext(WorkspaceDocumentHost)(id);
  const [lesson, setLesson] = useState<Snapshot>();
  // Keep the same SuperDoc input for our own saves so that selection, undo and
  // scroll survive Cmd+S. External revisions must still replace the document.
  const [localSave, setLocalSave] = useState<{ source: Snapshot; saved: Snapshot }>();
  const [previous, remember] = useState<{ before: Snapshot; after: number }>();
  const [mode, setMode] = useState<'edit' | 'read'>(props.startPreview ? 'read' : 'edit');
  const [tool, pen] = useState<Pen>();
  const [opening, setOpening] = useState(false);
  const readAction = useRef<() => void>(null);
  const [dialog, show] = useState(false);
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
              show(false);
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
  const preview = useMemo(() => lesson && { ...lesson, book: publicBook(lesson.book) }, [lesson]);
  if (!lesson || (readOnly && lesson.record.draft))
    return notice ? <p role="alert">{notice}</p> : <WordPending />;
  // Older drafts with generated scenes must still be checked before publication.
  const pending = lesson.book.items.filter((i) => i.review && i.activity.kind === 'scene').length;
  const canEdit = !!props.canManageHandouts && !readOnly;
  const editing = canEdit && lesson.record.draft && mode !== 'read';
  const input = localSave?.saved === lesson ? localSave.source : lesson;
  const current = preview!;
  const storage = readingKey(scope, id, lesson.record.savedAt, readOnly ? 'student' : 'teacher');
  async function edit(source: Snapshot) {
    if (!canEdit || opening) return;
    pen(undefined);
    if (source.record.draft) {
      setMode('edit');
      return;
    }
    if (!props.onOpenRevision) throw Error('当前工作空间无法打开修订稿。');
    setOpening(true);
    try {
      // A published snapshot stays immutable. Resume the same revision on subsequent edits.
      const draftId = id + ':revision:' + source.record.savedAt;
      const draft = (await listWorkspaceFiles(scope, true)).find((row) => row.id === draftId);
      if (draft && !draft.draft) throw Error('修订稿已发布，请打开最新版本。');
      const file = draft
        ? await loadWorkspaceFile(scope, draftId, draft.savedAt)
        : new File([source.file], source.file.name.replace(/\.docx$/i, ' · 修订.docx'), {
            type: source.file.type,
          });
      if (!draft)
        await importWorkspaceFile(scope, file, '讲义', 'doc', [], {
          canManage: true,
          templated: source.record.templated,
          activities: serializeBook(source.book),
          revision: true,
          destination: '草稿',
          newDocumentId: draftId,
        });
      props.onOpenRevision(draftId, file);
    } finally {
      setOpening(false);
    }
  }
  function open() {
    if (dirty) {
      setNotice('请先保存正文修改。');
      return;
    }
    show(true);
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
    <section
      className="word-pane wl-workspace"
      data-writing={editing ? undefined : tool}
      data-mode={editing ? 'edit' : 'read'}
    >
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
          pendingReview={pending ? { count: pending, open } : undefined}
          readLesson={() => {
            pen(undefined);
            readAction.current?.();
          }}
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
            location: {
              course: props.courseName,
              name: lesson.record.name,
              draft: lesson.record.draft,
            },
            modeSwitch: canEdit && (
              <WordModeButton
                mode="编辑"
                label="编辑讲义"
                disabled={opening}
                onClick={() => void handle(() => edit(lesson))}
              />
            ),
          }}
          control={{ mode: tool, pen, syncInk: !!props.syncLabel && props.visible !== false }}
          answers={{
            storage,
            gradeInk:
              !lesson.record.draft && import.meta.env.VITE_SYNTARA_STAGING_PREVIEW !== true
                ? async (request) =>
                    (await import('../../data/platform-api-client')).gradeNativeAnswer(request)
                : undefined,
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
        />
      )}
      {dialog && editing && active && (
        <LessonDialog
          key={'revision-' + lesson.record.savedAt}
          scope={scope}
          source={lesson}
          close={() => show(false)}
          onSaved={(next) => {
            remember({ before: lesson, after: next.record.savedAt });
            setLesson(next);
            show(false);
            setNotice('已保存到草稿。');
          }}
        />
      )}
    </section>
  );
}
