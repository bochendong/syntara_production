import { WordSurface } from './WordOpening';
import type { Citation } from '../lib/chat-citation';
import {
  notebookLocation,
  showCitation,
  useFileCitation,
} from './course-workspace/citation-highlight';
import { createPortal } from 'react-dom';
import { useChatPane } from './ChatDesk';
import { useFileSyncLabels, useFileSyncState } from './useFileSyncLabels';
import { workspaceDB } from '../data/workspace-files';
import { temporaryDB } from '../data/chat-temporary-files';
import type { StudyOptions } from './chat-rich/StudyWorkspace';
import {
  Activity,
  lazy,
  Suspense,
  useLayoutEffect,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CodeXml,
  Copy,
  Download,
  List,
  MessageSquareQuote,
} from 'lucide-react';
import type { WorkspaceAgentAccess } from '../ai/types';
import { getLocalRepository } from '../data/repository';
import { loadNotebookForReading } from '../data/course-sync';
import type {
  LocalStudyMemory,
  LocalNotebook,
  LocalNotebookDocument,
  LocalProblem,
} from '../domain/models';
import { assetResolver, MarkdownBlock, NotebookPageView } from './LocalResourceViewer';
import { ChatProblemPeek, CourseFiles } from './DeferredPanels';
import { refreshCourseLayers } from '../lib/course-layers';
import { useMemoryLibrary, type MemoryLibrary } from './useMemoryLibrary';
import { MemoryView } from './MemoryView';
import { studentFolder, type HandoutFolder, type CourseFolder } from '../lib/course-files';
import type { CourseFilesProps } from './course-files/types';
import { WorkspaceFrame, type Source } from './WorkspaceFrame';
import { ProblemPracticePage, type ProblemPracticePageProps } from './PracticePage';
import './course-preview.css';

const StudentFiles = lazy(() =>
  import('./StudentFiles').then((m) => ({ default: m.StudentFiles })),
);
const WorkspaceAnswers = lazy(() => import('./WorkspaceAnswers'));
const InkEditor = lazy(() => import('./InkEditor'));
const WordEditor = lazy(() => import('./WordEditor'));
const PdfPreview = lazy(() => import('./PdfPreview'));

export { useCoursePreview, type Preview } from './WorkspaceFrame';

export function CoursePreview({
  onRead,
  agentAccess,
  compact,
  onQuote,
  study,
  problemBank,
  practiceTools,
  courseSettings,
  syncEnabled = false,
  ...files
}: CourseFilesProps & {
  syncEnabled?: boolean;
  problemBank: ReactNode;
  practiceTools: Pick<ProblemPracticePageProps, 'onAskAgent' | 'gameInvite'>;
  courseSettings: ReactNode;
  study?: StudyOptions;
  agentAccess: WorkspaceAgentAccess;
  onRead: (note: LocalNotebook) => void;
  compact: boolean;
  onQuote: (name: string, text: string, origin?: number) => boolean;
}) {
  const {
    preview,
    wordScope,
    workspace: { course: currentCourse, problems },
  } = files;
  const course = currentCourse.courseCode || currentCourse.name;
  const { tabs, active, browse } = preview;
  const pane = useChatPane();
  const pages = pane?.documents;
  const citation = preview.citationRequest?.citation;
  const showFileCitation = useFileCitation(citation);
  // Reordering the strip must never move mounted editors or re-run draft
  // restoration in a background practice page. CSS determines each pane.
  const surfaces = [...tabs].sort((a, b) => a.id.localeCompare(b.id));
  // Keep one warm tab in single-pane mode. In split mode the two visible
  // editors consume the entire clean-document budget. Dirty tabs stay pinned.
  const [recent, remember] = useState<string[]>([]);
  const lastWord = tabs.find((t) => t.id === active && t.kind === 'doc')?.id;
  if (lastWord && recent[0] !== lastWord)
    remember([lastWord, ...recent.filter((id) => id !== lastWord)].slice(0, 2));
  const library = useMemoryLibrary(files);
  // Another browser tab can update local notes even without platform sync.
  const fileState = useFileSyncState(
    workspaceDB,
    wordScope,
    preview.shown && (syncEnabled || !!lastWord || tabs.some((tab) => tab.kind === 'ink')),
  );
  const fileLabels = syncEnabled ? fileState?.labels : undefined;
  const chatLabels = useFileSyncLabels(
    temporaryDB,
    wordScope,
    syncEnabled && preview.shown && (!active || !!preview.split.picker),
  );
  const inBank = Boolean(preview.bankPage);
  const browsing =
    (pages ? pane.visible : !active || !!preview.split.picker) &&
    !preview.practice &&
    preview.shown;
  useEffect(() => {
    if (files.layered && browsing && !inBank) {
      void refreshCourseLayers(currentCourse.id).catch(() => undefined);
    }
  }, [files.layered, currentCourse.id, browsing, inBank]);
  return (
    <WorkspaceFrame study={study} preview={preview} compact={compact} agentAccess={agentAccess}>
      {/* Preserve the current list, scroll position and expanded records across file tabs.
          Re-entering the workspace also restarts its local document query. */}
      <div className="ws-library" data-picker={preview.split.picker}>
        <Activity mode={browsing ? 'visible' : 'hidden'}>
          {preview.folder === '设置' ? (
            courseSettings
          ) : inBank ? (
            problemBank
          ) : studentFolder(preview.folder) && files.canBrowseStudents ? (
            <Suspense fallback={<p role="status">正在打开学生目录…</p>}>
              <StudentFiles
                teacherOwner={files.teacherOwner}
                key={wordScope}
                chatFiles={files.chatFiles}
                preview={preview}
                folder={preview.folder}
                courseId={currentCourse.id}
                courseName={course}
              />
            </Suspense>
          ) : (
            <CourseFiles
              {...files}
              fileLabels={fileLabels}
              chatLabels={chatLabels}
              workspace={{ ...files.workspace, memories: library.memories }}
              onDeleteMemory={library.remove}
            />
          )}
        </Activity>
      </div>
      {surfaces.map((tab) => {
        const page = pages?.get(tab.id);
        // Do not mount a temporary editor while its permanent host registers.
        if (pages && !page?.body) return null;
        const pair = preview.split.visible;
        const side = pair?.left === tab.id ? 'left' : pair?.right === tab.id ? 'right' : undefined;
        const visible = page ? page.visible : preview.shown && (!!side || active === tab.id);
        const selected = page ? page.visible : preview.shown && active === tab.id;
        const cited = selected && preview.citationRequest?.id === tab.id;
        const activate = () => {
          if (page?.visible && !page.focused) pane?.activate(page.key);
          if (side && active !== tab.id) preview.show(tab);
        };
        const Boundary = tab.kind === 'doc' ? WordSurface : Suspense;
        const Editor = tab.kind === 'ink' ? InkEditor : WordEditor;
        const surface = (
          <div
            className="cp-document"
            key={tab.id}
            ref={cited && (tab.kind === 'doc' || tab.kind === 'pdf') ? showFileCitation : undefined}
            hidden={page ? !page.visible : !side && tab.id !== active}
            data-side={side}
            data-current={page ? page.visible : active === tab.id}
            onPointerDownCapture={activate}
            onFocusCapture={activate}
          >
            {tab.kind === 'problem' && tab.launch ? (
              <ProblemPracticePage
                embedded
                launch={tab.launch}
                courseName={course}
                canEditMaterials={!!files.canManageHandouts}
                problems={problems}
                onProblemChange={(problem) => preview.updatePractice(tab.id, problem)}
                onBack={() => {
                  if (!inBank) preview.navigate(tab.launch?.freshRound ? '错题本' : '题目');
                  browse();
                }}
                {...(selected ? practiceTools : {})}
                onAskAgent={
                  selected && practiceTools.onAskAgent && page
                    ? (attachment, move) => pane?.askProblem({ attachment, move }, page.key)
                    : selected
                      ? practiceTools.onAskAgent
                      : undefined
                }
              />
            ) : tab.kind === 'doc' || tab.kind === 'ink' ? (
              <Boundary name={tab.name} fallback={<p role="status">正在加载编辑器…</p>}>
                <Editor
                  key={tab.kind === 'ink' ? wordScope : undefined}
                  id={tab.id}
                  name={tab.name}
                  file={tab.file}
                  wordScope={wordScope}
                  courseName={course}
                  readOnly={tab.id.startsWith('handout:') && !files.canManageHandouts}
                  syncLabel={fileLabels?.get(tab.id)}
                  workspaceTime={fileState?.savedAt.get(tab.id)}
                  onSavedCopy={(
                    id: string,
                    file: File,
                    folder: CourseFolder,
                    handout?: HandoutFolder,
                  ) =>
                    preview.openSavedCopy(
                      tab.id,
                      {
                        kind: tab.kind,
                        id,
                        name: file.name,
                        file,
                        initialFolder: folder,
                        teacherHandout: handout === '老师讲义',
                      },
                      handout ?? folder,
                    )
                  }
                  initialFolder={tab.initialFolder}
                  newHandout={tab.newHandout}
                  {...(tab.kind === 'doc'
                    ? {
                        visible,
                        quickReturn: preview.recentWord && active === tab.id,
                        resident: visible || (preview.shown && !pair && recent.includes(tab.id)),
                        canManageHandouts: !!files.canManageHandouts,
                        onOpenRevision: (id: string, file: File) =>
                          preview.show({
                            kind: 'doc',
                            id,
                            name: file.name,
                            file,
                            initialFolder: '讲义',
                          }),
                        onOpenDocx: (file: File) =>
                          preview.show({
                            kind: 'doc',
                            id: crypto.randomUUID(),
                            file,
                            name: file.name,
                            initialFolder: tab.initialFolder,
                          }),
                      }
                    : { liveEnabled: syncEnabled && fileState?.liveInk.has(tab.id) })}
                  onSaved={(folder, handout?: HandoutFolder) => {
                    if (tab.newHandout) preview.finishHandout(tab.id, handout ?? tab.newHandout);
                    else preview.navigate(folder);
                  }}
                  onBrowse={browse}
                  courseTitle={currentCourse.name}
                  active={selected}
                  dirty={preview.dirty.has(tab.id)}
                  onDirty={preview.markDirty}
                  onRename={preview.rename}
                  onQuote={(name, text) => onQuote(name, text, page?.key)}
                />
              </Boundary>
            ) : (
              <DocumentView
                active={selected}
                source={tab}
                onQuote={(name, text) => onQuote(name, text, page?.key)}
                citation={cited && tab.kind === 'note' ? citation : undefined}
                library={library}
                memory={
                  tab.kind === 'memory'
                    ? library.memories.find((item) => item.id === tab.memoryId)
                    : undefined
                }
                course={course}
                onRead={onRead}
                browse={browse}
                problem={
                  tab.kind === 'problem'
                    ? problems.find(
                        (item) => item.id === tab.problemId && item.courseId === currentCourse.id,
                      )
                    : undefined
                }
              />
            )}
          </div>
        );
        return page?.body ? createPortal(surface, page.body, tab.id) : surface;
      })}
    </WorkspaceFrame>
  );
}

// Each open document owns its selection, including when two are visible.
function selectedPassage(toolbar: HTMLElement | null) {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return;
  const root = toolbar?.closest('.cp-document')?.querySelector('.cp-scroll, .cp-pdf');
  if (root?.contains(selection.getRangeAt(0).commonAncestorContainer)) return selection;
}

function DocumentView({
  active,
  onQuote,
  source,
  citation,
  memory,
  library,
  problem,
  course,
  onRead,
  browse,
}: {
  active: boolean;
  source: Source;
  onQuote: (name: string, text: string) => boolean;
  citation?: Citation;
  memory?: LocalStudyMemory;
  library: MemoryLibrary;
  problem?: LocalProblem;
  course: string;
  onRead: (note: LocalNotebook) => void;
  browse: () => void;
}) {
  const [note, setNote] = useState<LocalNotebookDocument>();
  const [text, setText] = useState<string>();
  const [error, setError] = useState('');
  const [answers, setAnswers] = useState(false);
  const [page, setPage] = useState(0);
  const [raw, setRaw] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [copyStatus, setCopyStatus] = useState('');
  const toolbar = useRef<HTMLDivElement>(null);
  const [hasExcerpt, setHasExcerpt] = useState(false);
  useEffect(() => {
    if (!active || !['note', 'text', 'slides', 'pdf'].includes(source.kind)) return;
    const update = () => setHasExcerpt(!!selectedPassage(toolbar.current));
    update();
    document.addEventListener('selectionchange', update);
    return () => document.removeEventListener('selectionchange', update);
  }, [active, source.kind]);
  const scroll = useRef<HTMLDivElement>(null);
  const lastJump = useRef<Citation | null>(null);
  useLayoutEffect(() => {
    if (!note || !citation || citation === lastJump.current || !scroll.current) return;
    const location = notebookLocation(note, citation);
    if (!location) return;
    setPage(location.index);
    setRaw(false);
    if (!location.paragraph || page !== location.index || raw) scroll.current.scrollTop = 0;
    if (location.paragraph) {
      return showCitation(scroll.current, { paragraph: location.paragraph }, () => {
        lastJump.current = citation;
      });
    }
    lastJump.current = citation;
  }, [note, citation, page, raw]);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (source.kind === 'note') {
        const document = await loadNotebookForReading(await getLocalRepository(), source.id);
        if (!document) throw new Error();
        if (!cancelled) setNote(document);
      } else if (source.kind === 'slides' && source.file) {
        const { slidesText } = await import('../data/office');
        const result = await slidesText(source.file);
        if (!cancelled) setText('PPT 文字预览 · 下载原文件查看完整排版和图片\n\n' + result);
      } else if (source.kind === 'text') {
        const result = await source.file.text();
        if (!cancelled) setText(result);
      }
    }
    load().catch(() => {
      if (!cancelled) setError('无法读取资料，请关闭后重新打开。');
    });
    return () => {
      cancelled = true;
    };
  }, [source]);
  useEffect(() => {
    if (!copyStatus) return;
    const timer = setTimeout(() => setCopyStatus(''), 1800);
    return () => clearTimeout(timer);
  }, [copyStatus]);
  const resolve = useMemo(() => assetResolver(note?.assets ?? []), [note]);
  const entries =
    note?.notebook.kind === 'markdown' && note.markdownSections.length
      ? note.markdownSections
      : (note?.pages ?? []);
  const entry = entries[page];
  const memoryText = source.kind === 'memory' ? memory?.text : undefined;
  const content =
    source.kind === 'memory' ? memoryText : entry && 'markdown' in entry ? entry.markdown : text;
  const markdown =
    source.kind === 'note' || (source.kind !== 'memory' && /\.(md|markdown)$/i.test(source.name));
  const changePage = (index: number) => {
    setPage(index);
    scroll.current?.scrollTo(0, 0);
  };
  const toggle = raw ? '查看预览' : '查看源代码';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(content ?? '');
      setCopyStatus('已复制');
    } catch {
      setCopyStatus('复制失败');
    }
  };
  return (
    <>
      <div className="cp-tools" ref={toolbar}>
        <button
          type="button"
          className="cp-path"
          title={source.kind === 'problem' ? source.title : source.name}
          onClick={browse}
        >
          <span>
            {source.kind === 'memory'
              ? '记忆'
              : source.kind === 'pdf' || source.kind === 'text'
                ? '文件'
                : course}
          </span>
          <span>/</span>
          <strong>{source.kind === 'problem' ? source.series || '原题' : source.name}</strong>
        </button>
        {source.kind === 'problem' && problem && (
          <div role="group" aria-label="题库内容" className="cp-question-switch">
            {['题面', '我的回答'].map((label, index) => (
              <button
                type="button"
                key={label}
                aria-pressed={answers === (index === 1)}
                onClick={() => {
                  setAnswers(index === 1);
                  scroll.current?.scrollTo(0, 0);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {active &&
          hasExcerpt &&
          source.kind !== 'problem' &&
          !source.id.startsWith('handout:') &&
          !(source.kind === 'note' && source.handout) && (
            <button
              type="button"
              className="cp-quote"
              title="引用所选文字到聊天"
              aria-label="引用到聊天"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                const selection = selectedPassage(toolbar.current);
                const text = selection?.toString().trim();
                if (!text) return;
                if (onQuote(source.name, text)) {
                  setCopyStatus('');
                  selection?.removeAllRanges();
                } else setCopyStatus('引用超过 4000 字，请缩短草稿。');
              }}
            >
              <MessageSquareQuote />
              <span>问 AI</span>
            </button>
          )}
        {content !== undefined && markdown && (
          <button
            type="button"
            title={toggle}
            aria-label={toggle}
            onClick={() => {
              setRaw(!raw);
              scroll.current?.scrollTo(0, 0);
            }}
          >
            <CodeXml />
            <span>{toggle}</span>
          </button>
        )}
        <label className="cp-scale">
          {zoom}%<ChevronDown size={13} />
          <select
            aria-label="缩放"
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
          >
            {[75, 90, 100, 110, 125, 150, 175, 200].map((n) => (
              <option key={n} value={n}>
                {n}%
              </option>
            ))}
          </select>
        </label>
        {note && (
          <button
            type="button"
            title="打开笔记阅读器"
            aria-label="打开笔记阅读器"
            onClick={() => onRead(note.notebook)}
          >
            <BookOpen />
            <span>打开</span>
          </button>
        )}
        {(source.kind === 'text' || source.kind === 'pdf' || source.kind === 'slides') &&
          source.file && (
            <button
              type="button"
              title="下载原文件"
              aria-label="下载原文件"
              onClick={() => {
                const link = document.createElement('a');
                link.href = URL.createObjectURL(source.file!);
                link.download = source.name;
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href), 10000);
              }}
            >
              <Download />
            </button>
          )}
        {content !== undefined && (
          <button type="button" title="复制文本" aria-label="复制文本" onClick={copy}>
            {copyStatus === '已复制' ? <Check /> : <Copy />}
          </button>
        )}
        {copyStatus && <small role="status">{copyStatus}</small>}
      </div>
      {entries.length > 1 && (
        <div className="cp-chapters">
          <button
            type="button"
            aria-label="上一节"
            disabled={!page}
            onClick={() => changePage(page - 1)}
          >
            <ChevronLeft />
          </button>
          <label>
            <List />
            <span>{entry.title}</span>
            <small>
              {page + 1} / {entries.length}
            </small>
            <select
              aria-label="切换章节"
              value={page}
              onChange={(event) => changePage(Number(event.target.value))}
            >
              {entries.map((item, index) => (
                <option key={item.id} value={index}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            aria-label="下一节"
            disabled={page === entries.length - 1}
            onClick={() => changePage(page + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
      {source.kind === 'pdf' ? (
        <Suspense fallback={<p role="status">正在加载 PDF…</p>}>
          <PdfPreview file={source.file} zoom={zoom} />
        </Suspense>
      ) : (
        <div className="cp-scroll" ref={scroll}>
          <article style={{ zoom: zoom / 100 }}>
            {source.kind === 'memory' ? (
              memory && memoryText !== undefined ? (
                <MemoryView active={active} course={course} memory={memory} library={library}>
                  <MarkdownBlock markdown={memoryText} resolveAsset={resolve} />
                </MemoryView>
              ) : (
                <p role="status">这条记忆已不可用。</p>
              )
            ) : source.kind === 'image' ? (
              <img className="cp-chat-image" src={source.src} alt={source.name} />
            ) : source.kind === 'problem' ? (
              answers && problem ? (
                active && (
                  <Suspense fallback={<p role="status">正在读取回答…</p>}>
                    <WorkspaceAnswers key={problem.id} problem={problem} />
                  </Suspense>
                )
              ) : (
                <ChatProblemPeek title={source.name} problem={problem ?? null} />
              )
            ) : error ? (
              <p role="alert">{error}</p>
            ) : content !== undefined ? (
              raw || !markdown ? (
                <pre>{content}</pre>
              ) : (
                <MarkdownBlock markdown={content} resolveAsset={resolve} />
              )
            ) : note ? (
              entry && !('markdown' in entry) ? (
                <NotebookPageView page={entry} document={note} resolveAsset={resolve} />
              ) : (
                <p>暂无内容</p>
              )
            ) : (
              <p role="status">正在读取资料…</p>
            )}
          </article>
        </div>
      )}
    </>
  );
}
