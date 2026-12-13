import { Fragment, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import {
  Download,
  ArrowUpRight,
  ChevronRight,
  Ellipsis,
  FilePlus2,
  NotebookPen,
  FolderOpen,
  FolderUp,
  LayoutGrid,
  Upload,
  List,
  Plus,
  Trash2,
} from 'lucide-react';
import folderIcon from '../assets/course-files/folder.png?url';
import noteIcon from '../assets/course-files/book.svg?url';
import inkIcon from '../assets/course-files/handwriting.svg?url';
import { FileVisual, attachmentName, type ChatAttachment } from './FileVisual';
import questionIcon from '../assets/course-files/clipboard.svg?url';
import { prepareChatImage } from '../data/chat-images';
import classroomIcon from '../assets/course-files/calendar.svg?url';
import { CHAT_ATTACH_ACCEPT, chatFileKind, MAX_CHAT_FILE_BYTES } from '../data/chat-files';
import {
  readPractice,
  type PracticeCopy,
  readChatFile,
  watchChatFiles,
  type TemporaryFile,
} from '../data/chat-temporary-files';
import { officeArchive } from '../data/office';
import {
  importWorkspaceFile,
  watchDirectory,
  loadWorkspaceFile,
  type WorkspaceRecord,
} from '../data/workspace-files';
import type { NativeClassroomState, NativeClassroomSession } from '../data/platform-api-client';
import type { LocalCourseWorkspace } from '../domain/models';
import type { ProblemChatCard } from '../lib/problem-chat';
import { visibleBankProblems } from '../data/problem-bank-filters';
import { isPrivateProblem, useCourseLayers } from '../lib/course-layers';
import { classSessionLabel } from '../lib/class-session-label';
import {
  type WorkspaceFolder,
  type LocalFolder,
  folderTrail,
  isNoteFolder,
  uploadDestination,
  noteDirectoryPath,
  splitCourseNotebooks,
  isLocalFolder,
  courseChats,
  courseQuestions,
  bankFolders,
  courseRootFolders,
  studentFolder,
  sessionProgress,
  studentSessions,
} from '../lib/course-files';
import { useListWindow, type LoadMoreState } from './GlassLoadMore';
import { useCourseFileActions } from './useCourseFileActions';
import { CourseFileHeader, CourseFilePath, FileItem, useFileActivation } from './CourseFileHeader';
import type { Preview } from './CoursePreview';

export type StudentRecords = { state: NativeClassroomState; openSession: (id: string) => void };
export type CourseFilesProps = {
  preview: Preview;
  workspace: LocalCourseWorkspace;
  chat: {
    activeId: string | null;

    remove: (chat: LocalCourseWorkspace['conversations'][number]) => void;
    open: (id: string) => void;
    totalCount: number;
    hasMore: boolean;
    state: LoadMoreState;
    onLoadMore: () => void | Promise<void>;
  };
  wordScope: string;
  layered: boolean;
  questions: ProblemChatCard[];
  attachments: { digest: string; item: ChatAttachment }[];
  onOpenPractice: (item: PracticeCopy) => void;
  onOpenChatLecture: (id: string) => void;
  studentRecords?: StudentRecords;
  teacherOwner: boolean;
  canManageHandouts?: boolean;
  fileLabels?: ReadonlyMap<string, string>;
  chatLabels?: ReadonlyMap<string, string>;
  onDeleteMemory: (id: string) => Promise<void>;
  onOpenPage: (page: 'classroom') => void;
};

const chatTime = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const folderUnits = { 题库: '题', 记忆: '条', 课堂: '节' } as const;

export async function openSavedFile(preview: Preview, wordScope: string, item: WorkspaceRecord) {
  const existing = preview.tabs.find((tab) => tab.id === item.id);
  if (existing) return preview.show(existing);
  const file = await loadWorkspaceFile(wordScope, item.id);
  if (item.kind === 'image') {
    const image = await prepareChatImage(file);
    preview.openAttachment({ ...image, id: item.id });
    return;
  }
  preview.show({ kind: item.kind, id: item.id, name: item.name, file });
}

export function CourseFiles({
  preview,
  workspace,
  chat,
  wordScope,
  questions,
  attachments,
  onOpenChatLecture,
  onOpenPractice,
  studentRecords,
  teacherOwner,
  canManageHandouts,
  fileLabels,
  chatLabels,
  onDeleteMemory,
  onOpenPage,
}: CourseFilesProps) {
  const { course, notebooks, problems, memories } = workspace;
  const { folder, query, setQuery, navigate, fileView, setFileView } = preview;
  const courseName = course.courseCode || course.name;
  const input = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState<WorkspaceRecord[]>([]);
  const [local, setLocal] = useState<LocalFolder[]>([]);
  const actions = useCourseFileActions(preview, wordScope, local, saved);
  const { error, setError } = actions;
  useEffect(() => {
    const subscription = watchDirectory(wordScope).subscribe({
      next: ({ documents, folders }) => {
        setSaved(documents);
        setLocal(folders);
      },
      error: () => setError('无法读取课程文件，仍可打开文件并导出。'),
    });
    return () => subscription.unsubscribe();
  }, [wordScope, setError]);
  const [temporary, setTemporary] = useState<TemporaryFile[]>([]);
  useEffect(() => {
    const subscription = watchChatFiles(wordScope).subscribe({
      next: setTemporary,
      error: () => setError('无法读取本机临时文件。'),
    });
    return () => subscription.unsubscribe();
  }, [wordScope, setError]);
  async function openTemporary(row: TemporaryFile) {
    if (row.kind === 'lecture') return onOpenChatLecture(row.deckId);
    try {
      if (row.kind === 'practice') return onOpenPractice(await readPractice(wordScope, row));
      const file = await readChatFile(wordScope, row);
      if (row.kind === 'image')
        preview.openAttachment({ ...(await prepareChatImage(file)), id: row.id });
      else
        preview.show({
          kind: row.kind,
          id: row.kind === 'doc' ? crypto.randomUUID() : row.id,
          file,
          name: row.name,
        });
    } catch {
      setError('无法打开这份临时文件。');
    }
  }
  async function downloadOriginal(row: TemporaryFile) {
    const file = await readChatFile(wordScope, row);
    const link = document.createElement('a');
    link.download = file.name;
    link.href = URL.createObjectURL(file);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  const trail = folderTrail(folder, local);
  const title = trail.at(-1)?.name ?? courseName;
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const destination = folder === '讲义' && !canManageHandouts ? null : uploadDestination(folder);
  const [progress, setProgress] = useState('');
  const noteFolder = isNoteFolder(folder);
  const uploadDirectory = {
    label: '上传文件夹…',
    icon: FolderUp,
    run: () => folderInput.current?.click(),
  };
  const creation = noteFolder ? [...actions.create(folder), uploadDirectory] : [];
  async function upload(files: File[], directory = false) {
    if (!destination || !files.length || progress || (directory && !isNoteFolder(destination)))
      return;
    setError('');
    const errors: string[] = [];
    let skipped = 0;
    for (const [i, file] of files.entries()) {
      setProgress('正在导入 ' + (i + 1) + ' / ' + files.length);
      try {
        const path = directory ? noteDirectoryPath(file.webkitRelativePath) : [];
        const kind = /^image\/(png|jpeg|gif|webp|avif|bmp)$/i.test(file.type)
          ? 'image'
          : chatFileKind(file);
        if (!kind) throw new Error('不支持此格式');
        if (!file.size || file.size > MAX_CHAT_FILE_BYTES)
          throw new Error('请选择非空且不超过 10 MB 的文件');
        if (kind === 'doc' || kind === 'slides') await officeArchive(file);
        if (
          !(await importWorkspaceFile(wordScope, file, destination, kind, path, canManageHandouts))
        )
          skipped++;
      } catch (cause) {
        errors.push(
          (file.webkitRelativePath || file.name) +
            '：' +
            (cause instanceof Error ? cause.message : '保存失败'),
        );
      }
    }
    setProgress('');
    const messages = errors.slice(0, 3);
    if (errors.length > 3) messages.push('另有 ' + (errors.length - 3) + ' 个文件未导入');
    if (skipped) messages.push(skipped + ' 个文件内容已存在，已跳过。');
    setError(messages.join('；'));
  }
  const blankMenu = (event: MouseEvent<HTMLElement>) => {
    actions.open(event, [
      ...creation,
      ...(destination
        ? [{ label: '上传文件…', icon: Upload, run: () => fileInput.current?.click() }]
        : []),
      ...(noteFolder
        ? [
            {
              label: '打开本地文件…',
              icon: FolderOpen,
              divider: true,
              run: () => input.current?.click(),
            },
          ]
        : []),
      {
        label: fileView === 'grid' ? '列表视图' : '图标视图',
        icon: fileView === 'grid' ? List : LayoutGrid,
        run: () => setFileView(fileView === 'grid' ? 'list' : 'grid'),
      },
    ]);
  };
  async function openSaved(item: WorkspaceRecord) {
    try {
      await openSavedFile(preview, wordScope, item);
    } catch {
      setError('无法打开这份课程文件。');
    }
  }
  const layers = useCourseLayers(course.id);
  const bank = useMemo(
    () =>
      courseQuestions(
        visibleBankProblems(problems, (p) => isPrivateProblem(layers, p.id)),
        questions,
      ),
    [problems, layers, questions],
  );
  const sessions = useMemo(
    () => studentSessions(course.id, studentRecords?.state),
    [course.id, studentRecords?.state],
  );
  const originals = new Set(temporary.map((row) => row.id));
  const files = attachments
    .filter((entry) => !originals.has('upload:' + entry.digest))
    .map((entry) => entry.item);
  // Chat-created Word notes stay in their chosen location. Reference the same document here.
  const chatNotes = saved.filter((row) => row.id.startsWith('agent-'));
  const library = useMemo(
    () =>
      splitCourseNotebooks(
        course.id,
        [...notebooks].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true })),
        layers.privateNotebookIds,
      ),
    [course.id, notebooks, layers.privateNotebookIds],
  );
  const counts = {
    讲义: library.handouts.length,
    笔记: library.notes.length,
    题库: bank.length,
    记忆: memories.length,
    课堂: sessions.length,
  };
  function folderDetail(name: WorkspaceFolder) {
    const nested = local.filter((row) => row.parent === name).length;
    if (isLocalFolder(name))
      return nested + saved.filter((row) => row.folder === name).length + ' 项';
    if (studentFolder(name)) return '按学期 · 只读';
    if (name === '临时文件') return temporary.length + files.length + chatNotes.length + ' 项';
    if (name === '题目') return bank.length + ' 题';
    if (name === '错题本') return '复习错题';
    if (name === '聊天')
      return Math.max(workspace.conversations.length, chat.totalCount) + ' 个会话';
    const docs = saved.filter((item) => item.folder === name).length;
    if (name === '讲义' || name === '笔记') return counts[name] + docs + nested + ' 项';
    const native =
      name === '课堂' && !studentRecords ? 'AI 讲解' : counts[name] + ' ' + folderUnits[name];
    return [native, nested && nested + ' 个文件夹', docs && docs + ' 份文档']
      .filter(Boolean)
      .join(' · ');
  }
  const needle = query.trim().toLowerCase();
  const root = !folder && !needle;
  const matches = (text: string) => text.toLowerCase().includes(needle);
  const show = (key: WorkspaceFolder) => !root && (!folder || folder === key);
  const includeChats = show('聊天');
  const chats = useMemo(
    () => (includeChats ? courseChats(course.id, workspace.conversations, query) : []),
    [includeChats, course.id, workspace.conversations, query],
  );
  const moreChats = folder === '聊天' && !needle && chat.hasMore;
  const docs = root
    ? []
    : saved.filter((item) => (!folder || item.folder === folder) && matches(item.name));
  const notes = show('笔记') ? library.notes.filter((item) => matches(item.name)) : [];
  const handouts = show('讲义') ? library.handouts.filter((item) => matches(item.name)) : [];
  const archived = show('临时文件') ? temporary.filter((row) => matches(row.name)) : [];
  const generated = folder === '临时文件' ? chatNotes.filter((row) => matches(row.name)) : [];
  const uploads = show('临时文件') ? files.filter((item) => matches(attachmentName(item))) : [];
  const exercises = !folder && needle ? bank.filter((item) => matches(item.title)) : [];
  const directories = root
    ? courseRootFolders(teacherOwner)
    : folder === '题库'
      ? bankFolders.filter(matches)
      : [];
  const recall = show('记忆')
    ? memories.filter((item) => matches(item.title + ' ' + item.text))
    : [];
  const records = show('课堂')
    ? sessions.filter((item) =>
        matches(
          [
            classSessionLabel(item),
            item.className,
            item.teacherName,
            ...item.items.map((row) => row.title),
          ].join(' '),
        ),
      )
    : [];
  const children = local.filter(
    (row) => (row.parent === folder || (!!needle && !folder)) && matches(row.name),
  );
  const groups = [
    children,
    docs,
    handouts,
    notes,
    uploads,
    archived,
    generated,
    exercises,
    recall,
    records,
    chats,
  ];
  const {
    count: limit,
    hasHidden,
    showMore,
  } = useListWindow(
    Math.max(...groups.map((list) => list.length)),
    JSON.stringify([folder, query]),
    40,
  );
  const total = groups.reduce((sum, items) => sum + items.length, directories.length);
  return (
    <div className="cp-library" data-view={fileView}>
      <CourseFileHeader
        navigation={preview}
        title={title}
        search={{ label: '搜索资料', value: query, onChange: setQuery }}
        badge={
          folder === '讲义' && (
            <span className="cf-readonly">
              {canManageHandouts ? '上传后全班可见' : '课程原件只读'}
            </span>
          )
        }
      >
        {destination && (
          <div className="cf-pill">
            <input
              ref={fileInput}
              type="file"
              hidden
              multiple
              accept={CHAT_ATTACH_ACCEPT}
              disabled={!!progress}
              onChange={(e) => {
                const files = Array.from(e.currentTarget.files ?? []);
                e.currentTarget.value = '';
                void upload(files);
              }}
            />
            <button
              type="button"
              disabled={!!progress}
              aria-label={'上传文件到' + title}
              title="上传文件（Word、PPT、PDF、图片或文本）"
              onClick={() => fileInput.current?.click()}
            >
              <Upload />
            </button>
            {noteFolder && (
              <>
                <input
                  ref={(node) => {
                    folderInput.current = node;
                    node?.setAttribute('webkitdirectory', '');
                  }}
                  hidden
                  multiple
                  type="file"
                  disabled={!!progress}
                  onChange={(event) => {
                    const files = Array.from(event.currentTarget.files ?? []);
                    event.currentTarget.value = '';
                    void upload(files, true);
                  }}
                />
                <button
                  type="button"
                  disabled={!!progress}
                  aria-label="上传文件夹"
                  title="上传文件夹，保留子目录"
                  onClick={uploadDirectory.run}
                >
                  <FolderUp />
                </button>
              </>
            )}
          </div>
        )}
        {creation.length > 0 && (
          <div className="cf-pill">
            <button
              type="button"
              title="新建"
              aria-label="新建"
              aria-haspopup="menu"
              onClick={(event) => actions.open(event, creation)}
            >
              <Plus />
            </button>
          </div>
        )}
        {noteFolder && (
          <input
            hidden
            type="file"
            ref={input}
            accept=".docx,.pptx,.pdf,.md,.markdown,.txt,.csv,.json,text/*"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              const kind = chatFileKind(file);
              if (kind !== 'pdf' && kind !== 'text' && kind !== 'doc' && kind !== 'slides')
                return setError('请选择 Word (.docx)、PPT (.pptx)、PDF、Markdown 或文本文件。');
              if (!file.size || file.size > MAX_CHAT_FILE_BYTES)
                return setError('请选择非空且不超过 10 MB 的文件。');
              preview.show({
                kind,
                id: crypto.randomUUID(),
                name: file.name,
                file,
                ...(kind === 'doc' && isNoteFolder(folder) ? { initialFolder: folder } : {}),
              });
            }}
          />
        )}
      </CourseFileHeader>
      <div className="cf-scroll" key={folder} onContextMenu={blankMenu} tabIndex={-1}>
        {progress && <p role="status">{progress}</p>}
        {error && <p role="alert">{error}</p>}
        {(directories.length > 0 || children.length > 0) && (
          <div className="cf-items cf-folders">
            {directories.map((name) => (
              <FileItem
                key={name}
                {...actions.item(name, () => navigate(name))}
                icon={folderIcon}
                detail={folderDetail(name)}
              />
            ))}
            {children.slice(0, limit).map((entry) => (
              <FileItem
                key={entry.id}
                icon={folderIcon}
                detail={folderDetail(entry.id)}
                {...actions.item(
                  entry.name,
                  () => navigate(entry.id),
                  noteFolder ? actions.folderActions(entry) : [],
                )}
              />
            ))}
          </div>
        )}
        {root && preview.tabs.length > 0 && (
          <>
            <h3>已打开</h3>
            <div className="cf-items">
              {preview.tabs.map((tab) => (
                <FileItem
                  key={tab.id}
                  {...actions.item(tab.name, () => preview.show(tab), actions.tabActions(tab))}
                  icon={
                    tab.kind === 'problem' ? (
                      questionIcon
                    ) : tab.kind === 'note' ? (
                      tab.markdown ? (
                        <FileVisual kind="markdown" name={tab.name} />
                      ) : (
                        noteIcon
                      )
                    ) : tab.kind === 'ink' ? (
                      inkIcon
                    ) : (
                      <FileVisual
                        kind={tab.kind}
                        name={tab.name}
                        thumbnail={tab.kind === 'image' ? tab.thumbnail : undefined}
                      />
                    )
                  }
                  dirty={preview.dirty.has(tab.id)}
                />
              ))}
            </div>
          </>
        )}
        {(
          [
            ['课程讲义', handouts],
            ['我的笔记', notes],
          ] as const
        ).map(
          ([heading, items]) =>
            items.length > 0 && (
              <Fragment key={heading}>
                <h3>{heading}</h3>
                <div className="cf-items">
                  {items.slice(0, limit).map((note) => (
                    <FileItem
                      key={note.id}
                      {...actions.item(note.name, () => preview.openNote(note))}
                      icon={
                        note.kind === 'markdown' ? (
                          <FileVisual kind="markdown" name={note.name} />
                        ) : (
                          noteIcon
                        )
                      }
                    />
                  ))}
                </div>
              </Fragment>
            ),
        )}
        {docs.length > 0 && (
          <>
            <h3>课程文件</h3>
            <div className="cf-items">
              {docs.slice(0, limit).map((item) => {
                const props = actions.item(
                  item.name,
                  () => void openSaved(item),
                  item.folder === '讲义' && !canManageHandouts ? [] : actions.documentActions(item),
                );
                return (
                  <div className="cp-saved" key={item.id}>
                    <FileItem
                      {...props}
                      icon={
                        item.kind === 'ink' ? (
                          inkIcon
                        ) : (
                          <FileVisual kind={item.kind} name={item.name} />
                        )
                      }
                      syncLabel={fileLabels?.get(item.id)}
                      detail={folderTrail(item.folder, local)
                        .map((part) => part.name)
                        .join(' / ')}
                    />
                    <button
                      type="button"
                      className="cf-item-more"
                      aria-label={'更多操作 ' + item.name}
                      aria-haspopup="menu"
                      onContextMenu={props.onContextMenu}
                      onClick={props.onContextMenu}
                    >
                      <Ellipsis />
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
        {archived.length > 0 && (
          <>
            <h3>练习、附件与讲解</h3>
            <div className="cf-items">
              {archived.slice(0, limit).map((row) => (
                <FileItem
                  key={row.id}
                  {...actions.item(
                    row.name,
                    () => void openTemporary(row),
                    row.kind === 'lecture' || row.kind === 'practice'
                      ? []
                      : [{ icon: Download, label: '下载原件', run: () => downloadOriginal(row) }],
                  )}
                  icon={
                    row.kind === 'practice' ? (
                      <NotebookPen size={36} color="#236bc7" />
                    ) : row.kind === 'lecture' ? (
                      classroomIcon
                    ) : (
                      <FileVisual kind={row.kind} name={row.name} thumbnail={row.thumbnail} />
                    )
                  }
                  detail={
                    (row.kind === 'practice'
                      ? '互动练习'
                      : row.kind === 'lecture'
                        ? '课堂讲解'
                        : '聊天上传') +
                    ' · ' +
                    chatTime.format(row.savedAt)
                  }
                  syncLabel={chatLabels?.get(row.id)}
                />
              ))}
            </div>
          </>
        )}
        {generated.length > 0 && (
          <>
            <h3>聊天生成的笔记</h3>
            <div className="cf-items">
              {generated.slice(0, limit).map((doc) => (
                <FileItem
                  key={doc.id}
                  {...actions.item(doc.name, () => void openSaved(doc))}
                  icon={<FileVisual name={doc.name} kind="doc" />}
                  detail={'笔记 · ' + chatTime.format(doc.savedAt)}
                />
              ))}
            </div>
          </>
        )}
        {uploads.length > 0 && (
          <>
            <h3>待发送</h3>
            <div className="cf-items">
              {uploads.slice(0, limit).map((file) => (
                <FileItem
                  key={file.id}
                  {...actions.item(attachmentName(file), () => preview.openAttachment(file))}
                  icon={
                    <FileVisual
                      name={file.name}
                      kind={'kind' in file ? file.kind : 'image'}
                      thumbnail={'thumbnailDataUrl' in file ? file.thumbnailDataUrl : undefined}
                    />
                  }
                />
              ))}
            </div>
          </>
        )}
        {exercises.length > 0 && (
          <>
            <h3>题库 · {exercises.length}</h3>
            <div className="cf-items">
              {exercises.slice(0, limit).map((question) => (
                <FileItem
                  key={question.id}
                  {...actions.item(question.title, () => preview.openQuestion(question))}
                  icon={questionIcon}
                />
              ))}
            </div>
          </>
        )}
        {recall.length > 0 && (
          <>
            <h3>记忆 · {recall.length}</h3>
            <div className="cf-items">
              {recall.slice(0, limit).map((memory) => {
                const name =
                  (memory.source === 'local-demo' && !memory.title.includes('（示例）')
                    ? '示例 · '
                    : '') + (memory.title || memory.text);
                const id = 'memory:' + memory.id;
                const props = actions.item(
                  name,
                  () =>
                    preview.show({
                      kind: 'memory',
                      id,
                      name,
                      memoryId: memory.id,
                    }),
                  [
                    {
                      label: '删除记忆…',
                      icon: Trash2,
                      divider: true,
                      run: () =>
                        actions.prompt({
                          title: '删除这条记忆？',
                          description:
                            memory.source === 'practice-progress'
                              ? '从本机记忆列表移除，原作答保留。再次提交后可能生成新记录。'
                              : '「' + name + '」将从本课程的学习记忆中移除，原聊天将保留。',
                          confirm: '删除',
                          destructive: true,
                          submit: async () => {
                            await onDeleteMemory(memory.id);
                            if (preview.tabs.some((tab) => tab.id === id)) preview.close(id);
                          },
                        }),
                    },
                  ],
                );
                return (
                  <div className="cp-saved" key={memory.id}>
                    <FileItem
                      {...props}
                      singleClick
                      icon={<FileVisual kind="memory" name={name} />}
                      detail={memory.title ? memory.text : undefined}
                    />
                    <button
                      className="cf-item-more"
                      type="button"
                      aria-label={'更多操作 ' + name}
                      aria-haspopup="menu"
                      onClick={props.onContextMenu}
                    >
                      <Ellipsis />
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
        {studentRecords && records.length > 0 && (
          <>
            <h3>我的课堂 · {records.length}</h3>
            <div className="cf-items">
              {records.slice(0, limit).map((session) => (
                <SessionRecord
                  key={session.id}
                  session={session}
                  open={studentRecords.openSession}
                  onContextMenu={
                    actions.item(classSessionLabel(session), () =>
                      studentRecords.openSession(session.id),
                    ).onContextMenu
                  }
                />
              ))}
            </div>
          </>
        )}
        {chats.length > 0 && (
          <>
            <h3>聊天 · {chats.length}</h3>
            <div className="cf-items cf-chats">
              {chats.slice(0, limit).map((conversation) => {
                const title = conversation.title.trim() || '未命名聊天';
                const time = chatTime.format(conversation.updatedAt);
                const props = actions.item(title, () => chat.open(conversation.id), [
                  {
                    label: '删除聊天…',
                    icon: Trash2,
                    divider: true,
                    run: () => chat.remove(conversation),
                  },
                ]);
                return (
                  <div className="cp-saved" key={conversation.id}>
                    <button
                      type="button"
                      className="cf-item"
                      title={title}
                      aria-current={chat.activeId === conversation.id ? 'true' : undefined}
                      onClick={props.onOpen}
                      onContextMenu={props.onContextMenu}
                    >
                      <FileVisual kind="chat" name={title} />
                      <span className="cf-label">
                        <span>{title}</span>
                        <small>{time}</small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="cf-item-more"
                      aria-label={'更多操作 ' + title}
                      aria-haspopup="menu"
                      onClick={props.onContextMenu}
                    >
                      <Ellipsis />
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
        {hasHidden ? (
          <button className="cf-link" type="button" onClick={showMore}>
            显示更多
          </button>
        ) : (
          moreChats && (
            <button
              type="button"
              className="cf-link"
              disabled={chat.state === 'loading'}
              onClick={chat.onLoadMore}
            >
              {chat.state === 'loading'
                ? '正在加载…'
                : chat.state === 'error'
                  ? '重试加载更早的聊天'
                  : '加载更早的聊天'}
            </button>
          )
        )}
        {!root && !total && !moreChats && (needle || folder !== '课堂' || studentRecords) && (
          <p role="status">
            {needle
              ? '没有找到匹配的内容'
              : folder === '临时文件'
                ? '聊天生成的练习、笔记、课堂讲解和上传的附件会出现在这里。'
                : folder === '聊天'
                  ? '这门课还没有聊天记录。'
                  : folder === '课堂'
                    ? '暂无本课程的个人上课记录。'
                    : '这个文件夹还是空的。'}
          </p>
        )}
        {folder === '笔记' && !needle && (
          <>
            <button className="cf-link" type="button" onClick={() => actions.newWord('笔记')}>
              新建 Word 笔记
              <FilePlus2 />
            </button>
            <button className="cf-link" type="button" onClick={() => actions.newInk('笔记')}>
              新建手写笔记
              <NotebookPen />
            </button>
          </>
        )}
        {folder === '课堂' && !needle && (
          <button className="cf-link" type="button" onClick={() => onOpenPage('classroom')}>
            查看 AI 课堂讲解
            <ArrowUpRight />
          </button>
        )}
      </div>
      <CourseFilePath
        courseName={courseName}
        trail={trail}
        navigate={navigate}
        searching={Boolean(needle)}
        summary={total + (root || folder === '题库' ? ' 个文件夹' : ' 项')}
      />
      {actions.controls}
    </div>
  );
}

const statuses = {
  pending: '待批改',
  passed: '答对',
  failed: '未答对',
  partial: '部分正确',
  error: '批改异常',
} as const;

function SessionRecord({
  session,
  open,
  onContextMenu,
}: {
  onContextMenu: (e: MouseEvent<HTMLElement>) => void;
  session: NativeClassroomSession;
  open: StudentRecords['openSession'];
}) {
  const record = useRef<HTMLDetailsElement>(null);
  const activation = useFileActivation(() => {
    if (record.current) record.current.open = !record.current.open;
  });
  return (
    <details ref={record} className="cf-record" onContextMenu={onContextMenu}>
      <summary {...activation}>
        <img alt="" src={classroomIcon} />
        <span className="cf-label">
          {classSessionLabel(session)}
          <small>
            {session.status === 'live'
              ? '上课中'
              : new Date(session.startedAt).toLocaleDateString('zh-CN')}{' '}
            · {sessionProgress(session)}
          </small>
        </span>
        <ChevronRight />
      </summary>
      <div>
        <small>{[session.className, session.teacherName].filter(Boolean).join(' · ')}</small>
        {session.items.map((item) => (
          <div className="cf-attempt" key={item.id}>
            <span>{item.title}</span>
            <small>
              {item.myAttempts > 0 && item.myAttempts + ' 次 · '}
              {item.myStatus ? statuses[item.myStatus] : '未作答'}
            </small>
          </div>
        ))}
        <button className="cf-link" type="button" onClick={() => open(session.id)}>
          打开课堂
          <ArrowUpRight />
        </button>
      </div>
    </details>
  );
}
