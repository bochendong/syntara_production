import { HandoutChoiceDialog, type HandoutChoice } from './HandoutChoiceDialog';
import { readBook } from '../../../../lib/teaching-activity';
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
} from 'react';
import {
  Download,
  ArrowUpRight,
  ChevronRight,
  FilePlus2,
  NotebookPen,
  FolderOpen,
  FolderUp,
  LayoutGrid,
  Upload,
  List,
  Plus,
  Trash2,
  WandSparkles,
  Send,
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
  visibleBankFolders,
  courseRootFolders,
  studentFolder,
  sessionProgress,
  studentSessions,
} from '../lib/course-files';
import { useListWindow, type LoadMoreState } from './GlassLoadMore';
import { useCourseFileActions } from './useCourseFileActions';
import { CourseFileHeader, CourseFilePath, FileItem, useFileActivation } from './CourseFileHeader';
import type { Preview } from './CoursePreview';
import type { Source } from './WorkspaceFrame';
import type { WorkspaceChat } from '../lib/use-chat-file-drop';
import { problemStatement } from '../ai/problem-focus';
import {
  conversationFiles,
  markdownFile,
  notebookFiles,
  savedFiles,
  temporaryFiles,
} from '../data/workspace-chat-files';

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
  attachments: { digest: string; item: ChatAttachment; file: File }[];
  chatFiles: WorkspaceChat;
  onOpenPractice: (item: PracticeCopy) => void;
  onOpenChatLecture: (id: string) => void;
  studentRecords?: StudentRecords;
  teacherOwner: boolean;
  canBrowseStudents: boolean;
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

export async function openTemporaryFile(
  preview: Preview,
  wordScope: string,
  row: TemporaryFile,
  onOpenChatLecture: CourseFilesProps['onOpenChatLecture'],
  onOpenPractice: CourseFilesProps['onOpenPractice'],
) {
  if (row.kind === 'lecture') return onOpenChatLecture(row.deckId);

  if (row.kind === 'practice') return onOpenPractice(await readPractice(wordScope, row));
  const file = await readChatFile(wordScope, row);
  if (row.kind === 'image')
    preview.openAttachment({ ...(await prepareChatImage(file)), id: row.id });
  else
    preview.show({
      kind: row.kind,
      id: row.kind === 'doc' ? crypto.randomUUID() : row.id,
      temporaryId: row.id,
      file,
      name: row.name,
    });
}

export function CourseFiles({
  preview,
  layered,
  workspace,
  chat,
  wordScope,
  questions,
  attachments,
  chatFiles,
  onOpenChatLecture,
  onOpenPractice,
  studentRecords,
  canBrowseStudents,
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
  const [documents, setSaved] = useState<WorkspaceRecord[]>([]);
  const saved = documents.filter((item) => canManageHandouts || !item.draft);
  const [stage, setStage] = useState<'draft' | 'published'>('draft');
  const managing = folder === '讲义' && !!canManageHandouts;
  const drafts = managing && stage === 'draft';
  const [notice, setNotice] = useState('');
  const draftCount = saved.filter((item) => item.draft).length;
  const publishedCount = saved.filter((item) => item.folder === '讲义' && !item.draft).length;
  const [local, setLocal] = useState<LocalFolder[]>([]);
  const actions = useCourseFileActions(
    preview,
    wordScope,
    local,
    saved,
    chatFiles,
    canManageHandouts,
  );
  const { error, setError, fileItem } = actions;
  function readSaved(row: WorkspaceRecord) {
    if (preview.dirty.has(row.id))
      throw new Error('请先保存“' + row.name + '”的修改再添加到聊天。');
    return savedFiles(wordScope, row);
  }
  async function readProblem(id: string) {
    const problem = problems.find((p) => p.id === id && p.courseId === course.id);
    if (!problem) throw new Error('找不到这道题。');
    return markdownFile(problem.title, problemStatement(problem));
  }
  async function readTab(tab: Source) {
    if (tab.kind === 'note') return notebookFiles(course.id, tab.id);
    if (tab.kind === 'problem') return readProblem(tab.problemId);
    if (tab.kind === 'memory') {
      const memory = memories.find((m) => m.id === tab.memoryId);
      return markdownFile(tab.name, memory?.text ?? '');
    }
    const row = saved.find((item) => item.id === tab.id);
    if (row) return readSaved(row);
    if (preview.dirty.has(tab.id)) throw new Error('请先保存修改再添加到聊天。');
    const upload = attachments.find(({ item }) => item.id === tab.id);
    if (upload) return [upload.file];
    const archived = temporary.find((item) => item.id === tab.id);
    if (archived) return temporaryFiles(wordScope, archived);
    if (tab.kind === 'image') {
      const bytes = Uint8Array.from(atob(tab.src.split(',')[1]), (char) => char.charCodeAt(0));
      return [new File([bytes], tab.name, { type: 'image/jpeg' })];
    }
    if (tab.file) return [tab.file];
    throw new Error('请先保存这份文档再添加到聊天。');
  }
  useEffect(() => {
    const subscription = watchDirectory(wordScope, canManageHandouts).subscribe({
      next: ({ documents, folders }) => {
        setSaved(documents);
        setLocal(folders);
      },
      error: () => setError('无法读取课程文件，仍可打开文件并导出。'),
    });
    return () => subscription.unsubscribe();
  }, [wordScope, setError, canManageHandouts]);
  const [temporary, setTemporary] = useState<TemporaryFile[]>([]);
  useEffect(() => {
    const subscription = watchChatFiles(wordScope).subscribe({
      next: setTemporary,
      error: () => setError('无法读取本机临时文件。'),
    });
    return () => subscription.unsubscribe();
  }, [wordScope, setError]);
  async function openTemporary(row: TemporaryFile) {
    try {
      await openTemporaryFile(preview, wordScope, row, onOpenChatLecture, onOpenPractice);
    } catch {
      setError('无法打开这份临时文件。');
    }
  }
  async function downloadOriginal(source: Promise<File>) {
    const file = await source;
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
  const organizing = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      organizing.current?.abort();
    },
    [wordScope, managing],
  );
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
    setNotice('');
    const errors: string[] = [];
    let skipped = 0;
    for (const [i, file] of files.entries()) {
      setProgress('正在导入 ' + (i + 1) + ' / ' + files.length);
      try {
        const path = directory ? noteDirectoryPath(file.webkitRelativePath) : [];
        const kind = /^image\/(png|jpeg|gif|webp|avif|bmp)$/i.test(file.type)
          ? 'image'
          : chatFileKind(file);
        if (/\.doc$/i.test(file.name)) throw new Error('请先用 Word 另存为 .docx 文件。');
        if (!kind) throw new Error('不支持此格式');
        if (!file.size || file.size > MAX_CHAT_FILE_BYTES)
          throw new Error('请选择非空且不超过 10 MB 的文件');
        if (kind === 'doc' || kind === 'slides') await officeArchive(file);
        const imported = await importWorkspaceFile(wordScope, file, destination, kind, path, {
          canManage: !!canManageHandouts,
        });
        if (!imported) skipped++;
        else if (managing && files.length === 1 && convertible(imported)) {
          setChoosing(imported);
        }
      } catch (cause) {
        errors.push(
          (file.webkitRelativePath || file.name) +
            '：' +
            (cause instanceof Error ? cause.message : '保存失败'),
        );
      }
    }
    setProgress('');
    if (destination === '讲义' && files.length > errors.length + skipped) {
      setSelection('');
      setStage('draft');
      setQuery('');
    }
    const messages = errors.slice(0, 3);
    if (errors.length > 3) messages.push('另有 ' + (errors.length - 3) + ' 个文件未导入');
    if (skipped) messages.push(skipped + ' 个文件内容已存在，已跳过。');
    setError(messages.join('；'));
  }
  const [selection, setSelection] = useState('');
  function convertible(item: WorkspaceRecord) {
    return (
      !item.templated && (item.kind === 'doc' || item.kind === 'pdf' || item.kind === 'slides')
    );
  }
  const [choosing, setChoosing] = useState<WorkspaceRecord>();
  async function convert(item: WorkspaceRecord, mode: HandoutChoice | 'light' | 'template') {
    if (!managing || progress || organizing.current || !convertible(item)) return;
    setError('');
    setNotice('');
    if (preview.dirty.has(item.id)) return setError('请先保存修改，再转换讲义。');
    const job = typeof mode === 'object' ? new AbortController() : null;
    organizing.current = job;
    setProgress(job ? '正在读取讲义正文…' : '正在生成 Word 讲义…');
    try {
      let file = await loadWorkspaceFile(wordScope, item.id, item.savedAt);
      const ai: import('../data/handout-ai').OrganizeOptions | undefined = job
        ? {
            signal: job.signal,
            progress: setProgress,
            preserved: 0,
            slides: typeof mode === 'object' && mode.slides,
            request: (await import('../data/workspace-cloud')).handoutPlanner(
              wordScope,
              job.signal,
            ),
          }
        : undefined;
      if (item.kind === 'slides') {
        if (!ai) throw Error('请使用 AI 整理讲义。');
        ai.slides = true;
        const { prepareSlides } = await import('../data/workspace-cloud');
        file = await prepareSlides(wordScope, file, ai);
      }
      const copy =
        item.kind === 'pdf' || item.kind === 'slides'
          ? await (
              await import('../data/handout-pdf')
            ).convertPdfHandout(file, courseName, setProgress, ai?.slides ? ai : undefined)
          : typeof mode === 'object' && mode.mode === 'rebuild'
            ? file
            : await (
                await import('../data/handout-template')
              ).templateHandout(
                file,
                courseName,
                mode === 'light' || typeof mode === 'object' ? 'light' : 'template',
              );
      job?.signal.throwIfAborted();
      if (job) {
        await loadWorkspaceFile(wordScope, item.id, item.savedAt);
        job.signal.throwIfAborted();
        setProgress('正在核对讲义正文与公式…');
      }
      if (ai && typeof mode === 'object') {
        const { prepareLesson, serializeBook } = await import('../data/teaching-paper');
        const request = (await import('../data/workspace-cloud')).paperPlanner(
          wordScope,
          ai.signal,
        );
        const lesson =
          mode.mode === 'rebuild'
            ? await (
                await import('../data/rebuild-lesson')
              ).rebuildLesson(copy, courseName, ai, request, mode.language, mode.pictures)
            : await prepareLesson(copy, ai.origins, {
                pages: ai.pages,
                figures: ai.figures,
                signal: ai.signal,
                progress: setProgress,
                request,
                faithful: true,
                illustrate: false,
              });
        await loadWorkspaceFile(wordScope, item.id, item.savedAt);
        ai.signal.throwIfAborted();
        setProgress('正在保存 Word 讲义…');
        await saveCopy(
          lesson.file,
          ai.preserved,
          serializeBook(lesson.book),
          (mode.mode === 'rebuild'
            ? '内容已重写，请核对新增例题、图中数值和教师解答是否一致。'
            : '') + (lesson.book.report?.checks.join(' ') || ''),
        );
      } else await saveCopy(copy);
    } catch (cause) {
      if (job?.signal.aborted) return;
      setError('未能转换，已保留原稿。' + (cause instanceof Error ? cause.message : '请重试。'));
    } finally {
      if (organizing.current === job) organizing.current = null;
      setProgress('');
    }
  }
  async function saveCopy(copy: File, preserved = 0, activities?: string, report = '') {
    const created = await importWorkspaceFile(wordScope, copy, '讲义', 'doc', [], {
      canManage: managing,
      activities,
      templated: true,
    });
    if (created) {
      setSelection('');
      setStage('draft');
      setQuery('');
      setNotice(
        '已生成「' +
          copy.name +
          '」。原稿已保留。' +
          report +
          (preserved ? '有 ' + preserved + ' 处未通过校验，沿用原文。' : '') +
          '请检查后再发布。',
      );
    } else setNotice('已存在相同的副本，请在讲义中查看。');
  }
  function publish(item: WorkspaceRecord) {
    if (!managing || !item.draft || progress) return;
    try {
      if (readBook(item.activities).items.some((s) => s.review && s.activity.kind === 'scene'))
        return setError('请先在讲义助手中核对 AI 制作的互动，确认或移除后再发布。');
    } catch {
      return setError('讲义互动内容异常，请检查后再发布。');
    }
    if (fileLabels?.get(item.id) !== '已同步') return setError('同步完成后即可发布。');
    if (preview.dirty.has(item.id)) return setError('请先保存修改，再发布讲义。');
    setError('');
    setNotice('');
    actions.prompt({
      title: '发布讲义？',
      description:
        '「' +
        item.name +
        '」将对本课程学生开放。' +
        (item.activities
          ? '仅教师可见的解答不会随文件发放。请确认其余正文和插图适合学生阅读。'
          : '学生可下载完整文件，请确认原件不含私有解答。'),
      confirm: '确认发布',
      submit: async () => {
        const { publishHandout } = await import('../data/workspace-cloud');
        await publishHandout(wordScope, item);
        setSelection('');
        setStage('published');
        setQuery('');
        setNotice('已发布「' + item.name + '」。');
      },
    });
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
  const files = attachments.filter((entry) => !originals.has('upload:' + entry.digest));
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
    if (name === '草稿') return '上传 PDF · 审核题目';
    if (name === '错题本') return '复习错题';
    if (name === '聊天')
      return Math.max(workspace.conversations.length, chat.totalCount) + ' 个会话';
    const docs = saved.filter((item) => item.folder === name).length;
    if (name === '讲义' || name === '笔记') return counts[name] + docs + nested + ' 项';
    const native =
      name === '课堂' && !studentRecords ? 'Agent 讲解' : counts[name] + ' ' + folderUnits[name];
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
    : saved.filter(
        (item) =>
          (!folder || item.folder === folder) &&
          (!managing || !!item.draft === drafts) &&
          matches(item.name),
      );
  const selected = managing ? docs.find((item) => item.id === selection) : undefined;
  const notes = show('笔记') ? library.notes.filter((item) => matches(item.name)) : [];
  const handouts =
    show('讲义') && !drafts ? library.handouts.filter((item) => matches(item.name)) : [];
  const archived = show('临时文件') ? temporary.filter((row) => matches(row.name)) : [];
  const generated = folder === '临时文件' ? chatNotes.filter((row) => matches(row.name)) : [];
  const uploads = show('临时文件') ? files.filter(({ item }) => matches(attachmentName(item))) : [];
  const exercises = !folder && needle ? bank.filter((item) => matches(item.title)) : [];
  const directories = root
    ? courseRootFolders(canBrowseStudents)
    : folder === '题库'
      ? visibleBankFolders(canManageHandouts).filter(matches)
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
    JSON.stringify([folder, query, stage]),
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
          folder === '讲义' &&
          !canManageHandouts && <span className="cf-readonly">课程原件只读</span>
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
      {managing &&
        choosing &&
        docs.some((item) => item.id === choosing.id && item.savedAt === choosing.savedAt) && (
          <HandoutChoiceDialog
            name={choosing.name}
            pdf={choosing.kind === 'pdf'}
            pptx={choosing.kind === 'slides'}
            onClose={() => setChoosing(undefined)}
            onGenerate={(choice) => {
              setChoosing(undefined);
              void convert(choosing, choice);
            }}
          />
        )}
      {managing && (
        <div className="cf-bar cf-handout-bar">
          <div className="cf-pill" role="group" aria-label="讲义发布状态">
            <button
              type="button"
              aria-pressed={drafts}
              onClick={() => {
                setSelection('');
                setStage('draft');
                setNotice('');
                setError('');
              }}
            >
              待发布区 <span>{draftCount}</span>
            </button>
            <button
              type="button"
              aria-pressed={!drafts}
              onClick={() => {
                setSelection('');
                setStage('published');
                setNotice('');
                setError('');
              }}
            >
              已发布区 <span>{publishedCount + library.handouts.length}</span>
            </button>
          </div>
          <div className="cf-pill" role="group" aria-label="讲义操作">
            <button
              type="button"
              aria-label="AI 整理讲义"
              title="选择忠实整理或 AI 重构，另存为待发布稿"
              disabled={!!progress || !selected || !convertible(selected)}
              onClick={() => selected && setChoosing(selected)}
            >
              <WandSparkles />
              <span>AI 整理讲义</span>
            </button>
            {drafts && (
              <button
                type="button"
                aria-label="发布"
                title={
                  selected && fileLabels?.get(selected.id) !== '已同步'
                    ? '同步完成后即可发布'
                    : '发布给本课程学生'
                }
                disabled={!!progress || !selected || fileLabels?.get(selected.id) !== '已同步'}
                onClick={() => selected && publish(selected)}
              >
                <Send />
                <span>发布</span>
              </button>
            )}
          </div>
        </div>
      )}
      <div
        className="cf-scroll"
        key={managing ? stage : folder}
        onContextMenu={blankMenu}
        tabIndex={-1}
      >
        {folder === '聊天' && layered && (
          <div className="cf-scope">
            本课程教师可查看已同步的课程对话。与课程无关的内容可使用通用聊天。
          </div>
        )}
        {folder === '课堂' && studentRecords && (
          <div className="cf-scope">任课教师和课程助教可查看课堂作答。</div>
        )}
        {folder === '题库' && layered && (
          <div className="cf-scope">任课教师可查看公共题库的作答记录，帮你分析错因。</div>
        )}
        {managing && notice && (
          <div className="cf-scope" role="status">
            {notice}
          </div>
        )}
        {progress && (
          <p role="status">
            {progress}
            {organizing.current && (
              <button
                type="button"
                className="cf-cancel-ai"
                onClick={() => {
                  organizing.current?.abort();
                  setProgress('正在停止整理…');
                }}
              >
                取消整理
              </button>
            )}
          </p>
        )}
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
                  {...fileItem(
                    tab.name,
                    () => preview.show(tab),
                    () => readTab(tab),
                    actions.tabActions(tab),
                  )}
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
                      {...fileItem(
                        note.name,
                        () => preview.openNote(note),
                        () => notebookFiles(course.id, note.id),
                      )}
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
            {!managing && <h3>课程文件</h3>}
            <div className="cf-items">
              {docs.slice(0, limit).map((item) => {
                return (
                  <FileItem
                    current={managing ? item.id === selected?.id : undefined}
                    onSelect={managing ? () => setSelection(item.id) : undefined}
                    key={item.id}
                    {...fileItem(
                      item.name,
                      () => void openSaved(item),
                      () => readSaved(item),
                      item.folder === '讲义'
                        ? [
                            ...(managing && convertible(item)
                              ? [
                                  {
                                    icon: WandSparkles,
                                    label: 'AI 整理讲义',
                                    run: () => setChoosing(item),
                                  },
                                  ...(item.kind === 'slides'
                                    ? []
                                    : [
                                        {
                                          icon: FilePlus2,
                                          label: '仅套用模板',
                                          run: () => convert(item, 'template'),
                                        },
                                      ]),
                                  ...(item.kind === 'doc'
                                    ? [
                                        {
                                          icon: FilePlus2,
                                          label: '仅调整分页',
                                          run: () => convert(item, 'light'),
                                        },
                                      ]
                                    : []),
                                ]
                              : []),
                            ...(managing && item.draft
                              ? [{ icon: Send, label: '发布', run: () => publish(item) }]
                              : []),
                            {
                              icon: Download,
                              label: '下载原件',
                              run: () =>
                                downloadOriginal(
                                  loadWorkspaceFile(wordScope, item.id, item.savedAt),
                                ),
                            },
                            ...actions.documentActions(item),
                          ]
                        : actions.documentActions(item),
                    )}
                    icon={
                      item.kind === 'ink' ? (
                        inkIcon
                      ) : (
                        <FileVisual kind={item.kind} name={item.name} />
                      )
                    }
                    syncLabel={fileLabels?.get(item.id)}
                    detail={
                      item.draft
                        ? '待发布'
                        : item.folder === '讲义'
                          ? '已发布'
                          : folderTrail(item.folder, local)
                              .map((part) => part.name)
                              .join(' / ')
                    }
                  />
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
                  {...fileItem(
                    row.name,
                    () => void openTemporary(row),
                    () => temporaryFiles(wordScope, row),
                    row.kind === 'lecture' || row.kind === 'practice'
                      ? []
                      : [
                          {
                            icon: Download,
                            label: '下载原件',
                            run: () => downloadOriginal(readChatFile(wordScope, row)),
                          },
                        ],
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
                  {...fileItem(
                    doc.name,
                    () => void openSaved(doc),
                    () => readSaved(doc),
                  )}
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
              {uploads.slice(0, limit).map(({ item: file, file: original }) => (
                <FileItem
                  key={file.id}
                  {...fileItem(
                    attachmentName(file),
                    () => preview.openAttachment(file),
                    async () => [original],
                  )}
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
                  {...fileItem(
                    question.title,
                    () => preview.openQuestion(question),
                    () => readProblem(question.id),
                  )}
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
                const props = fileItem(
                  name,
                  () =>
                    preview.show({
                      kind: 'memory',
                      id,
                      name,
                      memoryId: memory.id,
                    }),
                  async () => markdownFile(name, memory.text),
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
                  <FileItem
                    key={memory.id}
                    {...props}
                    singleClick
                    icon={<FileVisual kind="memory" name={name} />}
                    detail={memory.title ? memory.text : undefined}
                  />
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
                  {...fileItem(
                    classSessionLabel(session),
                    () => studentRecords.openSession(session.id),
                    async () =>
                      markdownFile(
                        classSessionLabel(session),
                        [
                          classSessionLabel(session),
                          sessionProgress(session),
                          ...session.items.map(
                            (item) =>
                              item.title +
                              ' · ' +
                              (item.myStatus ? statuses[item.myStatus] : '未作答'),
                          ),
                        ].join('\n\n'),
                      ),
                  )}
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
                const props = fileItem(
                  title,
                  () => chat.open(conversation.id),
                  () => conversationFiles(conversation.id, title),
                  [
                    {
                      label: '删除聊天…',
                      icon: Trash2,
                      divider: true,
                      run: () => chat.remove(conversation),
                    },
                  ],
                );
                return (
                  <FileItem
                    key={conversation.id}
                    {...props}
                    singleClick
                    current={chat.activeId === conversation.id}
                    icon={<FileVisual kind="chat" name={title} />}
                    detail={time}
                  />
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
              : managing
                ? drafts
                  ? '点击上方上传按钮添加 Word、PPT 或 PDF 等文件，每份不超过 10 MB。'
                  : '还没有发布讲义，请到待发布区选择文件。'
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
            查看 Agent 课堂讲解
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
  onDragStart,
}: {
  onDragStart?: (event: DragEvent<HTMLElement>) => void;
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
      <summary {...activation} draggable={!!onDragStart} onDragStart={onDragStart}>
        <img alt="" src={classroomIcon} draggable={false} />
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
        <button className="cf-link" type="button" aria-haspopup="menu" onClick={onContextMenu}>
          更多操作
        </button>
      </div>
    </details>
  );
}
