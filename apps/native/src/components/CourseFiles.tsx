import { HandoutChoiceDialog, type HandoutChoice } from './HandoutChoiceDialog';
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
  Eye,
  EyeOff,
  Users,
  ArrowUpRight,
  ChevronRight,
  FilePlus2,
  NotebookPen,
  FolderOpen,
  FolderUp,
  Settings,
  LayoutGrid,
  Upload,
  List,
  Plus,
  Trash2,
  WandSparkles,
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
import type { LocalCourseWorkspace, LocalNotebook } from '../domain/models';
import type { ProblemChatCard } from '../lib/problem-chat';
import { visibleBankProblems } from '../data/problem-bank-filters';
import { isPrivateProblem, useCourseLayers } from '../lib/course-layers';
import { classSessionLabel } from '../lib/class-session-label';
import {
  type WorkspaceFolder,
  type LocalFolder,
  folderTrail,
  handoutFolder,
  handoutCreationTargets,
  visibleHandoutFolders,
  courseSharingHint,
  isHandoutFolder,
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
import { useHandoutActions } from './useHandoutActions';
import { CourseFileHeader, CourseFilePath, FileItem, useFileActivation } from './CourseFileHeader';
import { CourseFileDropArea } from './CourseFileDropArea';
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
  courseVisibility?: 'public' | 'private';
  questions: ProblemChatCard[];
  attachments: { digest: string; item: ChatAttachment; file: File }[];
  chatFiles: WorkspaceChat;
  onOpenPractice: (item: PracticeCopy) => void;
  onOpenChatLecture: (id: string) => void;
  studentRecords?: StudentRecords;
  teacherOwner: boolean;
  canBrowseStudents: boolean;
  canManageHandouts?: boolean;
  teacherHandoutsVisible?: boolean;
  onTeacherVisibilityChange: (visible: boolean) => void;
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
    preview.openAttachment({ ...image, id: item.id }, item.teacherHandout);
    return;
  }
  preview.show({
    kind: item.kind,
    id: item.id,
    name: item.name,
    file,
    teacherHandout: item.teacherHandout,
  });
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
  courseVisibility,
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
  canManageHandouts = false,
  teacherHandoutsVisible = false,
  onTeacherVisibilityChange,
  fileLabels,
  chatLabels,
  onDeleteMemory,
  onOpenPage,
}: CourseFilesProps) {
  const { course, notebooks, problems, memories } = workspace;
  const { folder: requestedFolder, query, setQuery, navigate, fileView, setFileView } = preview;
  const courseName = course.courseCode || course.name;
  const input = useRef<HTMLInputElement>(null);
  const [documents, setSaved] = useState<WorkspaceRecord[]>([]);
  const localPreview = import.meta.env.DEV && import.meta.env.VITE_SYNTARA_STAGING_PREVIEW === true;
  const [previewVisibility, setPreviewVisibility] = useState<{ scope: string; visible: boolean }>();
  const visible =
    localPreview && canManageHandouts && previewVisibility?.scope === wordScope
      ? previewVisibility.visible
      : teacherHandoutsVisible;
  const handoutDirectories = visibleHandoutFolders(canManageHandouts, visible);
  const sharedCourse = courseVisibility
    ? courseVisibility === 'public'
    : layered || canManageHandouts;
  function folderAppearance(name: WorkspaceFolder) {
    if (name === '设置')
      return {
        icon: (
          <span className="cf-settings-folder" aria-hidden>
            <img src={folderIcon} alt="" draggable={false} />
            <Settings />
          </span>
        ),
      };
    const hint = sharedCourse ? courseSharingHint(name, visible) : undefined;
    if (!hint) return { icon: folderIcon };
    return {
      hint,
      icon: (
        <span className="cf-shared-folder" aria-hidden="true">
          <img src={folderIcon} alt="" draggable={false} />
          <Users size={14} />
        </span>
      ),
    };
  }
  const folder =
    isHandoutFolder(requestedFolder) && !handoutDirectories.includes(requestedFolder)
      ? '讲义'
      : requestedFolder;
  const inHandouts = folder === '讲义' || isHandoutFolder(folder);
  const managing = inHandouts && canManageHandouts;
  const saved = documents.filter(
    (item) => canManageHandouts || (!item.draft && (!item.teacherHandout || visible)),
  );
  const [notice, setNotice] = useState('');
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
  }, [wordScope, setError, canManageHandouts, teacherHandoutsVisible]);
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
  const destination = uploadDestination(folder, canManageHandouts);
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
  function newHandouts(location: WorkspaceFolder | null) {
    return handoutCreationTargets(location, canManageHandouts).map((target) => ({
      label: location === '讲义' ? '新建 Word 讲义到「' + target + '」' : '新建 Word 讲义',
      icon: FilePlus2,
      run: () => {
        const names = new Set(
          [
            ...saved.filter((row) => row.folder === '讲义' && handoutFolder(row) === target),
            ...preview.tabs.filter((tab) => tab.kind === 'doc' && tab.newHandout === target),
          ].map((item) => item.name),
        );
        let name = '未命名讲义.docx';
        for (let i = 2; names.has(name); i++) name = '未命名讲义 ' + i + '.docx';
        preview.show({
          kind: 'doc',
          id: 'handout:' + crypto.randomUUID(),
          name,
          newHandout: target,
          teacherHandout: target === '老师讲义',
        });
      },
    }));
  }
  const creation = noteFolder ? [...actions.create(folder), uploadDirectory] : newHandouts(folder);
  const directCreate = managing && creation.length === 1 ? creation[0] : undefined;
  async function upload(files: File[], directory = false, target = destination) {
    if (!target || !files.length || progress || (directory && !isNoteFolder(target))) return;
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
        const imported = await importWorkspaceFile(
          wordScope,
          file,
          isHandoutFolder(target) ? '讲义' : target,
          kind,
          path,
          {
            canManage: !!canManageHandouts,
            destination: isHandoutFolder(target) ? target : undefined,
          },
        );
        if (!imported) skipped++;
        else if (managing && folder === target && files.length === 1 && convertible(imported))
          setChoosing(imported);
      } catch (cause) {
        errors.push(
          (file.webkitRelativePath || file.name) +
            '：' +
            (cause instanceof Error ? cause.message : '保存失败'),
        );
      }
    }
    setProgress('');
    if (files.length > errors.length + skipped) setQuery('');
    const messages = errors.slice(0, 3);
    if (errors.length > 3) messages.push('另有 ' + (errors.length - 3) + ' 个文件未导入');
    if (skipped) messages.push(skipped + ' 个文件内容已存在，已跳过。');
    setError(messages.join('；'));
  }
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
      navigate('草稿');
      setNotice(
        '已生成「' +
          copy.name +
          '」。原稿已保留。' +
          report +
          (preserved ? '有 ' + preserved + ' 处未通过校验，沿用原文。' : '') +
          '请检查草稿内容。',
      );
    } else setNotice('已存在相同的副本，请在讲义中查看。');
  }
  function changeVisibility() {
    if (!managing || progress) return;
    const next = !visible;
    actions.prompt({
      title: next ? '向学生开放「老师讲义」？' : '向学生隐藏「老师讲义」？',
      description:
        (next
          ? '本课程学生将能查看和下载该文件夹中现有及今后添加的全部讲义。请先检查原件中的答案和批注。'
          : '学生同步后将不再看到此文件夹。已经下载的副本无法收回。') +
        (localPreview ? '本次设置仅在本地预览生效，不会更改测试服。' : ''),
      confirm: next ? '确认开放' : '确认隐藏',
      submit: async () => {
        if (localPreview) {
          setPreviewVisibility({ scope: wordScope, visible: next });
          return;
        }
        const { setTeacherHandoutsVisible } = await import('../data/workspace-cloud');
        await setTeacherHandoutsVisible(wordScope, next);
        onTeacherVisibilityChange(next);
      },
    });
  }
  const blankMenu = (event: MouseEvent<HTMLElement>) => {
    actions.open(event, [
      ...handoutActions.pasteActions(folder),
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
  function renderNotebook(note: LocalNotebook) {
    const entry = handoutActions.notes.find((n) => n.id === note.id);
    const original = entry?.source ?? note.id;
    const read = () => notebookFiles(course.id, original);
    return (
      <FileItem
        key={'note:' + note.id}
        {...(entry ? handoutActions.props(entry) : {})}
        {...fileItem(
          note.name,
          () => preview.openNote({ ...note, id: original }),
          read,
          entry
            ? [
                ...handoutActions.menu(entry),
                {
                  icon: Download,
                  label: '下载',
                  run: async () => {
                    const files = await read();
                    for (const file of files) {
                      const name =
                        files.length === 1
                          ? entry.name.replace(/\.md$/i, '') +
                            (file.name.match(/\.[^.]+$/)?.[0] ?? '')
                          : file.name;
                      await downloadOriginal(
                        Promise.resolve(new File([file], name, { type: file.type })),
                      );
                    }
                  },
                },
                ...handoutActions.remove(entry),
              ]
            : [],
        )}
        icon={note.kind === 'markdown' ? <FileVisual kind="markdown" name={note.name} /> : noteIcon}
      />
    );
  }
  function renderDocument(item: WorkspaceRecord) {
    const target = handoutActions.document(item);
    return (
      <FileItem
        key={item.id}
        {...(item.folder === '讲义' ? handoutActions.props(target) : {})}
        {...fileItem(
          item.name,
          () => void openSaved(item),
          () => readSaved(item),
          item.folder === '讲义'
            ? [
                ...handoutActions.menu(target),
                {
                  icon: Download,
                  label: '下载',
                  run: () => downloadOriginal(loadWorkspaceFile(wordScope, item.id, item.savedAt)),
                },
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
                ...handoutActions.remove(target),
              ]
            : actions.documentActions(item),
        )}
        icon={item.kind === 'ink' ? inkIcon : <FileVisual kind={item.kind} name={item.name} />}
        syncLabel={fileLabels?.get(item.id)}
        detail={
          item.folder === '讲义'
            ? handoutFolder(item)
            : folderTrail(item.folder, local)
                .map((part) => part.name)
                .join(' / ')
        }
      />
    );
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
  const handoutActions = useHandoutActions(
    wordScope,
    library.handouts,
    saved,
    preview,
    canManageHandouts,
    visible,
    actions,
    setNotice,
  );
  const counts = {
    讲义: handoutActions.notes.length,
    笔记: library.notes.length,
    题库: bank.length,
    记忆: memories.length,
    课堂: sessions.length,
  };
  function folderDetail(name: WorkspaceFolder) {
    const nested = local.filter((row) => row.parent === name).length;
    if (isLocalFolder(name))
      return nested + saved.filter((row) => row.folder === name).length + ' 项';
    if (isHandoutFolder(name)) {
      const count = saved.filter(
        (row) => row.folder === '讲义' && handoutFolder(row) === name,
      ).length;
      return count + handoutActions.notes.filter((n) => n.folder === name).length + ' 项';
    }
    if (studentFolder(name)) return '按学期 · 只读';
    if (name === '临时文件') return temporary.length + files.length + chatNotes.length + ' 项';
    if (name === '设置') return '课程设置';
    if (name === '题目') return bank.length + ' 题';
    if (name === '题库草稿') return '上传 PDF · 审核题目';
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
    : saved.filter((item) => {
        if (!matches(item.name)) return false;
        if (!folder) return true;
        if (folder === '讲义') return !!needle && item.folder === '讲义';
        if (isHandoutFolder(folder))
          return item.folder === '讲义' && handoutFolder(item) === folder;
        return item.folder === folder;
      });
  const notes = show('笔记') ? library.notes.filter((item) => matches(item.name)) : [];
  const handouts =
    isHandoutFolder(folder) || (!!needle && (!folder || folder === '讲义'))
      ? handoutActions.notes.filter(
          (item) => (!isHandoutFolder(folder) || item.folder === folder) && matches(item.name),
        )
      : [];
  const archived = show('临时文件') ? temporary.filter((row) => matches(row.name)) : [];
  const generated = folder === '临时文件' ? chatNotes.filter((row) => matches(row.name)) : [];
  const uploads = show('临时文件') ? files.filter(({ item }) => matches(attachmentName(item))) : [];
  const exercises = !folder && needle ? bank.filter((item) => matches(item.title)) : [];
  const directories = root
    ? courseRootFolders(canBrowseStudents)
    : folder === '讲义'
      ? handoutDirectories.filter(matches)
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
    JSON.stringify([folder, query]),
    40,
  );
  const total = groups.reduce((sum, items) => sum + items.length, directories.length);
  return (
    <div className="cp-library" data-view={fileView} onKeyDown={handoutActions.onKeyDown}>
      <CourseFileHeader
        navigation={preview}
        title={title}
        search={{ label: '搜索资料', value: query, onChange: setQuery }}
        badge={
          inHandouts && !canManageHandouts && <span className="cf-readonly">课程原件只读</span>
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
              title={'上传文件到「' + title + '」'}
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
              className={managing ? 'cf-new-handout' : undefined}
              title={directCreate?.label ?? '新建'}
              aria-label="新建"
              aria-haspopup={directCreate ? undefined : 'menu'}
              onClick={directCreate ? directCreate.run : (event) => actions.open(event, creation)}
            >
              <Plus />
              {managing && <span>新建</span>}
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
      <CourseFileDropArea
        key={folder}
        folder={folder}
        folders={[...directories, ...children.map((child) => child.id)]}
        canManageHandouts={canManageHandouts}
        folderName={(id) => folderTrail(id, local).at(-1)?.name ?? courseName}
        busy={!!progress}
        onFiles={(files, target) => upload(files, false, target)}
        onError={setError}
        onContextMenu={blankMenu}
        focusOnOpen={handoutActions.focusOnOpen}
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
          <div
            className={
              folder === '讲义' ? 'cf-items cf-folders cf-handout-folders' : 'cf-items cf-folders'
            }
          >
            {directories.map((name) => (
              <FileItem
                key={name}
                folderId={name}
                {...actions.item(name, () => navigate(name), [
                  ...newHandouts(name),
                  ...handoutActions.pasteActions(name),
                  ...(name === '老师讲义' && managing
                    ? [
                        {
                          label: visible ? '对学生隐藏…' : '设为学生可见…',
                          icon: visible ? EyeOff : Eye,
                          run: changeVisibility,
                        },
                      ]
                    : []),
                ])}
                {...folderAppearance(name)}
                singleClick={name === '设置'}
                detail={folderDetail(name)}
              />
            ))}
            {children.slice(0, limit).map((entry) => (
              <FileItem
                key={entry.id}
                folderId={entry.id}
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
        {isHandoutFolder(folder) ? (
          <>
            {(docs.length > 0 || handouts.length > 0) && (
              <div className="cf-items">
                {docs.slice(0, limit).map(renderDocument)}
                {handouts.slice(0, limit).map(renderNotebook)}
              </div>
            )}
            {folder === '草稿' && !needle && !docs.length && !handouts.length && (
              <div className="cf-handout-empty">
                <button
                  className="cf-draft-upload"
                  type="button"
                  disabled={!!progress}
                  onClick={() => fileInput.current?.click()}
                >
                  <Upload />
                  拖入文件或点击上传
                  <small>每份不超过 10 MB</small>
                </button>
              </div>
            )}
          </>
        ) : (
          <>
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
                    <div className="cf-items">{items.slice(0, limit).map(renderNotebook)}</div>
                  </Fragment>
                ),
            )}
            {docs.length > 0 && (
              <>
                <h3>课程文件</h3>
                <div className="cf-items">{docs.slice(0, limit).map(renderDocument)}</div>
              </>
            )}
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
        {(folder !== '草稿' || needle) &&
          !root &&
          !total &&
          !moreChats &&
          (needle || folder !== '课堂' || studentRecords) && (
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
            查看 Agent 课堂讲解
            <ArrowUpRight />
          </button>
        )}
      </CourseFileDropArea>
      <CourseFilePath
        courseName={courseName}
        trail={trail}
        navigate={navigate}
        searching={Boolean(needle)}
        summary={
          total +
          (root || folder === '题库' || (folder === '讲义' && !needle) ? ' 个文件夹' : ' 项')
        }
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
